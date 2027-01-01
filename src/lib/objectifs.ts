// Objectifs de l'équipe de vente : périodes (semaine, mois, année) et calcul du réel.
// Toutes les dates sont des chaînes YYYY-MM-DD (heure du Québec), calculées en UTC pour éviter
// les décalages de fuseau.

import { allRows } from '@/lib/supabase/fetchAll'
import { planEnVigueur, normaliserPlan, type PlanRem } from '@/lib/remuneration'
import type { createAdminClient } from '@/lib/supabase/admin'

export type Periode = 'jour' | 'semaine' | 'mois' | 'annee'
export type RoleVente = 'closer' | 'setter'

export interface Cibles {
  cash:   number
  ventes: number
  rdv:    number
  paie:   number
  confirmations: number   // confirmations au webinaire (setters)
}

/** Les objectifs « par jour » sont un objectif standard qui s'applique à chaque jour. */
export const DEBUT_JOUR_STANDARD = '1970-01-01'

export interface Fenetre {
  periode: Periode
  debut:   string   // inclus
  fin:     string   // inclus
  jours:   number   // durée totale
  ecoules: number   // jours écoulés à la date de référence (aujourd'hui inclus), 0 si futur
}

export interface ObjectifRow extends Cibles {
  user_id: string
  periode: Periode
  debut:   string
  updated_by?: string | null
  aChoisir?: boolean        // mois dont la membre n'a pas encore choisi l'objectif de cash
}

export interface BlocObjectif {
  fenetre: Fenetre
  cible:   Cibles
  derive:  boolean          // true si l'objectif est calculé à partir d'une période plus longue
  reel:    Cibles
}

export const MOIS = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre']

// ── Dates ──────────────────────────────────────────────────────────────

const d = (s: string) => new Date(s + 'T00:00:00Z')
const iso = (x: Date) => x.toISOString().slice(0, 10)
const plus = (s: string, n: number) => { const x = d(s); x.setUTCDate(x.getUTCDate() + n); return iso(x) }
const ecart = (a: string, b: string) => Math.round((d(b).getTime() - d(a).getTime()) / 86_400_000)

export function fenetre(periode: Periode, ref: string, aujourdhui: string): Fenetre {
  const r = d(ref)
  let debut: string, fin: string
  if (periode === 'jour') {
    debut = ref
    fin   = ref
  } else if (periode === 'semaine') {
    const dow = (r.getUTCDay() + 6) % 7          // lundi = 0
    debut = plus(ref, -dow)
    fin   = plus(debut, 6)
  } else if (periode === 'mois') {
    debut = `${ref.slice(0, 7)}-01`
    fin   = iso(new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)))
  } else {
    debut = `${ref.slice(0, 4)}-01-01`
    fin   = `${ref.slice(0, 4)}-12-31`
  }
  const jours = ecart(debut, fin) + 1
  const ecoules = aujourdhui < debut ? 0 : aujourdhui > fin ? jours : ecart(debut, aujourdhui) + 1
  return { periode, debut, fin, jours, ecoules }
}

export function libelleFenetre(f: Fenetre): string {
  const a = d(f.debut), b = d(f.fin)
  if (f.periode === 'jour') {
    const j = new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(a)
    return j[0].toUpperCase() + j.slice(1)
  }
  if (f.periode === 'annee') return `Année ${a.getUTCFullYear()}`
  if (f.periode === 'mois') return `${MOIS[a.getUTCMonth()][0].toUpperCase()}${MOIS[a.getUTCMonth()].slice(1)} ${a.getUTCFullYear()}`
  const ma = MOIS[a.getUTCMonth()], mb = MOIS[b.getUTCMonth()]
  return ma === mb
    ? `${a.getUTCDate()} au ${b.getUTCDate()} ${mb}`
    : `${a.getUTCDate()} ${ma} au ${b.getUTCDate()} ${mb}`
}

export function decaler(periode: Periode, ref: string, sens: 1 | -1): string {
  if (periode === 'jour') return plus(ref, sens)
  if (periode === 'semaine') return plus(ref, 7 * sens)
  const r = d(ref)
  if (periode === 'mois') return iso(new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + sens, 1)))
  return `${r.getUTCFullYear() + sens}-01-01`
}

// ── Objectifs (fixés ou calculés) ──────────────────────────────────────

const VIDE: Cibles = { cash: 0, ventes: 0, rdv: 0, paie: 0, confirmations: 0 }
const estVide = (c: Cibles) => !c.cash && !c.ventes && !c.rdv && !c.paie && !c.confirmations
const echelle = (c: Cibles, f: number): Cibles => ({
  cash: Math.round(c.cash * f), ventes: Math.round(c.ventes * f * 10) / 10,
  rdv: Math.round(c.rdv * f * 10) / 10, paie: Math.round(c.paie * f),
  confirmations: Math.round(c.confirmations * f * 10) / 10,
})
const lire = (r: ObjectifRow): Cibles => ({
  cash: +r.cash, ventes: +r.ventes, rdv: +r.rdv, paie: +r.paie, confirmations: +(r.confirmations ?? 0),
})

/** Objectif d'une fenêtre : celui fixé par l'admin, sinon calculé au prorata de la période plus longue. */
export function cibleDe(f: Fenetre, rows: ObjectifRow[]): { cible: Cibles; derive: boolean } {
  const trouve = (p: Periode, debut: string) => rows.find(r => r.periode === p && r.debut === debut)
  if (f.periode === 'jour') {
    // Objectif d'une date précise, sinon l'objectif standard de chaque jour
    const j = trouve('jour', f.debut) ?? trouve('jour', DEBUT_JOUR_STANDARD)
    return { cible: j ? lire(j) : VIDE, derive: false }
  }
  const fixe = trouve(f.periode, f.debut)
  if (fixe && (fixe.aChoisir || !estVide(lire(fixe)))) return { cible: lire(fixe), derive: false }
  if (f.periode === 'annee') return { cible: VIDE, derive: false }
  if (f.periode === 'mois') {
    const an = trouve('annee', `${f.debut.slice(0, 4)}-01-01`)
    return an && !estVide(lire(an)) ? { cible: echelle(lire(an), 1 / 12), derive: true } : { cible: VIDE, derive: false }
  }
  // Semaine : à partir du mois où elle commence (sinon de l'année)
  const mois = fenetre('mois', f.debut, f.debut)
  const m = cibleDe(mois, rows)
  return estVide(m.cible) ? { cible: VIDE, derive: false } : { cible: echelle(m.cible, 7 / mois.jours), derive: true }
}

/** L'objectif du mois appartient à la membre : il est choisi quand c'est elle qui l'a enregistré. */
export const moisChoisi = (rows: ObjectifRow[], userId: string, debut: string) =>
  rows.find(r => r.user_id === userId && r.periode === 'mois' && r.debut === debut && r.updated_by === userId) ?? null

/**
 * Objectifs tels que la membre les voit : tant qu'elle n'a pas choisi le cash d'un mois, ce mois (et ses semaines)
 * n'a pas d'objectif de cash, au lieu d'un montant calculé à partir de l'année. Les autres cibles restent.
 */
export function rowsMembre(rows: ObjectifRow[], userId: string): ObjectifRow[] {
  const siens = rows.filter(r => r.user_id === userId)
  const debuts = new Set(siens.filter(r => r.periode === 'mois').map(r => r.debut))
  for (const r of siens) if (r.periode === 'annee') for (let m = 1; m <= 12; m++) debuts.add(`${r.debut.slice(0, 4)}-${String(m).padStart(2, '0')}-01`)
  const aChoisir = [...debuts].filter(x => !moisChoisi(siens, userId, x)).map((debut): ObjectifRow => ({
    ...cibleDe(fenetre('mois', debut, debut), siens).cible, cash: 0, user_id: userId, periode: 'mois', debut, aChoisir: true,
  }))
  return [...siens.filter(r => r.periode !== 'mois' || moisChoisi(siens, userId, r.debut)), ...aChoisir]
}

// ── Réel ───────────────────────────────────────────────────────────────

type DB = ReturnType<typeof createAdminClient>

const recurrent = (e: { close_type: string | null; notes: string | null }) =>
  e.close_type === 'recurring' || !!e.notes?.startsWith('Récurrent') || !!e.notes?.startsWith('Versement récurrent')

interface Donnees {
  cash:    { entry_date: string; collected: number | null; close_type: string | null; notes: string | null; closed_by: string | null; set_by: string | null; id: string }[]
  rdv:     { user_id: string; entry_date: string; rdv_booked: number | null; confirmations: number | null }[]
  paye:    { closer_id: string | null; setter_id: string | null; commission: number | null; commission_setter: number | null; created_at: string; cash_entry_id: string | null }[]
  csm:     { csm_id: string; amount: number | null; created_at: string }[]
  joursCloser: { user_id: string; entry_date: string }[]   // jours où une closer a entré ses stats
  datesVentes: Map<string, string>   // cash_entry_id → date de la vente (pour dater les commissions)
  plans: PlanRem[]                   // plans de rémunération (salaire fixe)
}

/** Charge une fois toutes les données de la plage [debut, fin] pour les membres donnés. */
export async function chargerDonnees(db: DB, debut: string, fin: string, ids: string[]): Promise<Donnees> {
  const fin1 = plus(fin, 1)
  const [cash, rdv, paye, csm, joursCloser, plans] = await Promise.all([
    allRows(db.from('cash_entries')
      .select('id, entry_date, collected, close_type, notes, closed_by, set_by')
      .gte('entry_date', debut).lte('entry_date', fin).eq('is_refunded', false)),
    allRows(db.from('setter_entries')
      .select('user_id, entry_date, rdv_booked, confirmations')
      .gte('entry_date', debut).lte('entry_date', fin).in('user_id', ids)),
    allRows(db.from('paye_entries')
      .select('closer_id, setter_id, commission, commission_setter, created_at, cash_entry_id')
      .gte('created_at', plus(debut, -45)).lt('created_at', plus(fin1, 45))),
    allRows(db.from('csm_commissions')
      .select('csm_id, amount, created_at')
      .gte('created_at', debut).lt('created_at', fin1).in('csm_id', ids)),
    allRows(db.from('closer_entries')
      .select('user_id, entry_date')
      .gte('entry_date', debut).lte('entry_date', fin).in('user_id', ids)),
    db.from('plans_remuneration').select('*').in('user_id', ids),
  ])
  const datesVentes = new Map<string, string>()
  for (const e of (cash.data ?? []) as Donnees['cash']) datesVentes.set(e.id, e.entry_date)
  const manquants = [...new Set(((paye.data ?? []) as Donnees['paye'])
    .map(p => p.cash_entry_id).filter((x): x is string => !!x && !datesVentes.has(x)))]
  for (let i = 0; i < manquants.length; i += 200) {
    const { data: lot } = await db.from('cash_entries').select('id, entry_date').in('id', manquants.slice(i, i + 200))
    for (const e of lot ?? []) datesVentes.set(e.id, e.entry_date)
  }
  return {
    datesVentes,
    plans: ((plans.data ?? []) as Record<string, unknown>[]).map(normaliserPlan),
    cash: (cash.data ?? []) as Donnees['cash'],
    rdv:  (rdv.data ?? []) as Donnees['rdv'],
    paye: (paye.data ?? []) as Donnees['paye'],
    csm:  (csm.data ?? []) as Donnees['csm'],
    joursCloser: (joursCloser.data ?? []) as Donnees['joursCloser'],
  }
}

/** Réel d'une membre sur une fenêtre (jusqu'à aujourd'hui). */
export function reelDe(
  data: Donnees, f: Fenetre, membre: { id: string; nom: string; role: RoleVente }, aujourdhui: string,
): Cibles {
  const dans = (s: string) => s >= f.debut && s <= f.fin
  const col = membre.role === 'closer' ? 'closed_by' : 'set_by'
  let cash = 0, ventes = 0, rdv = 0, paie = 0, confirmations = 0

  for (const e of data.cash) {
    if (e[col] !== membre.id || !dans(e.entry_date)) continue
    cash += e.collected ?? 0
    if (!recurrent(e)) ventes++
  }
  if (membre.role === 'setter') {
    for (const e of data.rdv) {
      if (e.user_id !== membre.id || !dans(e.entry_date)) continue
      rdv += e.rdv_booked ?? 0
      confirmations += e.confirmations ?? 0
    }
  }

  // Paie : commissions (datées par la vente quand il y en a une) + bonus + commissions CSM + salaire fixe
  for (const p of data.paye) {
    const quand = (p.cash_entry_id && data.datesVentes.get(p.cash_entry_id)) || p.created_at.slice(0, 10)
    if (!dans(quand)) continue
    if (p.closer_id === membre.id) paie += p.commission ?? 0
    if (p.setter_id === membre.id) paie += p.commission_setter ?? 0
  }
  for (const c of data.csm) if (c.csm_id === membre.id && dans(c.created_at.slice(0, 10))) paie += c.amount ?? 0
  const dernier = aujourdhui < f.fin ? aujourdhui : f.fin
  for (let j = f.debut; j <= dernier; j = plus(j, 1)) paie += (planEnVigueur(data.plans, membre.id, j)?.salaire ?? 0) / 14

  return { cash: Math.round(cash), ventes, rdv, paie: Math.round(paie), confirmations }
}

// ── Objectif du jour atteint ? ─────────────────────────────────────────
// Closers : deals fermés ≥ objectif. Setters : lundi et mardi, confirmations au webinaire ≥ objectif ;
// les autres jours, RDV bookés ≥ objectif. Un jour compte s'il a été travaillé (stats entrées dans
// Mon suivi, ou au moins une vente ce jour-là). Le dimanche ne compte pas.

export interface JourKPI {
  date:    string
  mesure:  'deals' | 'confirmations' | 'rdv'
  reel:    number
  cible:   number
  atteint: boolean
}

export function joursKPI(
  data: Donnees, membre: { id: string; role: RoleVente }, rows: ObjectifRow[], debut: string, fin: string, aujourdhui: string,
): JourKPI[] {
  const dernier = aujourdhui < fin ? aujourdhui : fin
  const travailles = new Set<string>()
  const deals = new Map<string, number>()
  const rdv = new Map<string, number>()
  const conf = new Map<string, number>()
  const col = membre.role === 'closer' ? 'closed_by' : 'set_by'

  for (const e of data.cash) {
    if (e[col] !== membre.id || recurrent(e)) continue
    deals.set(e.entry_date, (deals.get(e.entry_date) ?? 0) + 1)
    if (membre.role === 'closer') travailles.add(e.entry_date)
  }
  if (membre.role === 'closer') {
    for (const j of data.joursCloser) if (j.user_id === membre.id) travailles.add(j.entry_date)
  } else {
    for (const e of data.rdv) {
      if (e.user_id !== membre.id) continue
      travailles.add(e.entry_date)
      rdv.set(e.entry_date, (rdv.get(e.entry_date) ?? 0) + (e.rdv_booked ?? 0))
      conf.set(e.entry_date, (conf.get(e.entry_date) ?? 0) + (e.confirmations ?? 0))
    }
  }

  const mesRows = rows.filter(r => r.user_id === membre.id)
  const liste: JourKPI[] = []
  for (const date of [...travailles].sort()) {
    if (date < debut || date > dernier) continue
    const dow = d(date).getUTCDay()
    if (dow === 0) continue
    const { cible } = cibleDe(fenetre('jour', date, aujourdhui), mesRows)
    let mesure: JourKPI['mesure'], reel: number, c: number
    if (membre.role === 'closer') { mesure = 'deals'; reel = deals.get(date) ?? 0; c = cible.ventes }
    else if (dow === 1 || dow === 2) { mesure = 'confirmations'; reel = conf.get(date) ?? 0; c = cible.confirmations }
    else { mesure = 'rdv'; reel = rdv.get(date) ?? 0; c = cible.rdv }
    if (!c) continue   // pas d'objectif ce jour-là : on ne compte pas
    if (date === aujourdhui && reel < c) continue   // la journée n'est pas finie : pas encore « manquée »
    liste.push({ date, mesure, reel, cible: c, atteint: reel >= c })
  }
  return liste
}

/** Résumé : jours atteints, jours comptés, série en cours (jours travaillés consécutifs atteints). */
export function resumeKPI(jours: JourKPI[], debut: string, fin: string) {
  const dans = jours.filter(j => j.date >= debut && j.date <= fin)
  let serie = 0
  for (let i = jours.length - 1; i >= 0 && jours[i].atteint; i--) serie++
  let meilleure = 0, cur = 0
  for (const j of jours) { cur = j.atteint ? cur + 1 : 0; meilleure = Math.max(meilleure, cur) }
  return { atteints: dans.filter(j => j.atteint).length, total: dans.length, serie, meilleure }
}
