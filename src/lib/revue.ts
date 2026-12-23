// Revue hebdomadaire de l'entreprise : toujours les mêmes chiffres clés, comparés à la semaine
// précédente et à l'objectif, la tendance sur 8 semaines, et ce qui a monté ou baissé.

import { allRows } from '@/lib/supabase/fetchAll'
import type { createAdminClient } from '@/lib/supabase/admin'
import { fenetre, cibleDe, type ObjectifRow, type RoleVente } from '@/lib/objectifs'

type DB = ReturnType<typeof createAdminClient>
const d = (s: string) => new Date(s + 'T00:00:00Z')
const plus = (s: string, n: number) => { const x = d(s); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
export const lundi = (s: string) => plus(s, -((d(s).getUTCDay() + 6) % 7))
const recurrent = (e: { close_type: string | null; notes: string | null }) =>
  e.close_type === 'recurring' || !!e.notes?.startsWith('Récurrent') || !!e.notes?.startsWith('Versement récurrent')
const div = (a: number, b: number) => (b > 0 ? a / b : null)

/** Semaine ISO (année, numéro) d'un lundi, pour lire weekly_perf. */
function semaineIso(l: string) {
  const jeudi = d(plus(l, 3))
  const an = jeudi.getUTCFullYear()
  const jan1 = Date.UTC(an, 0, 1)
  return { an, no: Math.floor((jeudi.getTime() - jan1) / 86400000 / 7) + 1 }
}

export type FormatR = 'argent' | 'nombre' | 'pct' | 'ratio'
export interface ChiffreCle {
  cle: string
  titre: string
  aide: string
  format: FormatR
  sens: 'haut' | 'bas'
  serie: (number | null)[]        // 8 semaines, la dernière = la semaine revue
  objectif?: number | null
  manque?: string
  detail?: string
}
export interface Mouvement { titre: string; texte: string; bon: boolean; ecart: number }
export interface MembreSemaine { id: string; nom: string; role: RoleVente; cash: number; objectif: number; ventes: number; rdv: number }

export interface Revue {
  semaine: string                 // lundi de la semaine revue
  fin: string
  semaines: string[]              // 8 lundis, du plus ancien au plus récent
  enCours: boolean
  chiffres: ChiffreCle[]
  hausses: Mouvement[]
  baisses: Mouvement[]
  membres: MembreSemaine[]
  notes: { notes: string | null; decisions: string | null; maj: string | null }
  decisionsPrecedentes: string | null
}

export async function chargerRevue(db: DB, semaine: string, aujourdhui: string): Promise<Revue> {
  const semaines = Array.from({ length: 8 }, (_, i) => plus(semaine, -7 * (7 - i)))
  const debut = semaines[0], fin = plus(semaine, 6)
  const idx = (date: string) => { const l = lundi(date); const i = semaines.indexOf(l); return i }

  const { data: profils } = await db.from('profiles').select('id, full_name, role, roles, active').eq('active', true)
  const membres = (profils ?? [])
    .filter(p => { const r = [p.role, ...((p.roles ?? []) as string[])]; return !r.includes('admin') && (r.includes('closer') || r.includes('setter')) })
    .map(p => { const r = [p.role, ...((p.roles ?? []) as string[])]; return { id: p.id as string, nom: (p.full_name ?? '?') as string, role: (r.includes('setter') ? 'setter' : 'closer') as RoleVente } })
  const ids = membres.map(m => m.id)

  const [cash, rembs, occ, setters, closers, perf, objR, { data: notes }, { data: prec }] = await Promise.all([
    allRows(db.from('cash_entries').select('entry_date, collected, montant_courant, close_type, notes, closed_by, set_by, client_name').gte('entry_date', debut).lte('entry_date', fin).eq('is_refunded', false)),
    allRows(db.from('cash_entries').select('refunded_at, collected, client_name').gte('refunded_at', debut).lte('refunded_at', fin).eq('is_refunded', true)),
    allRows(db.from('recurring_occurrences').select('date_attendue, montant_attendu, montant_recu, recu, recurring_deals!inner(annule_le, rembourse_le)').gte('date_attendue', debut).lte('date_attendue', fin)),
    allRows(db.from('setter_entries').select('user_id, entry_date, rdv_booked, rdv_agenda, showed').gte('entry_date', debut).lte('entry_date', fin)),
    allRows(db.from('closer_entries').select('user_id, entry_date, scheduled_calls, show_calls').gte('entry_date', debut).lte('entry_date', fin)),
    allRows(db.from('weekly_perf').select('year, week_number, source_type, budget').gte('year', d(debut).getUTCFullYear()).lte('year', d(fin).getUTCFullYear() + 1)),
    ids.length ? db.from('objectifs_vente').select('user_id, periode, debut, cash, ventes, rdv, paie, confirmations').in('user_id', ids).lte('debut', fin) : Promise.resolve({ data: [] }),
    db.from('revues_hebdo').select('notes, decisions, maj').eq('semaine', semaine).maybeSingle(),
    db.from('revues_hebdo').select('decisions').eq('semaine', plus(semaine, -7)).maybeSingle(),
  ])

  const z = () => semaines.map(() => 0)
  const cashS = z(), ventesS = z(), contratsS = z(), cashVenteS = z(), rembS = z(), rembN = z()
  const occDu = z(), occRecu = z(), rdvS = z(), agendaS = z(), showSet = z(), prevus = z(), shows = z(), pub = z()
  const pubConnue = semaines.map(() => false)
  const entrees = ((cash.data ?? []) as any[]).filter(e => !/\btest\b/i.test(e.client_name ?? ''))
  for (const e of entrees) {
    const i = idx(e.entry_date); if (i < 0) continue
    cashS[i] += Number(e.collected ?? 0)
    if (!recurrent(e)) { ventesS[i]++; contratsS[i] += Number(e.montant_courant ?? 0); cashVenteS[i] += Number(e.collected ?? 0) }
  }
  for (const e of (rembs.data ?? []) as any[]) { const i = idx(e.refunded_at); if (i >= 0) { rembS[i] += Number(e.collected ?? 0); rembN[i]++ } }
  for (const o of (occ.data ?? []) as any[]) {
    const rd = Array.isArray(o.recurring_deals) ? o.recurring_deals[0] : o.recurring_deals
    if (!rd || rd.annule_le || rd.rembourse_le) continue
    const i = idx(o.date_attendue); if (i < 0 || o.date_attendue > aujourdhui) continue
    occDu[i] += Number(o.montant_attendu ?? 0)
    if (o.recu) occRecu[i] += Number(o.montant_recu ?? o.montant_attendu ?? 0)
  }
  for (const e of (setters.data ?? []) as any[]) { const i = idx(e.entry_date); if (i >= 0) { rdvS[i] += e.rdv_booked ?? 0; agendaS[i] += e.rdv_agenda ?? 0; showSet[i] += e.showed ?? 0 } }
  for (const e of (closers.data ?? []) as any[]) { const i = idx(e.entry_date); if (i >= 0) { prevus[i] += e.scheduled_calls ?? 0; shows[i] += e.show_calls ?? 0 } }
  semaines.forEach((l, i) => {
    const { an, no } = semaineIso(l)
    for (const p of (perf.data ?? []) as any[]) if (p.year === an && p.week_number === no && Number(p.budget) > 0) { pub[i] += Number(p.budget); pubConnue[i] = true }
  })

  // Objectifs de la semaine : somme des objectifs des closers (cash, ventes) et des setters (RDV)
  const rows = ((objR as { data: unknown[] | null }).data ?? []) as ObjectifRow[]
  const fS = fenetre('semaine', semaine, aujourdhui)
  let objCash = 0, objVentes = 0, objRdv = 0
  const parMembre: MembreSemaine[] = membres.map(m => {
    const c = cibleDe(fS, rows.filter(r => r.user_id === m.id)).cible
    if (m.role === 'closer') { objCash += c.cash; objVentes += c.ventes } else objRdv += c.rdv
    const col = m.role === 'closer' ? 'closed_by' : 'set_by'
    const siennes = entrees.filter(e => e[col] === m.id && e.entry_date >= semaine && e.entry_date <= fin)
    const rdv = ((setters.data ?? []) as any[]).filter(e => e.user_id === m.id && e.entry_date >= semaine && e.entry_date <= fin).reduce((t, e) => t + (e.rdv_booked ?? 0), 0)
    return { id: m.id, nom: m.nom, role: m.role, cash: Math.round(siennes.reduce((t, e) => t + Number(e.collected ?? 0), 0)), objectif: c.cash, ventes: siennes.filter(e => !recurrent(e)).length, rdv }
  })

  const serie = (f: (i: number) => number | null) => semaines.map((_, i) => f(i))
  const sansPub = !pubConnue[7]
  const chiffres: ChiffreCle[] = [
    { cle: 'cash', titre: 'Cash collecté', aide: 'Tout l\'argent encaissé dans la semaine : nouvelles ventes et récurrents, hors taxes.', format: 'argent', sens: 'haut', serie: serie(i => Math.round(cashS[i])), objectif: objCash || null },
    { cle: 'ventes', titre: 'Nouvelles ventes', aide: 'Nombre de contrats signés (sans les versements récurrents).', format: 'nombre', sens: 'haut', serie: serie(i => ventesS[i]), objectif: objVentes || null },
    { cle: 'contrats', titre: 'Valeur des contrats signés', aide: 'Valeur totale des nouvelles ventes, ce qui rentrera au fil des versements.', format: 'argent', sens: 'haut', serie: serie(i => Math.round(contratsS[i])) },
    { cle: 'cashVente', titre: 'Cash à la vente', aide: 'Part de la valeur du contrat encaissée le jour de la vente. Plus c\'est haut, moins on dépend des récurrents.', format: 'pct', sens: 'haut', serie: serie(i => div(cashVenteS[i], contratsS[i])) },
    { cle: 'recurrents', titre: 'Récurrents encaissés', aide: 'Part des versements prévus dans la semaine qui sont rentrés.', format: 'pct', sens: 'haut', serie: serie(i => div(occRecu[i], occDu[i])), detail: occDu[7] ? `${Math.round(occRecu[7]).toLocaleString('fr-CA')} $ sur ${Math.round(occDu[7]).toLocaleString('fr-CA')} $ prévus` : undefined },
    { cle: 'rdv', titre: 'RDV bookés', aide: 'RDV bookés par les setters dans la semaine.', format: 'nombre', sens: 'haut', serie: serie(i => rdvS[i]), objectif: objRdv || null },
    { cle: 'show', titre: 'Taux de show', aide: 'Part des RDV prévus des closers qui se sont présentés.', format: 'pct', sens: 'haut', serie: serie(i => div(shows[i], prevus[i])) },
    { cle: 'closing', titre: 'Taux de closing', aide: 'Nouvelles ventes divisées par les RDV présentés.', format: 'pct', sens: 'haut', serie: serie(i => div(ventesS[i], shows[i])) },
    { cle: 'remb', titre: 'Remboursements', aide: 'Cash remboursé dans la semaine (date du remboursement).', format: 'argent', sens: 'bas', serie: serie(i => Math.round(rembS[i])), detail: rembN[7] ? `${rembN[7]} cliente${rembN[7] > 1 ? 's' : ''}` : undefined },
    { cle: 'cpa', titre: 'Coût pub par vente', aide: 'Dépense pub de la semaine (entrée dans Perf hebdo) divisée par les nouvelles ventes.', format: 'argent', sens: 'bas', serie: serie(i => pubConnue[i] ? div(pub[i], ventesS[i]) : null), manque: sansPub ? 'Dépense pub pas entrée dans Perf hebdo' : undefined },
    { cle: 'roas', titre: 'Retour sur la pub', aide: 'Cash collecté pour chaque dollar de pub.', format: 'ratio', sens: 'haut', serie: serie(i => pubConnue[i] ? div(cashS[i], pub[i]) : null), manque: sansPub ? 'Dépense pub pas entrée dans Perf hebdo' : undefined },
  ]

  // Ce qui a monté et baissé : écart de la semaine revue face à la moyenne des 4 semaines précédentes
  const mouvements: Mouvement[] = []
  for (const c of chiffres) {
    const v = c.serie[7]; if (v === null) continue
    const avant = c.serie.slice(3, 7).filter((x): x is number => x !== null)
    if (avant.length < 2) continue
    const moy = avant.reduce((t, x) => t + x, 0) / avant.length
    if (!moy) continue
    const ecart = (v - moy) / Math.abs(moy)
    if (Math.abs(ecart) < 0.08) continue
    const bon = (ecart > 0) === (c.sens === 'haut')
    const f = (x: number) => c.format === 'argent' ? `${Math.round(x).toLocaleString('fr-CA')} $` : c.format === 'pct' ? `${Math.round(x * 100)} %` : c.format === 'ratio' ? `${x.toFixed(1)} x` : `${Math.round(x * 10) / 10}`
    mouvements.push({ titre: c.titre, texte: `${f(v)} contre ${f(moy)} en moyenne les 4 semaines d'avant (${ecart > 0 ? '+' : ''}${Math.round(ecart * 100)} %)`, bon, ecart: Math.abs(ecart) })
  }
  const tri = (a: Mouvement, b: Mouvement) => b.ecart - a.ecart
  const n = (notes ?? null) as { notes: string | null; decisions: string | null; maj: string | null } | null

  return {
    semaine, fin, semaines, enCours: aujourdhui <= fin,
    chiffres,
    hausses: mouvements.filter(m => m.bon).sort(tri).slice(0, 3),
    baisses: mouvements.filter(m => !m.bon).sort(tri).slice(0, 3),
    membres: parMembre,
    notes: { notes: n?.notes ?? null, decisions: n?.decisions ?? null, maj: n?.maj ?? null },
    decisionsPrecedentes: (prec as { decisions: string | null } | null)?.decisions ?? null,
  }
}
