// Plans de rémunération : une ligne par changement (date d'effet). Utilisable côté navigateur.

export interface PlanRem {
  id: string
  user_id: string
  debut: string
  salaire: number          // par paie (2 semaines)
  payroll: boolean
  taux_closer: number
  taux_setter: number
  override_pct: number
  note: string | null
}

/** Plan en vigueur pour une personne à une date (la dernière ligne dont le début est avant ou égal). */
export function planEnVigueur(plans: PlanRem[], userId: string, date: string): PlanRem | null {
  let choisi: PlanRem | null = null
  for (const p of plans) if (p.user_id === userId && p.debut <= date && (!choisi || p.debut > choisi.debut)) choisi = p
  return choisi
}

export const normaliserPlan = (r: Record<string, unknown>): PlanRem => ({
  id: String(r.id), user_id: String(r.user_id), debut: String(r.debut),
  salaire: Number(r.salaire ?? 0), payroll: !!r.payroll,
  taux_closer: Number(r.taux_closer ?? 0.1), taux_setter: Number(r.taux_setter ?? 0.05),
  override_pct: Number(r.override_pct ?? 0), note: (r.note as string | null) ?? null,
})
