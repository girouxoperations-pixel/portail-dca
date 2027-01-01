// Voyage d'équipe : types et calculs, utilisables côté navigateur.
import type { RoleVente } from '@/lib/objectifs'

export interface VoyageConfig {
  nom: string; quand: string; recompense: string
  debut: string; fin: string            // période où le cash compte (AAAA-MM-JJ)
  objectif_closer: number; objectif_setter: number
  objectif_equipe: number | null        // null = pas de condition d'équipe
}

export const VOYAGE_DEFAUT: VoyageConfig = {
  nom: "Voyage d'équipe", quand: 'Novembre 2027', recompense: 'Billet et villa payés',
  debut: '2027-01-01', fin: '2027-10-31',
  objectif_closer: 750_000, objectif_setter: 900_000, objectif_equipe: null,
}

/** Objectif personnel : un montant, ou null quand il reste à confirmer. Absent = objectif du rôle. */
export interface ObjectifPerso { user_id: string; objectif: number | null }

export type StatutVoyage = 'qualifiee' | 'depart' | 'avance' | 'rythme' | 'retard' | 'a_confirmer' | 'non_atteint'

export interface ProgresVoyage {
  id: string; nom: string; role: RoleVente
  cash: number
  objectif: number | null
  part: number                 // 0 à 1
  reste: number
  parMois: number              // à collecter par mois d'ici la fin
  ecart: number                // avance (+) ou retard (-) sur le rythme
  statut: StatutVoyage
}

export interface EtatVoyage {
  config: VoyageConfig
  persos: ObjectifPerso[]
  ecoule: number               // part de la période écoulée, 0 à 1
  joursRestants: number
  membres: ProgresVoyage[]
  cashEquipe: number
  pret: boolean                // false tant que les tables du voyage n'existent pas
}

const JOUR = 86_400_000
const t = (s: string) => Date.parse(s + 'T00:00:00Z')

export function calculerVoyage(
  config: VoyageConfig, persos: ObjectifPerso[],
  membres: { id: string; nom: string; role: RoleVente; cash: number }[], aujourdhui: string,
): Pick<EtatVoyage, 'ecoule' | 'joursRestants' | 'membres'> {
  const total = (t(config.fin) - t(config.debut)) / JOUR + 1
  const passes = Math.min(total, Math.max(0, (t(aujourdhui) - t(config.debut)) / JOUR + 1))
  const ecoule = passes / total
  const joursRestants = Math.max(0, total - passes)
  const fini = t(aujourdhui) > t(config.fin)

  return {
    ecoule, joursRestants,
    membres: membres.map((m): ProgresVoyage => {
      const perso = persos.find(p => p.user_id === m.id)
      const objectif = perso ? perso.objectif : m.role === 'closer' ? config.objectif_closer : config.objectif_setter
      const base = { id: m.id, nom: m.nom, role: m.role, cash: Math.round(m.cash) }
      if (!objectif) return { ...base, objectif: null, part: 0, reste: 0, parMois: 0, ecart: 0, statut: 'a_confirmer' }
      const reste = Math.max(0, objectif - m.cash)
      const attendu = objectif * ecoule
      const statut: StatutVoyage =
        reste === 0 ? 'qualifiee'
        : fini ? 'non_atteint'
        : passes <= 14 ? 'depart'                       // trop tôt pour juger du rythme
        : m.cash >= attendu * 1.05 ? 'avance'
        : m.cash >= attendu * 0.95 ? 'rythme' : 'retard'
      return {
        ...base, objectif, reste: Math.round(reste), part: Math.min(1, Math.max(0, m.cash / objectif)),
        parMois: Math.round(reste / Math.max(1, joursRestants / 30.44)), ecart: Math.round(m.cash - attendu), statut,
      }
    }).sort((a, b) => b.part - a.part || b.cash - a.cash || a.nom.localeCompare(b.nom)),
  }
}
