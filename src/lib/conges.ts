// Congés d'équipe : ces jours ne comptent ni comme de l'inactivité ni comme du retard dans les alertes.
import type { RoleVente } from '@/lib/objectifs'

const CONGES: { role: RoleVente; debut: string; fin: string }[] = [
  { role: 'closer', debut: '2026-12-20', fin: '2027-01-03' },   // Fêtes : retour le 4 janvier 2027
]

export const enConge = (role: RoleVente, jour: string) => CONGES.some(c => c.role === role && jour >= c.debut && jour <= c.fin)

/** Jours de calendrier de la période [de, a] tombés en congé. */
export function joursConge(role: RoleVente, de: string, a: string): number {
  let n = 0
  for (const x = new Date(de + 'T00:00:00Z'); x.toISOString().slice(0, 10) <= a; x.setUTCDate(x.getUTCDate() + 1)) if (enConge(role, x.toISOString().slice(0, 10))) n++
  return n
}
