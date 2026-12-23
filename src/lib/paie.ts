// Paie d'une période : ce que chaque personne reçoit, en 4 lignes (salaire, commissions, bonus, ajustements),
// les vérifications avant de confirmer, et la comparaison avec la paie précédente.

import { allRows } from '@/lib/supabase/fetchAll'
import type { createAdminClient } from '@/lib/supabase/admin'
import { normaliserPlan, planEnVigueur, type PlanRem } from '@/lib/remuneration'
import type { PeriodeItem } from '@/lib/payroll'

type DB = ReturnType<typeof createAdminClient>

export type TypeLigne = 'vente' | 'recurrent' | 'alveo' | 'bonus' | 'remboursement'
export interface LignePaie { id: string; client: string; type: TypeLigne; montant: number; collecte: number | null; date: string }
export interface PersonnePaie {
  id: string
  nom: string
  role: string
  payroll: boolean
  salaire: number
  commissions: number
  bonus: number
  ajustements: number
  override: number
  overridePct: number
  csm: number
  total: number
  precedent: number | null
  lignes: LignePaie[]
}
export interface Verification { ton: 'rouge' | 'orange'; titre: string; detail: string }
export interface Paie {
  periode: PeriodeItem
  statut: 'preparation' | 'payee'
  confirmeLe: string | null
  personnes: PersonnePaie[]
  total: number
  totalPayroll: number
  totalAutonomes: number
  precedent: number | null
  verifications: Verification[]
  cashPeriode: number
}

const typeDe = (n: string | null): TypeLigne =>
  n?.startsWith('Remboursement') ? 'remboursement'
    : n?.startsWith('Bonus') ? 'bonus'
    : n?.startsWith('Alveo|') ? 'alveo'
    : n?.startsWith('Récurrent') || n?.startsWith('Versement') ? 'recurrent' : 'vente'

const EXCLUS = ['samuel giroux']

export async function chargerPaie(db: DB, periode: PeriodeItem, precedente: PeriodeItem | null): Promise<Paie> {
  const [lignesR, lignesPrecR, { data: profils }, { data: plansR }, { data: paieR }, csmR, csmPrecR, cashR] = await Promise.all([
    allRows(db.from('paye_entries').select('id, client_name, closer_id, setter_id, commission, commission_setter, notes, created_at, cash_entry_id, cash_entries(collected, is_refunded, entry_date)').eq('period_label', periode.label)),
    precedente ? allRows(db.from('paye_entries').select('closer_id, setter_id, commission, commission_setter').eq('period_label', precedente.label)) : Promise.resolve({ data: [] }),
    db.from('profiles').select('id, full_name, role, roles, active'),
    db.from('plans_remuneration').select('*'),
    db.from('paies').select('statut, confirme_le').eq('period_label', periode.label).maybeSingle(),
    allRows(db.from('csm_commissions').select('csm_id, amount, created_at').gte('created_at', periode.start).lte('created_at', periode.end + 'T23:59:59')),
    precedente ? allRows(db.from('csm_commissions').select('csm_id, amount').gte('created_at', precedente.start).lte('created_at', precedente.end + 'T23:59:59')) : Promise.resolve({ data: [] }),
    allRows(db.from('cash_entries').select('collected').gte('entry_date', periode.start).lte('entry_date', periode.end).eq('is_refunded', false)),
  ])
  const plans: PlanRem[] = ((plansR ?? []) as Record<string, unknown>[]).map(normaliserPlan)
  const nomDe = new Map(((profils ?? []) as { id: string; full_name: string | null }[]).map(p => [p.id, p.full_name ?? '—']))
  const roleDe = new Map(((profils ?? []) as { id: string; role: string }[]).map(p => [p.id, p.role]))
  const actifs = new Set(((profils ?? []) as { id: string; active: boolean }[]).filter(p => p.active).map(p => p.id))
  const cashPeriode = ((cashR.data ?? []) as { collected: number | null }[]).reduce((t, e) => t + Number(e.collected ?? 0), 0)

  const parPersonne = new Map<string, PersonnePaie>()
  const personne = (id: string) => {
    if (!parPersonne.has(id)) {
      const plan = planEnVigueur(plans, id, periode.start)
      parPersonne.set(id, {
        id, nom: nomDe.get(id) ?? '—', role: roleDe.get(id) ?? '', payroll: !!plan?.payroll,
        salaire: plan?.salaire ?? 0, commissions: 0, bonus: 0, ajustements: 0, csm: 0,
        overridePct: plan?.override_pct ?? 0, override: 0, total: 0, precedent: null, lignes: [],
      })
    }
    return parPersonne.get(id)!
  }
  // Toute personne active avec un plan apparaît, même sans vente
  for (const p of plans) if (actifs.has(p.user_id) && planEnVigueur(plans, p.user_id, periode.start)) personne(p.user_id)

  const verifications: Verification[] = []
  const lignes = (lignesR.data ?? []) as any[]
  for (const l of lignes) {
    const type = typeDe(l.notes)
    const ce = Array.isArray(l.cash_entries) ? l.cash_entries[0] : l.cash_entries
    for (const [uid, montant] of [[l.closer_id, Number(l.commission ?? 0)], [l.setter_id, Number(l.commission_setter ?? 0)]] as [string | null, number][]) {
      if (!uid || !montant) continue
      const p = personne(uid)
      if (type === 'bonus') p.bonus += montant
      else if (type === 'remboursement' || montant < 0) p.ajustements += montant
      else p.commissions += montant
      p.lignes.push({ id: l.id, client: l.client_name ?? '—', type, montant, collecte: ce?.collected ?? null, date: (ce?.entry_date ?? l.created_at).slice(0, 10) })
    }
    // Vérification : vente remboursée dont la commission n'a pas été retirée
    if (ce?.is_refunded && type !== 'remboursement') {
      const retire = lignes.some(x => x.cash_entry_id === l.cash_entry_id && typeDe(x.notes) === 'remboursement')
      if (!retire) verifications.push({ ton: 'orange', titre: `Commission sur une vente remboursée : ${l.client_name}`, detail: 'La vente est marquée remboursée, mais sa commission est encore dans cette paie.' })
    }
  }
  for (const c of (csmR.data ?? []) as { csm_id: string; amount: number | null }[]) personne(c.csm_id).csm += Number(c.amount ?? 0)

  // Paie précédente par personne, pour repérer les écarts
  const prec = new Map<string, number>()
  for (const l of (lignesPrecR.data ?? []) as any[]) {
    if (l.closer_id) prec.set(l.closer_id, (prec.get(l.closer_id) ?? 0) + Number(l.commission ?? 0))
    if (l.setter_id) prec.set(l.setter_id, (prec.get(l.setter_id) ?? 0) + Number(l.commission_setter ?? 0))
  }
  for (const c of (csmPrecR.data ?? []) as { csm_id: string; amount: number | null }[]) prec.set(c.csm_id, (prec.get(c.csm_id) ?? 0) + Number(c.amount ?? 0))

  const paie = paieR as { statut: 'preparation' | 'payee'; confirme_le: string | null } | null
  const personnes = [...parPersonne.values()].filter(p => !EXCLUS.includes(p.nom.trim().toLowerCase()))
  for (const p of personnes) {
    // Une fois la paie confirmée, l'override est déjà enregistré comme une ligne de bonus
    p.override = paie?.statut === 'payee' ? 0 : Math.round(cashPeriode * p.overridePct * 100) / 100
    p.total = Math.round((p.salaire + p.commissions + p.bonus + p.ajustements + p.csm + p.override) * 100) / 100
    if (precedente) {
      const planP = planEnVigueur(plans, p.id, precedente.start)
      p.precedent = Math.round(((prec.get(p.id) ?? 0) + (planP?.salaire ?? 0)) * 100) / 100
      if (p.precedent > 300 && p.total > 300 && Math.abs(p.total - p.precedent) / p.precedent > 0.6)
        verifications.push({ ton: 'orange', titre: `Écart inhabituel pour ${p.nom.split(' ')[0]}`, detail: `${Math.round(p.total).toLocaleString('fr-CA')} $ cette paie contre ${Math.round(p.precedent).toLocaleString('fr-CA')} $ la précédente.` })
    }
    if (p.total < 0) verifications.push({ ton: 'rouge', titre: `Total négatif pour ${p.nom.split(' ')[0]}`, detail: 'Les remboursements dépassent ce qu\'elle a gagné : le solde sera à reporter.' })
    p.lignes.sort((a, b) => a.date.localeCompare(b.date))
  }
  personnes.sort((a, b) => b.total - a.total)
  const somme = (f: (p: PersonnePaie) => boolean) => Math.round(personnes.filter(f).reduce((t, p) => t + p.total, 0) * 100) / 100
  const precedentTotal = precedente ? Math.round(personnes.reduce((t, p) => t + (p.precedent ?? 0), 0)) : null

  return {
    periode, statut: paie?.statut ?? 'preparation', confirmeLe: paie?.confirme_le ?? null,
    personnes, total: somme(() => true), totalPayroll: somme(p => p.payroll), totalAutonomes: somme(p => !p.payroll),
    precedent: precedentTotal, verifications, cashPeriode: Math.round(cashPeriode),
  }
}
