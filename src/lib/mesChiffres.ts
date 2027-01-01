// « Mes chiffres » d'une closer ou d'une setter : l'entonnoir de la période, des comparaisons justes
// (au même moment de la période précédente, sa moyenne et celle de l'équipe) et le calendrier du mois.
// Une seule source de vérité : les ventes et le cash viennent des vraies ventes (cash_entries),
// l'activité vient de la saisie du jour (remplie automatiquement depuis GHL), l'objectif vient d'Objectifs.

import { allRows } from '@/lib/supabase/fetchAll'
import type { createAdminClient } from '@/lib/supabase/admin'
import { fenetre, cibleDe, rowsMembre, type ObjectifRow, type RoleVente } from '@/lib/objectifs'

type DB = ReturnType<typeof createAdminClient>
const plus = (s: string, n: number) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const ecart = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)
const recurrent = (e: any) => e.close_type === 'recurring' || !!e.notes?.startsWith('Récurrent') || !!e.notes?.startsWith('Versement')
const estVente = (e: any) => !recurrent(e) && !(e.client_name ?? '').toLowerCase().startsWith('alveo') && e.close_type !== 'refund'

export type PeriodeChiffres = 'semaine' | 'mois' | 'trimestre' | 'annee'
export interface Etape { cle: string; label: string; valeur: number; taux?: { label: string; v: number | null; moi: number | null; equipe: number | null } }
export interface BlocChiffres {
  periode: PeriodeChiffres
  libelle: string
  debut: string
  fin: string
  ecoules: number
  jours: number
  etapes: Etape[]
  cash: number
  cashPrec: number
  objectif: number
  ventes: number
  ventesPrec: number
  libellePrec: string
  autres: { label: string; valeur: number }[]
}
export interface JourCalendrier { date: string; statut: 'atteint' | 'manque' | 'actif' | 'vide' | 'futur'; confirme: boolean; resume: string }
export interface MesChiffres { blocs: BlocChiffres[]; calendrier: { mois: string; jours: JourCalendrier[] }; role: RoleVente }

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

function bornes(p: PeriodeChiffres, ref: string, auj: string) {
  if (p === 'trimestre') {
    const m = Number(ref.slice(5, 7)), q = Math.floor((m - 1) / 3)
    const debut = `${ref.slice(0, 4)}-${String(q * 3 + 1).padStart(2, '0')}-01`
    const fin = new Date(Date.UTC(Number(ref.slice(0, 4)), q * 3 + 3, 0)).toISOString().slice(0, 10)
    const jours = ecart(debut, fin) + 1
    const ecoules = auj < debut ? 0 : auj > fin ? jours : ecart(debut, auj) + 1
    return { debut, fin, jours, ecoules }
  }
  const f = fenetre(p, ref, auj)
  return { debut: f.debut, fin: f.fin, jours: f.jours, ecoules: f.ecoules }
}
function precedente(p: PeriodeChiffres, debut: string) {
  if (p === 'semaine') return plus(debut, -7)
  const d = new Date(debut + 'T00:00:00Z')
  d.setUTCMonth(d.getUTCMonth() - (p === 'mois' ? 1 : p === 'trimestre' ? 3 : 12))
  return d.toISOString().slice(0, 10)
}

export async function chargerMesChiffres(db: DB, membre: { id: string; role: RoleVente }, ref: string, aujourdhui: string): Promise<MesChiffres> {
  const closer = membre.role === 'closer'
  const table = closer ? 'closer_entries' : 'setter_entries'
  const col = closer ? 'closed_by' : 'set_by'
  const depuis = plus(`${ref.slice(0, 4)}-01-01`, -400)
  const { data: equipe } = await db.from('profiles').select('id, role, roles').eq('active', true)
  const ids = (equipe ?? []).filter(p => {
    const r = [p.role, ...((p.roles ?? []) as string[])]
    if (r.includes('admin')) return false
    return membre.role === 'setter' ? r.includes('setter') : r.includes('closer') && !r.includes('setter')
  }).map(p => p.id as string)
  const [actR, cashR, actEqR, cashEqR, { data: obj }] = await Promise.all([
    allRows(db.from(table).select('*').eq('user_id', membre.id).gte('entry_date', depuis)),
    allRows(db.from('cash_entries').select('entry_date, collected, close_type, notes, client_name, is_refunded').eq(col, membre.id).gte('entry_date', depuis)),
    allRows(db.from(table).select('*').in('user_id', ids).gte('entry_date', plus(aujourdhui, -90))),
    allRows(db.from('cash_entries').select('entry_date, collected, close_type, notes, client_name, is_refunded, ' + col).in(col, ids).gte('entry_date', plus(aujourdhui, -90))),
    db.from('objectifs_vente').select('user_id, periode, debut, cash, ventes, rdv, paie, confirmations, updated_by').eq('user_id', membre.id),
  ])
  const act = (actR.data ?? []) as any[]
  const cash = ((cashR.data ?? []) as any[]).filter(e => !e.is_refunded)
  const rows = rowsMembre((obj ?? []) as ObjectifRow[], membre.id)

  const somme = (liste: any[], debut: string, fin: string, champ: string) => liste.filter(e => e.entry_date >= debut && e.entry_date <= fin).reduce((t, e) => t + Number(e[champ] ?? 0), 0)
  const nbVentes = (liste: any[], debut: string, fin: string) => liste.filter(e => e.entry_date >= debut && e.entry_date <= fin && estVente(e)).length
  const cashDe = (liste: any[], debut: string, fin: string) => liste.filter(e => e.entry_date >= debut && e.entry_date <= fin).reduce((t, e) => t + Number(e.collected ?? 0), 0)
  const div = (a: number, b: number) => (b > 0 ? a / b : null)

  // Moyennes sur 90 jours : elle, et l'équipe
  const d90 = plus(aujourdhui, -90), hier = plus(aujourdhui, -1)
  const actEq = (actEqR.data ?? []) as any[]
  const cashEq = ((cashEqR.data ?? []) as any[]).filter(e => !e.is_refunded)
  const tauxDe = (a: any[], c: any[], debut: string, fin: string): Record<string, number | null> => closer ? {
    presence: div(somme(a, debut, fin, 'show_calls'), somme(a, debut, fin, 'scheduled_calls')),
    pitch: div(somme(a, debut, fin, 'pitch_calls'), somme(a, debut, fin, 'show_calls')),
    closing: div(nbVentes(c, debut, fin), somme(a, debut, fin, 'pitch_calls')),
  } : {
    contact: div(somme(a, debut, fin, 'contacts'), somme(a, debut, fin, 'attempts')),
    booking: div(somme(a, debut, fin, 'rdv_booked'), somme(a, debut, fin, 'contacts')),
    presence: div(somme(a, debut, fin, 'showed'), somme(a, debut, fin, 'rdv_agenda')),
  }
  const moi90 = tauxDe(act, cash, d90, hier)
  const eq90 = tauxDe(actEq, cashEq, d90, hier)

  const blocs: BlocChiffres[] = (['semaine', 'mois', 'trimestre', 'annee'] as PeriodeChiffres[]).map(p => {
    const b = bornes(p, ref, aujourdhui)
    const finVue = b.fin < aujourdhui ? b.fin : aujourdhui
    const pd = precedente(p, b.debut)
    const pf = plus(pd, Math.max(0, b.ecoules - 1))          // même moment de la période précédente
    const t = tauxDe(act, cash, b.debut, finVue)
    const tx = (cle: string, label: string) => ({ label, v: t[cle], moi: moi90[cle], equipe: eq90[cle] })
    const etapes: Etape[] = closer ? [
      { cle: 'prevus', label: 'RDV prévus', valeur: somme(act, b.debut, finVue, 'scheduled_calls') },
      { cle: 'presents', label: 'Présents', valeur: somme(act, b.debut, finVue, 'show_calls'), taux: tx('presence', 'Taux de présence') },
      { cle: 'pitches', label: 'Pitchés', valeur: somme(act, b.debut, finVue, 'pitch_calls'), taux: tx('pitch', 'Taux de pitch') },
      { cle: 'ventes', label: 'Ventes', valeur: nbVentes(cash, b.debut, finVue), taux: tx('closing', 'Taux de closing') },
    ] : [
      { cle: 'appels', label: 'Appels', valeur: somme(act, b.debut, finVue, 'attempts') },
      { cle: 'contacts', label: 'Contacts', valeur: somme(act, b.debut, finVue, 'contacts'), taux: tx('contact', 'Taux de contact') },
      { cle: 'rdv', label: 'RDV bookés', valeur: somme(act, b.debut, finVue, 'rdv_booked'), taux: tx('booking', 'Taux de booking') },
      { cle: 'presents', label: 'Présents', valeur: somme(act, b.debut, finVue, 'showed'), taux: tx('presence', 'Taux de présence') },
    ]
    let objectif = 0
    if (p === 'trimestre') {
      // Seulement quand les 3 mois sont choisis : une somme partielle donnerait un objectif de trimestre trop bas
      const mois = [0, 1, 2].map(i => { const m = new Date(b.debut + 'T00:00:00Z'); m.setUTCMonth(m.getUTCMonth() + i); return cibleDe(fenetre('mois', m.toISOString().slice(0, 10), aujourdhui), rows).cible.cash })
      objectif = mois.every(c => c > 0) ? mois.reduce((t, c) => t + c, 0) : 0
    }
    else objectif = cibleDe(fenetre(p, ref, aujourdhui), rows).cible.cash
    const libelle = p === 'semaine' ? `Semaine du ${Number(b.debut.slice(8, 10))} ${MOIS[Number(b.debut.slice(5, 7)) - 1]}`
      : p === 'mois' ? `${MOIS[Number(b.debut.slice(5, 7)) - 1]} ${b.debut.slice(0, 4)}`
      : p === 'trimestre' ? `T${Math.floor((Number(b.debut.slice(5, 7)) - 1) / 3) + 1} ${b.debut.slice(0, 4)}` : b.debut.slice(0, 4)
    const libellePrec = b.ecoules >= b.jours ? (p === 'semaine' ? 'la semaine d\'avant' : p === 'mois' ? MOIS[Number(pd.slice(5, 7)) - 1] : p === 'trimestre' ? 'le trimestre d\'avant' : pd.slice(0, 4))
      : `les ${b.ecoules} premiers jours ${p === 'semaine' ? 'de la semaine d\'avant' : p === 'mois' ? `de ${MOIS[Number(pd.slice(5, 7)) - 1]}` : p === 'trimestre' ? 'du trimestre d\'avant' : `de ${pd.slice(0, 4)}`}`
    const autres = closer ? [] : [{ label: 'Confirmations webi', valeur: somme(act, b.debut, finVue, 'confirmations') }, { label: 'Rebooks', valeur: somme(act, b.debut, finVue, 'rebook') }]
    return {
      periode: p, libelle, debut: b.debut, fin: b.fin, ecoules: b.ecoules, jours: b.jours, etapes,
      cash: Math.round(cashDe(cash, b.debut, finVue)), cashPrec: Math.round(cashDe(cash, pd, pf)), objectif: Math.round(objectif),
      ventes: nbVentes(cash, b.debut, finVue), ventesPrec: nbVentes(cash, pd, pf), libellePrec, autres,
    }
  })

  // Calendrier du mois de référence
  const mois = ref.slice(0, 7)
  const fm = fenetre('mois', ref, aujourdhui)
  const jours: JourCalendrier[] = []
  for (let j = fm.debut; j <= fm.fin; j = plus(j, 1)) {
    const lignes = act.filter(e => e.entry_date === j)
    const v = nbVentes(cash, j, j)
    const rdv = somme(act, j, j, 'rdv_booked')
    const activite = closer ? somme(act, j, j, 'scheduled_calls') : somme(act, j, j, 'attempts')
    const cible = cibleDe(fenetre('jour', j, aujourdhui), rows).cible
    const aObjectif = closer ? cible.ventes > 0 : cible.rdv > 0
    const atteint = closer ? v >= cible.ventes : rdv >= cible.rdv
    const statut: JourCalendrier['statut'] = j > aujourdhui ? 'futur' : aObjectif ? (atteint ? 'atteint' : j < aujourdhui ? 'manque' : 'actif') : activite > 0 || v > 0 ? 'actif' : 'vide'
    const resume = closer
      ? `${somme(act, j, j, 'scheduled_calls')} prévus · ${somme(act, j, j, 'show_calls')} présents · ${v} vente${v > 1 ? 's' : ''}${aObjectif ? ` (objectif ${cible.ventes})` : ''}`
      : `${somme(act, j, j, 'attempts')} appels · ${rdv} RDV${aObjectif ? ` (objectif ${cible.rdv})` : ''}`
    jours.push({ date: j, statut, confirme: lignes.some(l => l.confirme_le || l.created_by), resume })
  }
  return { blocs, calendrier: { mois, jours }, role: membre.role }
}
