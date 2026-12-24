// Prévision du cash des 90 prochains jours, semaine par semaine, et rythme vers l'objectif annuel.
//   Récurrents  : versements prévus × taux réel de versements reçus
//   Nouvelles ventes : semaine 1 d'après l'agenda des closers (RDV × show × closing × cash moyen à la vente),
//                      ensuite la moyenne des 8 dernières semaines
//   Alveo       : dépôt mensuel moyen (3 derniers), placé vers le 7 du mois

import { allRows } from '@/lib/supabase/fetchAll'
import type { createAdminClient } from '@/lib/supabase/admin'

type DB = ReturnType<typeof createAdminClient>
const plus = (s: string, n: number) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const recurrent = (e: { close_type: string | null; notes: string | null }) => e.close_type === 'recurring' || !!e.notes?.startsWith('Récurrent') || !!e.notes?.startsWith('Versement')
const estAlveo = (e: { client_name: string | null }) => (e.client_name ?? '').trim().toLowerCase().startsWith('alveo')

export interface SemainePrev { debut: string; fin: string; recurrents: number; recurrentsPrevus: number; recurrentsFuturs: number; ventes: number; alveo: number; total: number; source: 'agenda' | 'moyenne' }
export interface Prevision {
  semaines: SemainePrev[]
  j30: number; j60: number; j90: number
  hypotheses: { resteParVente: number; recouvrement: number; ventesSemaine: number; show: number; closing: number; cashParVente: number; rdvAgenda: number; alveoMensuel: number }
  enRetard: { n: number; montant: number }
  annee: { annee: number; objectif: number | null; fait: number; projection: number; moyenneMois: number; requisParMois: number | null; moisRestants: number }
}

export async function chargerPrevision(db: DB, aujourdhui: string, snapshots: Map<string, number>): Promise<Prevision> {
  const fin = plus(aujourdhui, 90)
  const maintenant = new Date().toISOString()
  const [futurR, histR, cashR, closersR, { data: agenda }, retardR] = await Promise.all([
    allRows(db.from('recurring_occurrences').select('date_attendue, montant_attendu, recurring_deals!inner(annule_le, rembourse_le)').gte('date_attendue', aujourdhui).lte('date_attendue', fin).eq('recu', false)),
    allRows(db.from('recurring_occurrences').select('montant_attendu, montant_recu, recu, recurring_deals!inner(annule_le, rembourse_le)').gte('date_attendue', plus(aujourdhui, -120)).lt('date_attendue', plus(aujourdhui, -30))),
    allRows(db.from('cash_entries').select('entry_date, collected, montant_courant, close_type, notes, client_name, is_refunded').gte('entry_date', plus(aujourdhui, -400))),
    allRows(db.from('closer_entries').select('scheduled_calls, show_calls').gte('entry_date', plus(aujourdhui, -30)).lt('entry_date', aujourdhui)),
    db.from('rdv_closers').select('debut, statut').gte('debut', maintenant).lt('debut', plus(aujourdhui, 7) + 'T23:59:59'),
    allRows(db.from('recurring_occurrences').select('montant_attendu, recurring_deals!inner(annule_le, rembourse_le)').lt('date_attendue', aujourdhui).gte('date_attendue', plus(aujourdhui, -60)).eq('recu', false)),
  ])
  const actif = (o: any) => { const d = Array.isArray(o.recurring_deals) ? o.recurring_deals[0] : o.recurring_deals; return d && !d.annule_le && !d.rembourse_le }

  // Taux de versements reçus (versements dus il y a 30 à 120 jours)
  const hist = ((histR.data ?? []) as any[]).filter(actif)
  const du = hist.reduce((t, o) => t + Number(o.montant_attendu ?? 0), 0)
  const recu = hist.filter(o => o.recu).reduce((t, o) => t + Number(o.montant_recu ?? o.montant_attendu ?? 0), 0)
  const recouvrement = du > 0 ? Math.min(1, recu / du) : 0.9

  // Nouvelles ventes : moyenne des 8 dernières semaines complètes, cash moyen par vente sur 90 jours
  const cash = ((cashR.data ?? []) as any[]).filter(e => !e.is_refunded)
  const ventes = cash.filter(e => !recurrent(e) && !estAlveo(e) && e.close_type !== 'financement')
  const debut8 = plus(aujourdhui, -56)
  const ventesSemaine = ventes.filter(e => e.entry_date >= debut8 && e.entry_date < aujourdhui).reduce((t, e) => t + Number(e.collected ?? 0), 0) / 8
  const v90 = ventes.filter(e => e.entry_date >= plus(aujourdhui, -90))
  const cashParVente = v90.length ? v90.reduce((t, e) => t + Number(e.collected ?? 0), 0) / v90.length : 0
  // Ce qui reste à payer en moyenne sur une vente (payé ensuite en 2 versements, vers +4 et +8 semaines)
  const resteParVente = v90.length ? v90.reduce((t, e) => t + Math.max(0, Number(e.montant_courant ?? 0) - Number(e.collected ?? 0)), 0) / v90.length : 0
  let prevus = 0, shows = 0
  for (const c of (closersR.data ?? []) as any[]) { prevus += c.scheduled_calls ?? 0; shows += c.show_calls ?? 0 }
  const show = prevus ? shows / prevus : 0.6
  const nVentes30 = ventes.filter(e => e.entry_date >= plus(aujourdhui, -30) && e.entry_date < aujourdhui).length
  const closing = shows ? Math.min(1, nVentes30 / shows) : 0.25
  const rdvAgenda = ((agenda ?? []) as any[]).filter(r => !['cancelled', 'noshow'].includes(r.statut)).length

  // Alveo : moyenne des 3 derniers dépôts
  const depots = cash.filter(estAlveo).sort((a, b) => b.entry_date.localeCompare(a.entry_date)).slice(0, 3)
  const alveoMensuel = depots.length ? depots.reduce((t, e) => t + Number(e.collected ?? 0), 0) / depots.length : 0

  // Semaines
  const futurs = ((futurR.data ?? []) as any[]).filter(actif)
  const semaines: SemainePrev[] = []
  const futursVentes = Array(13 + 9).fill(0)    // récurrents qui viendront des ventes pas encore faites
  for (let i = 0; i < 13; i++) {
    const d = plus(aujourdhui, i * 7), f = plus(d, 6)
    const recPrevus = futurs.filter(o => o.date_attendue >= d && o.date_attendue <= f).reduce((t, o) => t + Number(o.montant_attendu ?? 0), 0)
    const parAgenda = i === 0 && rdvAgenda > 0
    const v = parAgenda ? rdvAgenda * show * closing * cashParVente : ventesSemaine
    const nb = cashParVente > 0 ? v / cashParVente : 0
    futursVentes[i + 4] += nb * resteParVente / 2 * recouvrement
    futursVentes[i + 8] += nb * resteParVente / 2 * recouvrement
    let alv = 0
    for (let j = 0; j < 7; j++) { const x = plus(d, j); if (x.slice(8, 10) === '07') alv += alveoMensuel }
    const r = recPrevus * recouvrement + futursVentes[i]
    semaines.push({ debut: d, fin: f, recurrents: Math.round(r), recurrentsPrevus: Math.round(recPrevus), recurrentsFuturs: Math.round(futursVentes[i]), ventes: Math.round(v), alveo: Math.round(alv), total: Math.round(r + v + alv), source: parAgenda ? 'agenda' : 'moyenne' })
  }
  const somme = (n: number) => { let t = 0; for (const s of semaines) { const jours = Math.min(7, Math.max(0, n - (new Date(s.debut).getTime() - new Date(aujourdhui).getTime()) / 864e5)); t += s.total * jours / 7 } return Math.round(t) }
  const retards = ((retardR.data ?? []) as any[]).filter(actif)

  // Rythme annuel : à partir du 15 décembre, on regarde l'année qui vient
  const an = Number(aujourdhui.slice(0, 4)) + (aujourdhui.slice(5) >= '12-15' ? 1 : 0)
  const { data: obj } = await db.from('objectifs_entreprise').select('cash').eq('annee', an).maybeSingle()
  const parMois = new Map<string, number>()
  for (const e of cash) parMois.set(e.entry_date.slice(0, 7), (parMois.get(e.entry_date.slice(0, 7)) ?? 0) + Number(e.collected ?? 0))
  for (const [k, v] of snapshots) parMois.set(k, v)
  const moisCourant = aujourdhui.slice(0, 7)
  const trois: string[] = []
  { const x = new Date(moisCourant + '-01T00:00:00Z'); for (let i = 0; i < 3; i++) { x.setUTCMonth(x.getUTCMonth() - 1); trois.push(x.toISOString().slice(0, 7)) } }
  const moyenneMois = trois.reduce((t, k) => t + (parMois.get(k) ?? 0), 0) / 3
  const fait = an > Number(aujourdhui.slice(0, 4)) ? 0 : [...parMois.entries()].filter(([k]) => k.startsWith(String(an)) && k < moisCourant).reduce((t, [, v]) => t + v, 0) + (parMois.get(moisCourant) ?? 0)
  const moisRestants = an > Number(aujourdhui.slice(0, 4)) ? 12 : 12 - Number(aujourdhui.slice(5, 7)) + (1 - Number(aujourdhui.slice(8, 10)) / 30)
  const objectif = obj ? Number(obj.cash) : null
  return {
    semaines, j30: somme(30), j60: somme(60), j90: somme(90),
    hypotheses: { resteParVente: Math.round(resteParVente), recouvrement, ventesSemaine: Math.round(ventesSemaine), show, closing, cashParVente: Math.round(cashParVente), rdvAgenda, alveoMensuel: Math.round(alveoMensuel) },
    enRetard: { n: retards.length, montant: Math.round(retards.reduce((t, o) => t + Number(o.montant_attendu ?? 0), 0)) },
    annee: {
      annee: an, objectif, fait: Math.round(fait), projection: Math.round(fait + moyenneMois * moisRestants), moyenneMois: Math.round(moyenneMois),
      requisParMois: objectif !== null && moisRestants > 0 ? Math.round((objectif - fait) / moisRestants) : null, moisRestants: Math.round(moisRestants * 10) / 10,
    },
  }
}
