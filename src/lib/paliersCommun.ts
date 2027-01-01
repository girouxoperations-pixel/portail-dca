// Types et constantes des paliers, utilisables côté navigateur.
import type { RoleVente } from '@/lib/objectifs'

/** Paliers du Club : 100 k, 500 k, 1 M, puis aux 500 k jusqu'à 5 M. */
export const CLUB: number[] = [100_000, 500_000, ...Array.from({ length: 9 }, (_, i) => 1_000_000 + i * 500_000)]

/** Le Club et l'historique des niveaux commencent ici : les données de 2026 sont incomplètes (rien avant mai). */
export const CLUB_DEPUIS = '2027-01-01'

export interface NiveauConfig {
  role: RoleVente; niveau: number; nom: string
  anciennete_mois: number; cash_cumule: number; cash_moyen_3m: number; mois_atteints: number; nomination: boolean
}

export interface Critere { label: string; actuel: number; requis: number; format: 'argent' | 'mois' | 'nombre'; ok: boolean; note?: string }

export interface PalierClub { palier: number; atteintLe: string | null; remis: { remis_le: string; cadeau: string | null } | null }

export interface ProgresMembre {
  membre: { id: string; nom: string; role: RoleVente }
  debut: string | null             // première activité
  anciennete: number               // mois complets depuis l'arrivée
  cumul: number
  moyenne3m: number
  moisCompte: number               // nombre de mois dans la moyenne (≤ 3)
  atteints: { atteints: number; evalues: number }
  niveau: { niveau: number; nom: string }
  prochain: { niveau: number; nom: string; criteres: Critere[]; nomination: boolean; eligible: boolean } | null
  nommeLeader: boolean
  club: PalierClub[]
  prochainPalier: { palier: number; reste: number; progres: number; base: number } | null
  annee: number                    // l'année du niveau (il se regagne chaque année)
  cashAnnee: number
  niveauAnPasse: { niveau: number; nom: string } | null
  aRemettre: number[]              // paliers atteints dont le trophée n'est pas encore remis
}

export const nomPalier = (p: number) => (p >= 1_000_000 ? `${(p / 1_000_000).toLocaleString('fr-CA')} M` : `${p / 1000} k`)
