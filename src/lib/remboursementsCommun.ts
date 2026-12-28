// Catégories de raisons de remboursement, partagées par les fenêtres de remboursement et la page Remboursements.
export const CATEGORIES_REMBOURSEMENT = [
  { cle: 'changement_avis', nom: 'Changement d’avis' },
  { cle: 'finances',        nom: 'Finances, capacité de payer' },
  { cle: 'temps',           nom: 'Manque de temps' },
  { cle: 'attentes',        nom: 'Ne correspond pas à ses attentes' },
  { cle: 'service',         nom: 'Insatisfaite du service' },
  { cle: 'personnel',       nom: 'Raison personnelle ou santé' },
  { cle: 'litige',          nom: 'Mise en demeure ou litige' },
  { cle: 'autre',           nom: 'Autre' },
] as const
export type CategorieRemboursement = typeof CATEGORIES_REMBOURSEMENT[number]['cle']
export const nomCategorie = (c: string | null) => CATEGORIES_REMBOURSEMENT.find(x => x.cle === c)?.nom ?? 'Non classé'
