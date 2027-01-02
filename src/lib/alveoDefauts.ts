// Paiements Alveo sautés : règles partagées (page, menu, alertes).
// Les mêmes règles sont recopiées dans l'edge function alveo-rappel (rappel Slack du matin).

export type Evenement = {
  id: string
  dossier_id: string
  type: string
  montant: number | null
  detail: string | null
  source: string
  par: string | null
  cree_le: string
}

export type Dossier = {
  id: string
  client_name: string
  alveo_deal_id: string | null
  courriel: string | null
  etape: 'avisee' | 'relancee' | 'discussion' | 'entente' | 'regle' | 'suspendu' | 'collection' | 'ferme'
  montant_du: number
  nb_defauts: number
  solde_alveo: number | null
  entente_le: string | null
  ouvert_le: string
  derniere_action: string
  ferme_le: string | null
  repondu_le?: string | null
  note: string | null
  evenements: Evenement[]
}

export const JOUR = 86_400_000
export const RELANCE_J = 3      // relancer 3 jours après l'avis sans réponse
export const SUSPENSION_J = 7   // suggérer la suspension après 7 jours sans règlement
export const COLLECTION_J = 30  // suggérer la collection après 30 jours

export const ETAPE_LABEL: Record<Dossier['etape'], string> = {
  avisee: 'Élève avisée', relancee: 'Relancée', discussion: 'En discussion', entente: 'Entente confirmée', regle: 'Réglé',
  suspendu: 'Accès suspendu', collection: 'En collection', ferme: 'Fermé',
}
export const ouvert = (d: Dossier) => d.etape !== 'regle' && d.etape !== 'ferme'
export const jours = (depuis: string, maintenant: number) => Math.floor((maintenant - new Date(depuis).getTime()) / JOUR)
export type Prochaine = { action: string; type: string; echeance: number; label: string }

/** La prochaine chose à faire sur un dossier, et quand. */
export type Etat = Pick<Dossier, 'etape' | 'ouvert_le' | 'derniere_action' | 'entente_le'>

export function prochaineAction(d: Etat, maintenant: number): Prochaine | null {
  const ouvertLe = new Date(d.ouvert_le).getTime()
  const dernier = new Date(d.derniere_action).getTime()
  switch (d.etape) {
    case 'avisee':
      return { type: 'relance', label: 'Relancer', action: "Relancer l'élève (pas de réponse à l'avis)", echeance: dernier + RELANCE_J * JOUR }
    case 'relancee':
      return maintenant >= ouvertLe + SUSPENSION_J * JOUR
        ? { type: 'suspendu', label: 'Suspendre', action: "Suspendre l'accès : aucun règlement après 7 jours", echeance: ouvertLe + SUSPENSION_J * JOUR }
        : { type: 'entente', label: 'Entente', action: 'Obtenir une date de régularisation', echeance: ouvertLe + SUSPENSION_J * JOUR }
    case 'discussion':
      return { type: 'entente', label: 'Entente', action: "Elle a répondu : obtenir une date de régularisation", echeance: dernier + RELANCE_J * JOUR }
    case 'entente': {
      const due = d.entente_le ? new Date(d.entente_le + 'T23:59:00').getTime() : dernier + RELANCE_J * JOUR
      return { type: 'regle', label: 'Réglé', action: 'Confirmer avec Alveo que le paiement est passé', echeance: due }
    }
    case 'suspendu':
      return maintenant >= ouvertLe + COLLECTION_J * JOUR
        ? { type: 'collection', label: 'Collection', action: 'Envoyer en collection : 30 jours sans règlement', echeance: ouvertLe + COLLECTION_J * JOUR }
        : { type: 'regle', label: 'Réglé', action: 'Attendre la régularisation (accès suspendu)', echeance: ouvertLe + COLLECTION_J * JOUR }
    case 'collection':
      return { type: 'ferme', label: 'Fermer', action: 'Fermer le dossier quand la collection est terminée', echeance: Infinity }
    default:
      return null
  }
}


/** Dossiers dont la prochaine action est due aujourd'hui ou en retard. */
export function aTraiter<T extends Etat>(dossiers: T[], maintenant = Date.now()) {
  return dossiers
    .map(d => ({ d, p: prochaineAction(d, maintenant) }))
    .filter(x => x.p && Number.isFinite(x.p.echeance) && x.p.echeance <= maintenant)
}
