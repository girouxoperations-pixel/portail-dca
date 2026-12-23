// Paie d'une période : un relevé par personne, facile à vérifier ligne par ligne.
// Chaque commission montre son calcul (taux × cash encaissé), chaque bonus son palier, chaque ajustement sa raison.
// Les points à regarder sont attachés au relevé de la personne concernée.

import { allRows } from '@/lib/supabase/fetchAll'
import type { createAdminClient } from '@/lib/supabase/admin'
import { normaliserPlan, planEnVigueur, type PlanRem } from '@/lib/remuneration'
import type { PeriodeItem } from '@/lib/payroll'

type DB = ReturnType<typeof createAdminClient>

export type TypeLigne = 'vente' | 'recurrent' | 'alveo' | 'bonus' | 'remboursement'
export interface LignePaie {
  id: string
  client: string
  type: TypeLigne
  role: 'closer' | 'setter'
  montant: number
  collecte: number | null     // cash encaissé sur lequel la commission est calculée
  taux: number | null         // taux attendu selon le plan
  attendu: number | null      // taux × collecte
  date: string
  ecart: boolean              // commission différente du calcul attendu
  rembourse: boolean          // vente remboursée mais commission encore là
}
export interface Alerte { ton: 'rouge' | 'orange'; texte: string }
export interface PersonnePaie {
  id: string
  nom: string
  role: string
  payroll: boolean
  salaire: number
  commissions: number        // nouvelles + recurrents
  nouvelles: number          // commissions sur les nouvelles ventes (Alveo compris)
  recurrents: number         // commissions sur les versements récurrents
  bonus: number
  ajustements: number
  override: number
  overridePct: number
  csm: number
  total: number
  lignes: LignePaie[]
  csmLignes: { client: string; type: string; montant: number; date: string }[]
  sansCommission: { client: string; date: string; collecte: number; recurrent: boolean }[]   // ventes à son nom sans commission
  alertes: Alerte[]
  plan: { salaire: number; taux_closer: number; taux_setter: number; payroll: boolean } | null
  // Étape 1 : vérifiée par Jacinthe ; étape 2 : approuvée par les fondatrices. « a_revoir » : le total a changé depuis.
  validation: {
    statut: 'a_verifier' | 'verifiee' | 'approuvee' | 'a_revoir'
    verifiePar: string | null; verifieLe: string | null
    approuvePar: string | null; approuveLe: string | null
  }
}
export interface Paie {
  periode: PeriodeItem
  statut: 'preparation' | 'payee'
  confirmeLe: string | null
  personnes: PersonnePaie[]
  total: number
  totalPayroll: number
  totalAutonomes: number
  cashPeriode: number
  verifiees: number
  approuvees: number
}

const typeDe = (n: string | null): TypeLigne =>
  n?.startsWith('Remboursement') ? 'remboursement'
    : n?.startsWith('Bonus') ? 'bonus'
    : n?.startsWith('Alveo|') ? 'alveo'
    : n?.startsWith('Récurrent') || n?.startsWith('Versement') ? 'recurrent' : 'vente'

const EXCLUS = ['samuel giroux']
const r2 = (x: number) => Math.round(x * 100) / 100

export async function chargerPaie(db: DB, periode: PeriodeItem, seulement?: string): Promise<Paie> {
  const [lignesR, { data: profils }, { data: plansR }, { data: paieR }, csmR, cashR, { data: valR }] = await Promise.all([
    allRows(db.from('paye_entries').select('id, client_name, closer_id, setter_id, commission, commission_setter, notes, created_at, cash_entry_id, cash_entries(collected, is_refunded, entry_date)').eq('period_label', periode.label)),
    db.from('profiles').select('id, full_name, role, active'),
    db.from('plans_remuneration').select('*'),
    db.from('paies').select('statut, confirme_le').eq('period_label', periode.label).maybeSingle(),
    allRows(db.from('csm_commissions').select('csm_id, amount, created_at, client_name, type').gte('created_at', periode.start).lte('created_at', periode.end + 'T23:59:59')),
    allRows(db.from('cash_entries').select('id, client_name, entry_date, collected, closed_by, set_by, close_type, notes').gte('entry_date', periode.start).lte('entry_date', periode.end).eq('is_refunded', false)),
    db.from('paie_validations').select('*').eq('period_label', periode.label),
  ])
  const plans: PlanRem[] = ((plansR ?? []) as Record<string, unknown>[]).map(normaliserPlan)
  const prof = new Map(((profils ?? []) as { id: string; full_name: string | null; role: string; active: boolean }[]).map(p => [p.id, p]))
  const cashListe = (cashR.data ?? []) as { id: string; client_name: string | null; entry_date: string; collected: number | null; closed_by: string | null; set_by: string | null; close_type: string | null; notes: string | null }[]
  const cashPeriode = cashListe.reduce((t, e) => t + Number(e.collected ?? 0), 0)
  const paie = paieR as { statut: 'preparation' | 'payee'; confirme_le: string | null } | null

  // Commissions déjà créées pour les ventes de la période (dans n'importe quelle paie)
  const idsCash = cashListe.map(e => e.id)
  const dejaPayees = new Set<string>()
  for (let i = 0; i < idsCash.length; i += 200) {
    const { data } = await db.from('paye_entries').select('cash_entry_id, closer_id, setter_id').in('cash_entry_id', idsCash.slice(i, i + 200))
    for (const x of data ?? []) { if (x.closer_id) dejaPayees.add(`${x.cash_entry_id}|${x.closer_id}`); if (x.setter_id) dejaPayees.add(`${x.cash_entry_id}|${x.setter_id}`) }
  }

  const parPersonne = new Map<string, PersonnePaie>()
  const personne = (id: string) => {
    if (!parPersonne.has(id)) {
      const plan = planEnVigueur(plans, id, periode.start)
      const p = prof.get(id)
      parPersonne.set(id, {
        id, nom: p?.full_name ?? '—', role: p?.role ?? '', payroll: !!plan?.payroll,
        salaire: plan?.salaire ?? 0, commissions: 0, nouvelles: 0, recurrents: 0, bonus: 0, ajustements: 0, csm: 0,
        overridePct: plan?.override_pct ?? 0, override: 0, total: 0, lignes: [], csmLignes: [], sansCommission: [], alertes: [],
        plan: plan ? { salaire: plan.salaire, taux_closer: plan.taux_closer, taux_setter: plan.taux_setter, payroll: plan.payroll } : null,
        validation: { statut: 'a_verifier', verifiePar: null, verifieLe: null, approuvePar: null, approuveLe: null },
      })
    }
    return parPersonne.get(id)!
  }
  for (const p of plans) if (prof.get(p.user_id)?.active && planEnVigueur(plans, p.user_id, periode.start)) personne(p.user_id)

  for (const l of (lignesR.data ?? []) as any[]) {
    const type = typeDe(l.notes)
    const ce = Array.isArray(l.cash_entries) ? l.cash_entries[0] : l.cash_entries
    for (const [uid, montantBrut, role] of [[l.closer_id, l.commission, 'closer'], [l.setter_id, l.commission_setter, 'setter']] as [string | null, number | null, 'closer' | 'setter'][]) {
      const montant = Number(montantBrut ?? 0)
      if (!uid || !montant) continue
      const p = personne(uid)
      if (type === 'bonus') p.bonus += montant
      else if (type === 'remboursement' || montant < 0) p.ajustements += montant
      else { p.commissions += montant; if (type === 'recurrent') p.recurrents += montant; else p.nouvelles += montant }
      const plan = planEnVigueur(plans, uid, (ce?.entry_date ?? l.created_at).slice(0, 10))
      const taux = type === 'vente' || type === 'recurrent' ? (role === 'closer' ? plan?.taux_closer ?? 0.1 : plan?.taux_setter ?? 0.05) : null
      const collecte = ce?.collected != null ? Number(ce.collected) : null
      const attendu = taux !== null && collecte !== null ? r2(collecte * taux) : null
      const ecart = attendu !== null && montant > 0 && Math.abs(attendu - montant) > 1
      const rembourse = !!ce?.is_refunded && type !== 'remboursement' && montant > 0
      p.lignes.push({ id: l.id, client: l.client_name ?? '—', type, role, montant, collecte, taux, attendu, date: (ce?.entry_date ?? l.created_at).slice(0, 10), ecart, rembourse })
    }
  }
  for (const c of (csmR.data ?? []) as { csm_id: string; amount: number | null; created_at: string; client_name: string | null; type: string }[]) {
    const p = personne(c.csm_id)
    p.csm += Number(c.amount ?? 0)
    p.csmLignes.push({ client: c.client_name ?? '—', type: c.type, montant: Number(c.amount ?? 0), date: c.created_at.slice(0, 10) })
  }
  // Ventes de la période à son nom sans commission
  for (const e of cashListe) {
    if (!Number(e.collected)) continue
    for (const uid of [e.closed_by, e.set_by]) {
      if (!uid || dejaPayees.has(`${e.id}|${uid}`) || !parPersonne.has(uid)) continue
      parPersonne.get(uid)!.sansCommission.push({ client: e.client_name ?? '—', date: e.entry_date, collecte: Number(e.collected), recurrent: e.close_type === 'recurring' || !!e.notes?.startsWith('Récurrent') || !!e.notes?.startsWith('Versement') })
    }
  }

  const val = new Map(((valR ?? []) as any[]).map(v => [v.user_id as string, v]))
  const personnes = [...parPersonne.values()].filter(p => !EXCLUS.includes(p.nom.trim().toLowerCase()) && (!seulement || p.id === seulement))
  for (const p of personnes) {
    p.override = paie?.statut === 'payee' ? 0 : r2(cashPeriode * p.overridePct)
    p.total = r2(p.salaire + p.commissions + p.bonus + p.ajustements + p.csm + p.override)
    p.lignes.sort((a, b) => a.date.localeCompare(b.date))
    const nE = p.lignes.filter(l => l.ecart).length, nR = p.lignes.filter(l => l.rembourse).length
    if (nR) p.alertes.push({ ton: 'rouge', texte: `${nR} commission${nR > 1 ? 's' : ''} sur une vente remboursée` })
    if (p.sansCommission.length) p.alertes.push({ ton: 'orange', texte: `${p.sansCommission.length} paiement${p.sansCommission.length > 1 ? 's' : ''} à son nom sans commission` })
    if (nE) p.alertes.push({ ton: 'orange', texte: `${nE} commission${nE > 1 ? 's' : ''} qui ne correspond${nE > 1 ? 'ent' : ''} pas au taux` })
    if (p.total < 0) p.alertes.push({ ton: 'rouge', texte: 'Total négatif : le solde sera à reporter' })
    const v = val.get(p.id)
    const nom = (id: string | null) => (id ? prof.get(id)?.full_name?.split(' ')[0] ?? null : null)
    const meme = (x: unknown) => x != null && Math.abs(Number(x) - p.total) < 0.01
    const verifiee = !!v?.valide_le && meme(v.total_valide)
    const approuvee = verifiee && !!v?.approuve_le && meme(v.total_approuve)
    const change = (!!v?.valide_le && !meme(v.total_valide)) || (!!v?.approuve_le && !meme(v.total_approuve))
    p.validation = {
      statut: paie?.statut === 'payee' || approuvee ? 'approuvee' : change ? 'a_revoir' : verifiee ? 'verifiee' : 'a_verifier',
      verifiePar: nom(v?.valide_par ?? null), verifieLe: v?.valide_le ?? null,
      approuvePar: nom(v?.approuve_par ?? null), approuveLe: v?.approuve_le ?? null,
    }
  }
  personnes.sort((a, b) => b.total - a.total)
  const somme = (f: (p: PersonnePaie) => boolean) => r2(personnes.filter(f).reduce((t, p) => t + p.total, 0))

  return {
    periode, statut: paie?.statut ?? 'preparation', confirmeLe: paie?.confirme_le ?? null,
    personnes, total: somme(() => true), totalPayroll: somme(p => p.payroll), totalAutonomes: somme(p => !p.payroll),
    cashPeriode: Math.round(cashPeriode),
    verifiees: personnes.filter(p => p.validation.statut === 'verifiee' || p.validation.statut === 'approuvee').length,
    approuvees: personnes.filter(p => p.validation.statut === 'approuvee').length,
  }
}
