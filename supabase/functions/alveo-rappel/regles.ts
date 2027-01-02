// COPIE de src/lib/alveoDefauts.ts — recopier ce fichier quand les règles changent.
// Paiements Alveo sautés : règles partagées (page, menu, alertes).
// Les mêmes règles sont recopiées dans l'edge function alveo-rappel (rappel Slack du matin).
// Séquence (edge function alveo-sequence) : courriel 1 → +24 h courriel 2 → +48 h courriel 3 et demande de fiche à Alveo
// → +72 h courriel 4 (dès que capital confirmé, % et accès retirés) → +10 jours mise en demeure en brouillon.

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

export type Service = { service: string; valeur: number; consomme: number; detail: string }
export type Calcul = {
  grille: number; prix_total_ttc: number; jours: number | null; services: Service[]
  consomme_ht: number; tps: number; tvq: number; consomme_ttc: number
  capital: number | null; solde: number | null; manque: string[]
}

export type Dossier = {
  id: string
  client_name: string
  alveo_deal_id: string | null
  courriel: string | null
  etape: 'avisee' | 'relancee' | 'discussion' | 'entente' | 'recouvrement' | 'mise_en_demeure' | 'regle' | 'suspendu' | 'collection' | 'ferme'
  montant_du: number
  nb_defauts: number
  solde_alveo: number | null
  entente_le: string | null
  ouvert_le: string
  derniere_action: string
  ferme_le: string | null
  repondu_le?: string | null
  note: string | null
  c1_le?: string | null
  c2_le?: string | null
  c3_le?: string | null
  fiche_demandee_le?: string | null
  c4_le?: string | null
  c5_pret_le?: string | null
  md_envoyee_le?: string | null
  resiliation_le?: string | null
  c6_pret_le?: string | null
  c6_envoye_le?: string | null
  fiche_total?: number | null
  capital_alveo?: number | null
  capital_source?: string | null
  capital_confirme_le?: string | null
  pct_formation?: number | null
  pct_source?: string | null
  acces_retire_le?: string | null
  calcul?: Calcul | null
  test?: boolean
  brouillon?: { n: string; a: string | null; sujet: string; html: string; prepare_le: string } | null
  evenements: Evenement[]
}

export const H = 3_600_000
export const JOUR = 24 * H
export const RELANCE_J = 3      // relancer une élève qui a répondu sans donner de date, 3 jours plus tard
export const COLLECTION_J = 10  // mise en demeure envoyée sans paiement : collection 10 jours plus tard

export const ETAPE_LABEL: Record<Dossier['etape'], string> = {
  avisee: 'Élève avisée', relancee: 'Relancée', discussion: 'En discussion', entente: 'Entente confirmée',
  recouvrement: 'En recouvrement', mise_en_demeure: 'Mise en demeure', regle: 'Réglé',
  suspendu: 'Accès suspendu', collection: 'En collection', ferme: 'Fermé',
}
export const ouvert = (d: Pick<Dossier, 'etape'>) => d.etape !== 'regle' && d.etape !== 'ferme'
export const jours = (depuis: string, maintenant: number) => Math.floor((maintenant - new Date(depuis).getTime()) / JOUR)

/** type 'auto' = rien à faire, la séquence s'en occupe. */
export type Prochaine = { action: string; type: string; echeance: number; label: string }

export type Etat = Pick<Dossier, 'etape' | 'ouvert_le' | 'derniere_action' | 'entente_le'> & Partial<Dossier>

const t = (s?: string | null) => (s ? new Date(s).getTime() : null)
const dateCourte = (ms: number) => new Date(ms).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short', timeZone: 'America/Toronto' })

/** Prochain courriel automatique de la séquence, s'il y en a un. */
export function prochainAuto(d: Etat): { n: string; le: number } | null {
  if (!['avisee', 'relancee'].includes(d.etape) || !d.courriel || !d.c1_le) return null
  if (!d.c2_le) return { n: '2', le: t(d.c1_le)! + 24 * H }
  if (!d.c3_le) return { n: '3', le: t(d.c2_le)! + 48 * H }
  if (!d.c4_le) return { n: '4', le: t(d.c3_le)! + 72 * H }
  return null
}

/** Ce qui manque pour que l'avis de recouvrement (courriel 4) parte, avec la date où c'est dû. */
export function tachesRecouvrement(d: Etat): Prochaine[] {
  if (!d.c3_le || d.c4_le || !['avisee', 'relancee'].includes(d.etape)) return []
  const c3 = t(d.c3_le)!, l: Prochaine[] = []
  if (!d.capital_confirme_le)
    l.push(d.capital_alveo != null
      ? { type: 'capital', label: 'Confirmer le capital', action: 'Confirmer le capital lu sur la fiche Alveo', echeance: c3 }
      : { type: 'capital', label: 'Entrer le capital', action: "Entrer le capital versé par Alveo (fiche pas encore lue)", echeance: c3 + 72 * H })
  if (d.pct_formation == null)
    l.push({ type: 'pourcentage', label: 'Entrer le %', action: 'Entrer le % complété dans Circle (pas lu automatiquement)', echeance: c3 + 12 * H })
  if (!d.acces_retire_le)
    l.push({ type: 'acces_retire', label: 'Accès retirés', action: "Retirer l'accès de l'élève dans Circle, puis le confirmer ici", echeance: c3 + 48 * H })
  return l.sort((a, b) => a.echeance - b.echeance)
}

/** La prochaine chose à faire sur un dossier, et quand. */
export function prochaineAction(d: Etat, maintenant: number): Prochaine | null {
  const dernier = new Date(d.derniere_action).getTime()
  if (!ouvert(d)) return null

  if (d.resiliation_le && d.c6_pret_le && !d.c6_envoye_le)
    return { type: 'c6_envoye', label: 'Envoyé', action: 'Relire et envoyer le courriel des deux options (prêt dans le dossier)', echeance: t(d.c6_pret_le)! }

  switch (d.etape) {
    case 'discussion':
      return { type: 'entente', label: 'Entente', action: 'Elle a répondu : obtenir une date de régularisation', echeance: dernier + RELANCE_J * JOUR }
    case 'entente': {
      const due = d.entente_le ? new Date(d.entente_le + 'T23:59:00').getTime() : dernier + RELANCE_J * JOUR
      return { type: 'regle', label: 'Réglé', action: 'Confirmer avec Alveo que le paiement est passé', echeance: due }
    }
    case 'recouvrement':
      return { type: 'auto', label: '', action: `Automatique : mise en demeure préparée le ${dateCourte(t(d.c4_le)! + 10 * JOUR)} sans réponse`, echeance: Infinity }
    case 'mise_en_demeure':
      return d.md_envoyee_le
        ? { type: 'collection', label: 'Collection', action: 'Mise en demeure sans réponse : envoyer en collection', echeance: t(d.md_envoyee_le)! + COLLECTION_J * JOUR }
        : { type: 'md_envoyee', label: 'Envoyée', action: "Ajouter l'adresse, relire et envoyer la mise en demeure (prête dans le dossier)", echeance: t(d.c5_pret_le) ?? dernier }
    case 'suspendu':
      return { type: 'regle', label: 'Réglé', action: 'Attendre la régularisation (accès suspendu)', echeance: Infinity }
    case 'collection':
      return { type: 'ferme', label: 'Fermer', action: 'Fermer le dossier quand la collection est terminée', echeance: Infinity }
  }

  // avisee / relancee : la séquence tourne toute seule
  if (!d.courriel || !d.c1_le)
    return { type: 'note', label: 'Note', action: "Courriel de l'élève introuvable dans GHL : les courriels automatiques ne partent pas. Écris-lui directement.", echeance: t(d.ouvert_le)! }
  const taches = tachesRecouvrement(d)
  const due = taches.find(x => x.echeance <= maintenant)
  if (due) return due
  const auto = prochainAuto(d)
  if (auto && (!taches.length || auto.le <= taches[0].echeance))
    return { type: 'auto', label: '', action: `Automatique : courriel ${auto.n} le ${dateCourte(auto.le)}${auto.n === '4' && taches.length ? ' (si tout est prêt)' : ''}`, echeance: Infinity }
  return taches[0] ?? null
}

/** Dossiers dont la prochaine action est due aujourd'hui ou en retard. */
export function aTraiter<T extends Etat>(dossiers: T[], maintenant = Date.now()) {
  return dossiers
    .map(d => ({ d, p: prochaineAction(d, maintenant) }))
    .filter(x => x.p && x.p.type !== 'auto' && Number.isFinite(x.p.echeance) && x.p.echeance <= maintenant)
}
