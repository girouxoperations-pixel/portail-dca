// Types et constantes des paliers, utilisables côté navigateur.
import type { RoleVente } from '@/lib/objectifs'

/** Paliers du Club : 100 k, 500 k, 1 M, puis aux 500 k jusqu'à 5 M. */
export const CLUB: number[] = [100_000, 500_000, ...Array.from({ length: 9 }, (_, i) => 1_000_000 + i * 500_000)]

/** Le Club commence ici : les données de 2026 sont incomplètes (rien avant mai). */
export const CLUB_DEPUIS = '2027-01-01'

export interface PalierClub { palier: number; atteintLe: string | null; remis: { remis_le: string; cadeau: string | null } | null }

export interface ProgresMembre {
  membre: { id: string; nom: string; role: RoleVente }
  debut: string | null             // première activité
  anciennete: number               // mois complets depuis l'arrivée
  cumul: number
  club: PalierClub[]
  prochainPalier: { palier: number; reste: number; progres: number; base: number } | null
  aRemettre: number[]              // paliers atteints dont le trophée n'est pas encore remis
}

export const nomPalier = (p: number) => (p >= 1_000_000 ? `${(p / 1_000_000).toLocaleString('fr-CA')} M` : `${p / 1000} k`)
