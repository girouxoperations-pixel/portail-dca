// Santé d'un département de vente (closers ou setters) : indicateurs de l'équipe, tendance sur 8 semaines,
// et pour chaque fille ses chiffres comparés à l'équipe, son rythme face à son objectif et des signaux à surveiller.

import { allRows } from '@/lib/supabase/fetchAll'
import type { createAdminClient } from '@/lib/supabase/admin'
import { fenetre, cibleDe, type ObjectifRow, type RoleVente } from '@/lib/objectifs'
import { enConge, joursConge } from '@/lib/conges'

type DB = ReturnType<typeof createAdminClient>
export type PeriodeDep = 'semaine' | 'mois'

const d = (s: string) => new Date(s + 'T00:00:00Z')
const iso = (x: Date) => x.toISOString().slice(0, 10)
const plus = (s: string, n: number) => { const x = d(s); x.setUTCDate(x.getUTCDate() + n); return iso(x) }
const lundi = (s: string) => plus(s, -((d(s).getUTCDay() + 6) % 7))
const recurrent = (e: { close_type: string | null; notes: string | null }) =>
  e.close_type === 'recurring' || !!e.notes?.startsWith('Récurrent') || !!e.notes?.startsWith('Versement récurrent')
const div = (a: number, b: number) => (b > 0 ? a / b : null)
function joursTravail(de: string, a: string) { let n = 0; for (let j = de; j <= a; j = plus(j, 1)) if (d(j).getUTCDay() !== 0) n++; return n }

/** Chiffres bruts d'une personne (ou de l'équipe) sur une période. */
export interface Chiffres {
  cash: number; ventes: number
  // closers
  prevus: number; shows: number; pitchs: number
  // setters
  appels: number; contacts: number; rdv: number; confirmations: number; showsSet: number; agendaSet: number; rebooks: number
  // qualité des ventes
  contrats: number; cashVente: number   // valeur des contrats et cash encaissé le jour de la vente (nouvelles ventes)
  joursActifs: number
}
const VIDE: Chiffres = { cash: 0, ventes: 0, prevus: 0, shows: 0, pitchs: 0, appels: 0, contacts: 0, rdv: 0, confirmations: 0, showsSet: 0, agendaSet: 0, rebooks: 0, contrats: 0, cashVente: 0, joursActifs: 0 }

/** Qualité des ventes sur 90 jours glissants (les remboursements arrivent après la vente). */
export interface Qualite { ventes90: number; rembourses90: number; tauxRemb: number | null; tauxDefaut: number | null; enRetard: number }

export interface Signal { texte: string; grave: boolean }
export type Statut = 'feu' | 'cible' | 'surveiller' | 'alerte'

export interface LigneDep {
  id: string; nom: string
  actuel: Chiffres; precedent: Chiffres
  objectif: number                 // objectif de cash de la période
  rythme: number | null            // réel ÷ ce qu'elle devrait avoir aujourd'hui (1 = pile sur le rythme)
  tendance: number[]               // 8 dernières semaines (cash pour les closers, RDV pour les setters)
  derniereActivite: string | null
  qualite: Qualite
  statut: Statut
  signaux: Signal[]
}

export interface SanteDep {
  role: RoleVente
  periode: PeriodeDep
  debut: string; fin: string; joursEcoules: number; joursTotal: number
  equipe: { actuel: Chiffres; precedent: Chiffres; objectif: number; effectif: number; qualite: Qualite }
  semaines: { debut: string; cash: number; ventes: number; volume: number }[]
  lignes: LigneDep[]
}

export async function chargerSanteDepartement(db: DB, role: RoleVente, periode: PeriodeDep, aujourdhui: string): Promise<SanteDep> {
  const f = fenetre(periode, aujourdhui, aujourdhui)
  const ecoules = Math.max(1, f.ecoules)
  // Sans les congés d'équipe : le rythme et les alertes se mesurent sur les jours où l'équipe travaillait
  const utiles = Math.max(0, f.ecoules - joursConge(role, f.debut, aujourdhui))
  const utilesTotal = Math.max(1, f.jours - joursConge(role, f.debut, f.fin))
  const inactifsDepuis = (derniere: string) => { let n = 0; for (let j = plus(derniere, 1); j <= aujourdhui; j = plus(j, 1)) if (d(j).getUTCDay() !== 0 && !enConge(role, j)) n++; return n }
  // Période précédente : le même nombre de jours, juste avant
  const pDebut = periode === 'mois'
    ? (() => { const x = d(f.debut); x.setUTCMonth(x.getUTCMonth() - 1); return iso(x) })()
    : plus(f.debut, -7)
  const pFin = plus(pDebut, ecoules - 1)
  const debut8 = plus(lundi(aujourdhui), -7 * 7)
  const depuis = [pDebut, debut8].sort()[0]

  const { data: profils } = await db.from('profiles').select('id, full_name, role, roles, active').eq('active', true)
  const membres = (profils ?? [])
    .filter(p => { const r = [p.role, ...((p.roles ?? []) as string[])]; return !r.includes('admin') && r.includes(role) && (role === 'setter' || !r.includes('setter')) })
    .map(p => ({ id: p.id as string, nom: (p.full_name ?? '?') as string }))
  const ids = membres.map(m => m.id)
  const col = role === 'closer' ? 'closed_by' : 'set_by'

  const d90 = plus(aujourdhui, -90)
  const [{ data: ventesQ }, { data: occs }] = await Promise.all([
    allRows(db.from('cash_entries').select(`entry_date, is_refunded, close_type, notes, ${col}`).gte('entry_date', d90).lte('entry_date', aujourdhui)),
    allRows(db.from('recurring_occurrences')
      .select('date_attendue, recu, montant_attendu, recurring_deals!inner(closer_id, setter_id, annule_le, rembourse_le)')
      .gte('date_attendue', d90).lt('date_attendue', aujourdhui)),
  ])
  const colDeal = role === 'closer' ? 'closer_id' : 'setter_id'
  const qualiteDe = (id: string | null): Qualite => {
    let v = 0, r = 0
    for (const e of (ventesQ ?? []) as any[]) {
      if (recurrent(e) || (id ? e[col] !== id : !ids.includes(e[col]))) continue
      v++; if (e.is_refunded) r++
    }
    let dus = 0, retard = 0, montant = 0
    for (const o of (occs ?? []) as any[]) {
      const rd = Array.isArray(o.recurring_deals) ? o.recurring_deals[0] : o.recurring_deals
      if (!rd || rd.annule_le || rd.rembourse_le || (id ? rd[colDeal] !== id : !ids.includes(rd[colDeal]))) continue
      dus++; if (!o.recu) { retard++; montant += Number(o.montant_attendu ?? 0) }
    }
    return { ventes90: v, rembourses90: r, tauxRemb: v >= 5 ? r / v : null, tauxDefaut: dus >= 5 ? retard / dus : null, enRetard: Math.round(montant) }
  }

  const [{ data: cash }, { data: act }, { data: objRows }] = await Promise.all([
    allRows(db.from('cash_entries').select(`entry_date, collected, montant_courant, close_type, notes, ${col}`).gte('entry_date', depuis).lte('entry_date', aujourdhui).eq('is_refunded', false)),
    role === 'closer'
      ? allRows(db.from('closer_entries').select('user_id, entry_date, scheduled_calls, show_calls, pitch_calls').gte('entry_date', depuis).in('user_id', ids))
      : allRows(db.from('setter_entries').select('user_id, entry_date, attempts, contacts, rdv_booked, confirmations, showed, rdv_agenda, rebook').gte('entry_date', depuis).in('user_id', ids)),
    db.from('objectifs_vente').select('user_id, periode, debut, cash, ventes, rdv, paie, confirmations').in('user_id', ids).lte('debut', f.fin),
  ])

  const somme = (id: string | null, de: string, a: string): Chiffres => {
    const c = { ...VIDE }
    const jours = new Set<string>()
    for (const e of (cash ?? []) as any[]) {
      if (e.entry_date < de || e.entry_date > a) continue
      if (id && e[col] !== id) continue
      if (!id && !ids.includes(e[col])) continue
      c.cash += e.collected ?? 0
      if (!recurrent(e)) { c.ventes++; c.contrats += e.montant_courant ?? 0; c.cashVente += e.collected ?? 0; jours.add(e.entry_date) }
    }
    for (const e of (act ?? []) as any[]) {
      if (e.entry_date < de || e.entry_date > a || (id && e.user_id !== id)) continue
      if (role === 'closer') { c.prevus += e.scheduled_calls ?? 0; c.shows += e.show_calls ?? 0; c.pitchs += e.pitch_calls ?? 0 }
      else { c.appels += e.attempts ?? 0; c.contacts += e.contacts ?? 0; c.rdv += e.rdv_booked ?? 0; c.confirmations += e.confirmations ?? 0; c.showsSet += e.showed ?? 0; c.agendaSet += e.rdv_agenda ?? 0; c.rebooks += e.rebook ?? 0 }
      const actif = role === 'closer' ? (e.scheduled_calls ?? 0) + (e.show_calls ?? 0) > 0 : (e.attempts ?? 0) + (e.rdv_booked ?? 0) + (e.confirmations ?? 0) > 0
      if (actif) jours.add(e.entry_date)
    }
    c.cash = Math.round(c.cash)
    c.joursActifs = jours.size
    return c
  }

  const semaines = Array.from({ length: 8 }, (_, k) => plus(debut8, k * 7))
  const volume = (c: Chiffres) => (role === 'closer' ? c.cash : c.rdv)
  const rows = (objRows ?? []) as ObjectifRow[]

  const equipeActuel = somme(null, f.debut, aujourdhui)
  const qualiteEquipe = qualiteDe(null)
  const tauxEquipe = taux(role, equipeActuel)
  const joursOuvres = joursTravail(f.debut, aujourdhui)

  // Volume moyen par jour travaillé (appels pour les setters, RDV prévus pour les closers) : médiane de l'équipe
  const lignesBrutes = membres.map(m => ({ m, a: somme(m.id, f.debut, aujourdhui) }))
  const parJour = (c: Chiffres) => div(role === 'closer' ? c.prevus : c.appels, Math.max(1, c.joursActifs))
  const medianeVolume = mediane(lignesBrutes.map(l => parJour(l.a)).filter((x): x is number => x !== null && x > 0))

  const lignes: LigneDep[] = lignesBrutes.map(({ m, a }) => {
    const p = somme(m.id, pDebut, pFin)
    const { cible } = cibleDe(f, rows.filter(r => r.user_id === m.id))
    const objectif = Math.round(cible.cash)
    const attendu = objectif * (utiles / utilesTotal)
    const rythme = objectif > 0 && attendu > 0 ? a.cash / attendu : null

    // Dernière activité (ventes ou stats)
    let derniere: string | null = null
    for (const e of (act ?? []) as any[]) if (e.user_id === m.id && (!derniere || e.entry_date > derniere)) {
      const actif = role === 'closer' ? (e.scheduled_calls ?? 0) + (e.show_calls ?? 0) > 0 : (e.attempts ?? 0) + (e.rdv_booked ?? 0) + (e.confirmations ?? 0) > 0
      if (actif) derniere = e.entry_date
    }
    for (const e of (cash ?? []) as any[]) if (e[col] === m.id && !recurrent(e) && (!derniere || e.entry_date > derniere)) derniere = e.entry_date

    // Signaux
    const signaux: Signal[] = []
    const t = taux(role, a)
    const pct = (x: number) => `${Math.round(x * 100)} %`
    const inactifs = derniere ? inactifsDepuis(derniere) : null
    if (inactifs === null ? !enConge(role, aujourdhui) : inactifs >= 3) signaux.push({ texte: inactifs === null ? 'Aucune activité' : `Aucune activité depuis ${inactifs} jours travaillés`, grave: true })
    if (rythme !== null && rythme < 0.85 && utiles >= 3) signaux.push({ texte: `${pct(1 - rythme)} en retard sur son objectif`, grave: rythme < 0.7 })
    if (role === 'closer') {
      if (t.show !== null && tauxEquipe.show !== null && a.prevus >= 8 && t.show < tauxEquipe.show * 0.85) signaux.push({ texte: `Taux de show ${pct(t.show)} (équipe ${pct(tauxEquipe.show)})`, grave: false })
      if (t.close !== null && tauxEquipe.close !== null && a.shows >= 8 && t.close < tauxEquipe.close * 0.75) signaux.push({ texte: `Closing ${pct(t.close)} (équipe ${pct(tauxEquipe.close)})`, grave: t.close < tauxEquipe.close * 0.5 })
      if (a.shows >= 8 && a.pitchs === 0) signaux.push({ texte: 'Pitchs non entrés', grave: false })
    } else {
      if (t.contact !== null && tauxEquipe.contact !== null && a.appels >= 100 && t.contact < tauxEquipe.contact * 0.75) signaux.push({ texte: `Taux de contact ${pct(t.contact)} (équipe ${pct(tauxEquipe.contact)})`, grave: false })
      if (t.booking !== null && tauxEquipe.booking !== null && a.contacts >= 20 && t.booking < tauxEquipe.booking * 0.75) signaux.push({ texte: `Booking ${pct(t.booking)} des contacts (équipe ${pct(tauxEquipe.booking)})`, grave: t.booking < tauxEquipe.booking * 0.5 })
    }
    const q = qualiteDe(m.id), qe = qualiteEquipe
    if (q.tauxRemb !== null && qe.tauxRemb !== null && q.tauxRemb > Math.max(0.08, qe.tauxRemb * 1.5)) signaux.push({ texte: `${pct(q.tauxRemb)} de ses ventes remboursées sur 90 jours (équipe ${pct(qe.tauxRemb)})`, grave: q.tauxRemb > 0.2 })
    if (q.tauxDefaut !== null && qe.tauxDefaut !== null && q.tauxDefaut > Math.max(0.1, qe.tauxDefaut * 1.5)) signaux.push({ texte: `${pct(q.tauxDefaut)} de ses versements en retard (équipe ${pct(qe.tauxDefaut)})`, grave: false })
    if (role === 'setter') {
      const ts = div(a.showsSet, a.agendaSet), tse = div(equipeActuel.showsSet, equipeActuel.agendaSet)
      if (ts !== null && tse !== null && a.agendaSet >= 8 && ts < tse * 0.8) signaux.push({ texte: `Show de ses RDV ${pct(ts)} (équipe ${pct(tse)})`, grave: false })
    }
    const vj = parJour(a)
    if (vj !== null && medianeVolume && a.joursActifs >= 3 && vj < medianeVolume * 0.7) signaux.push({ texte: `${Math.round(vj)} ${role === 'closer' ? 'RDV' : 'appels'} par jour (équipe ${Math.round(medianeVolume)})`, grave: false })
    const vA = volume(a), vP = volume(p)
    if (vP > 0 && vA < vP * (utiles / ecoules) * 0.75 && utiles >= 3) signaux.push({ texte: `${role === 'closer' ? 'Cash' : 'RDV'} en baisse de ${pct(1 - vA / (vP * (utiles / ecoules)))} vs ${periode === 'mois' ? 'le mois' : 'la semaine'} passé${periode === 'mois' ? '' : 'e'}`, grave: false })

    const graves = signaux.filter(s => s.grave).length
    const statut: Statut = graves >= 1 || signaux.length >= 3 ? 'alerte'
      : signaux.length > 0 ? 'surveiller'
      : rythme !== null && rythme >= 1.1 ? 'feu' : 'cible'

    return {
      id: m.id, nom: m.nom, actuel: a, precedent: p, objectif, rythme,
      tendance: semaines.map(s => volume(somme(m.id, s, plus(s, 6)))),
      derniereActivite: derniere, qualite: q, statut, signaux,
    }
  })

  const ordre: Record<Statut, number> = { alerte: 0, surveiller: 1, cible: 2, feu: 3 }
  lignes.sort((a, b) => ordre[a.statut] - ordre[b.statut] || (a.rythme ?? 0) - (b.rythme ?? 0))

  return {
    role, periode, debut: f.debut, fin: f.fin, joursEcoules: joursOuvres, joursTotal: joursTravail(f.debut, f.fin),
    equipe: { actuel: equipeActuel, precedent: somme(null, pDebut, pFin), objectif: lignes.reduce((t, l) => t + l.objectif, 0), effectif: membres.length, qualite: qualiteEquipe },
    semaines: semaines.map(s => { const c = somme(null, s, plus(s, 6)); return { debut: s, cash: c.cash, ventes: c.ventes, volume: volume(c) } }),
    lignes,
  }
}

export function taux(role: RoleVente, c: Chiffres) {
  return role === 'closer'
    ? { show: div(c.shows, c.prevus), close: div(c.ventes, c.shows), pitch: div(c.pitchs, c.shows), contact: null, booking: null, avance: div(c.cashVente, c.contrats) }
    : { show: div(c.showsSet, c.agendaSet), close: div(c.ventes, c.showsSet), pitch: null, contact: div(c.contacts, c.appels), booking: div(c.rdv, c.contacts), avance: div(c.cashVente, c.contrats) }
}

function mediane(xs: number[]) {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}
