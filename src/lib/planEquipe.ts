// Plan du jour de toute l'équipe (admins) : RDV des closers et leurs targets, targets des setters,
// rencontres de la CSM, et une estimation des ventes et du cash de nouvelles ventes de la journée.

import type { createAdminClient } from '@/lib/supabase/admin'
import { allRows } from '@/lib/supabase/fetchAll'
import { DEBUT_JOUR_STANDARD, type RoleVente } from '@/lib/objectifs'

type DB = ReturnType<typeof createAdminClient>
type Row = Record<string, unknown>
const TZ = 'America/Toronto'
const num = (v: unknown) => Number(v ?? 0) || 0
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const plus = (s: string, n: number) => { const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const dow = (s: string) => new Date(s + 'T00:00:00Z').getUTCDay()
export function debutJour(jour: string) {
  const off = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'shortOffset' })
    .formatToParts(new Date(jour + 'T12:00:00Z')).find(p => p.type === 'timeZoneName')?.value ?? 'GMT-5'
  return new Date(Date.parse(jour + 'T00:00:00Z') - Number(off.replace('GMT', '') || 0) * 3600000).toISOString()
}
const recurrent = (e: Row) => e.close_type === 'recurring' || str(e.notes).startsWith('Récurrent') || str(e.notes).startsWith('Versement')

export interface RdvCloser { heure: string; prospect: string; statut: string; setter: string }
export interface PlanCloser {
  id: string; nom: string; rdv: RdvCloser[]; nbRdv: number; target: number; specifique: boolean
  taux: number | null; tauxEquipe: boolean; estimation: number; reel: { ventes: number; cash: number }
}
export interface PlanSetter { id: string; nom: string; targetRdv: number; targetConfirmations: number; specifique: boolean; reel: { rdv: number; confirmations: number } }
export interface PlanCsm { id: string; nom: string; rencontres: { type: string; clients: { id: string; nom: string; faite: boolean }[] }[] }
export interface PlanEquipe {
  jour: string; aujourdhui: string; jourWebi: boolean
  closers: PlanCloser[]; setters: PlanSetter[]; csms: PlanCsm[]
  estimation: { ventes: number; cash: number; rdv: number; taux: number | null; cashParVente: number; semaines: number }
  habituel: { rdv: number; ventes: number; cash: number } | null
  targets: { ventes: number; cash: number }
}

export async function chargerPlanEquipe(db: DB, jour: string, aujourdhui: string): Promise<PlanEquipe> {
  const S = debutJour(jour), E = debutJour(plus(jour, 1))
  const depuis = plus(jour, -84)          // 12 semaines
  const [{ data: profils }, { data: objectifs }, { data: rdv }, { data: ceJour }, { data: seJour }, histo, ventesR, { data: clients }] = await Promise.all([
    db.from('profiles').select('id, full_name, role, roles, active').eq('active', true),
    db.from('objectifs_vente').select('user_id, debut, ventes, rdv, confirmations').eq('periode', 'jour').in('debut', [jour, DEBUT_JOUR_STANDARD]),
    db.from('rdv_closers').select('id, closer_id, setter_id, debut, prospect, statut').gte('debut', S).lt('debut', E).order('debut'),
    db.from('closer_entries').select('user_id, scheduled_calls, closes, cash_collected').eq('entry_date', jour),
    db.from('setter_entries').select('user_id, rdv_booked, confirmations').eq('entry_date', jour),
    allRows(db.from('closer_entries').select('user_id, entry_date, scheduled_calls, closes').gte('entry_date', depuis).lt('entry_date', jour)),
    allRows(db.from('cash_entries').select('entry_date, collected, close_type, notes, client_name, closed_by').gte('entry_date', depuis).lte('entry_date', jour)),
    db.from('csm_clients').select('id, name, csm_id, status, onboarding_date, onboarding_done, m2_date, m2_done, m3_date, m3_done, m4_date, m4_done')
      .or(`onboarding_date.eq.${jour},m2_date.eq.${jour},m3_date.eq.${jour},m4_date.eq.${jour}`),
  ])

  const tous = (profils ?? []) as Row[]
  const rolesDe = (p: Row) => [p.role, ...((p.roles ?? []) as string[])].map(String)
  const noms = new Map(tous.map(p => [String(p.id), String(p.full_name ?? '?')]))
  const membres = tous.filter(p => { const r = rolesDe(p); return !r.includes('admin') && (r.includes('closer') || r.includes('setter')) })
    .map(p => ({ id: String(p.id), nom: String(p.full_name ?? '?'), role: (rolesDe(p).includes('setter') ? 'setter' : 'closer') as RoleVente }))
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
  const obj = (id: string) => {
    const l = ((objectifs ?? []) as Row[]).filter(o => o.user_id === id)
    const spec = l.find(o => o.debut === jour)
    const o = spec ?? l.find(x => x.debut === DEBUT_JOUR_STANDARD)
    return { ventes: num(o?.ventes), rdv: num(o?.rdv), confirmations: num(o?.confirmations), specifique: !!spec }
  }

  // Ventes du jour (nouvelles ventes seulement) et historique du même jour de semaine
  const ventes = ((ventesR.data ?? []) as Row[]).filter(e => !recurrent(e) && !str(e.client_name).toLowerCase().startsWith('alveo') && e.close_type !== 'refund')
  const memeJour = (d: string) => dow(d) === dow(jour)
  const h = ((histo.data ?? []) as Row[]).filter(e => memeJour(str(e.entry_date)))
  const parCloser = new Map<string, { rdv: number; ventes: number }>()
  for (const e of h) { const k = str(e.user_id); const x = parCloser.get(k) ?? { rdv: 0, ventes: 0 }; x.rdv += num(e.scheduled_calls); x.ventes += num(e.closes); parCloser.set(k, x) }
  const equipe = [...parCloser.values()].reduce((a, x) => ({ rdv: a.rdv + x.rdv, ventes: a.ventes + x.ventes }), { rdv: 0, ventes: 0 })
  const tauxEquipe = equipe.rdv >= 20 ? equipe.ventes / equipe.rdv : null
  const ventesAvant = ventes.filter(e => str(e.entry_date) < jour)
  const ventesMemeJour = ventesAvant.filter(e => memeJour(str(e.entry_date)))
  const base = ventesMemeJour.length >= 10 ? ventesMemeJour : ventesAvant
  const cashParVente = base.length ? base.reduce((s, e) => s + num(e.collected), 0) / base.length : 0
  const joursHisto = new Set(h.map(e => str(e.entry_date))).size

  const rdvJour = ((rdv ?? []) as Row[]).filter(r => str(r.statut) !== 'cancelled')
  const closers: PlanCloser[] = membres.filter(m => m.role === 'closer').map(m => {
    const liste = rdvJour.filter(r => r.closer_id === m.id).map(r => ({
      heure: new Intl.DateTimeFormat('fr-CA', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(str(r.debut))),
      prospect: str(r.prospect) || 'Prospect', statut: str(r.statut), setter: r.setter_id ? (noms.get(str(r.setter_id)) ?? '').split(' ')[0] : '',
    }))
    const entree = ((ceJour ?? []) as Row[]).find(e => e.user_id === m.id)
    const nbRdv = Math.max(liste.length, num(entree?.scheduled_calls))
    const hist = parCloser.get(m.id)
    const tauxPerso = hist && hist.rdv >= 10 ? hist.ventes / hist.rdv : null
    const taux = tauxPerso ?? tauxEquipe
    const o = obj(m.id)
    const vJour = ventes.filter(e => str(e.entry_date) === jour && e.closed_by === m.id)
    return {
      id: m.id, nom: m.nom, rdv: liste, nbRdv, target: o.ventes, specifique: o.specifique,
      taux, tauxEquipe: tauxPerso === null, estimation: taux !== null ? nbRdv * taux : 0,
      reel: { ventes: vJour.length, cash: vJour.reduce((s, e) => s + num(e.collected), 0) },
    }
  }).sort((a, b) => b.nbRdv - a.nbRdv || a.nom.localeCompare(b.nom, 'fr'))

  const setters: PlanSetter[] = membres.filter(m => m.role === 'setter').map(m => {
    const o = obj(m.id)
    const e = ((seJour ?? []) as Row[]).find(x => x.user_id === m.id)
    return { id: m.id, nom: m.nom, targetRdv: o.rdv, targetConfirmations: o.confirmations, specifique: o.specifique, reel: { rdv: num(e?.rdv_booked), confirmations: num(e?.confirmations) } }
  })

  // Rencontres de la CSM aujourd'hui, par type
  const csmIds = tous.filter(p => rolesDe(p).some(r => r === 'csm' || r === 'head_csm')).map(p => String(p.id))
  const TYPES = [['onboarding', 'Onboarding'], ['m2', 'M2'], ['m3', 'M3'], ['m4', 'M4']] as const
  const csms: PlanCsm[] = csmIds.map(id => ({
    id, nom: noms.get(id) ?? 'CSM',
    rencontres: TYPES.map(([k, n]) => ({
      type: n,
      clients: ((clients ?? []) as Row[]).filter(c => c.csm_id === id && c[`${k}_date`] === jour && c.status !== 'refund' && c.status !== 'dropped')
        .map(c => ({ id: str(c.id), nom: str(c.name), faite: !!c[`${k}_done`] })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')),
    })).filter(r => r.clients.length),
  })).filter(c => c.rencontres.length || csmIds.length === 1)

  const estVentes = closers.reduce((s, c) => s + c.estimation, 0)
  const nbRdv = closers.reduce((s, c) => s + c.nbRdv, 0)
  const semaines = Math.max(1, joursHisto)
  const cashHabituel = ventesMemeJour.reduce((s, e) => s + num(e.collected), 0) / semaines
  const targetVentes = closers.reduce((s, c) => s + c.target, 0)
  return {
    jour, aujourdhui, jourWebi: dow(jour) === 1 || dow(jour) === 2,
    closers, setters, csms,
    estimation: { ventes: estVentes, cash: estVentes * cashParVente, rdv: nbRdv, taux: nbRdv ? estVentes / nbRdv : tauxEquipe, cashParVente, semaines: joursHisto },
    habituel: joursHisto ? { rdv: equipe.rdv / semaines, ventes: ventesMemeJour.length / semaines, cash: cashHabituel } : null,
    targets: { ventes: targetVentes, cash: targetVentes * cashParVente },
  }
}
