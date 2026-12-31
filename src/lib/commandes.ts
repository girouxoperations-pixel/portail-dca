// Commandes en langage naturel (onglet « Faire » de la recherche) : les actions permises,
// leur description lisible et les champs à montrer comme preuve.

export type Rencontre = 'onboarding' | 'm2' | 'm3' | 'm4'
export type Etape = 'quiz_setter' | 'cert_setter' | 'theorie_closer' | 'quiz_closer' | 'cert_closer' | 'placee_setter' | 'placee_closer'
export type Statut = 'active' | 'paused' | 'completed' | 'dropped' | 'eval_failed'

export type Action =
  | { outil: 'marquer_rencontre'; cliente: string; rencontre: Rencontre; etat: 'faite' | 'manquee' | 'a_faire' }
  | { outil: 'fixer_date_rencontre'; cliente: string; rencontre: Rencontre; date: string | null }
  | { outil: 'cocher_etape'; cliente: string; etape: Etape; valeur: boolean }
  | { outil: 'changer_statut'; cliente: string; statut: Statut }
  | { outil: 'ajouter_note'; cliente: string; texte: string }
  | { outil: 'creer_tache'; cliente: string; titre: string; echeance: string }
  | { outil: 'progression_theorie'; cliente: string; pourcentage: number }
  | { outil: 'assigner_csm'; cliente: string; csm: string }

export interface ChoixCliente { id: string; nom: string; sous: string }
export interface EtapePlan {
  cle: string
  action: Action
  description: string
  cliente: ChoixCliente | null       // résolue
  choix: ChoixCliente[]              // plusieurs clientes possibles : à choisir
  erreur?: string
}
export interface Plan {
  texte: string; etapes: EtapePlan[]; impossible?: string
  reponse?: string                      // réponse à une question (rien n'est modifié)
  liens?: { nom: string; href: string }[]
}

export interface Preuve {
  cle: string
  ok: boolean
  description: string
  cliente?: ChoixCliente
  changements: { champ: string; avant: string; apres: string }[]
  erreur?: string
  le: string
}

export const NOM_RENCONTRE: Record<Rencontre, string> = { onboarding: 'l’onboarding', m2: 'la M2', m3: 'la M3', m4: 'la M4' }
export const NOM_ETAPE: Record<Etape, string> = {
  quiz_setter: 'le quiz setter', cert_setter: 'la certification setter', theorie_closer: 'la théorie closer', quiz_closer: 'le quiz closer',
  cert_closer: 'la certification closer', placee_setter: 'le placement setter (Opportunités setter)', placee_closer: 'le placement closer (Opportunités closer)',
}
export const NOM_STATUT: Record<Statut, string> = { active: 'active', paused: 'en pause', completed: 'terminée', dropped: 'abandon', eval_failed: 'évaluation échouée' }
export const CHAMP_ETAPE: Record<Etape, string> = {
  quiz_setter: 'quiz_setter_done', cert_setter: 'cert_setter_done', theorie_closer: 'theory_closer_done', quiz_closer: 'quiz_closer_done',
  cert_closer: 'cert_closer_done', placee_setter: 'opportunity_setter', placee_closer: 'opportunity_closer',
}

const dateFr = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))

export function decrire(a: Action, nom: string): string {
  switch (a.outil) {
    case 'marquer_rencontre': return `Marquer ${NOM_RENCONTRE[a.rencontre]} de ${nom} comme ${a.etat === 'faite' ? 'faite' : a.etat === 'manquee' ? 'manquée' : 'à faire'}`
    case 'fixer_date_rencontre': return a.date ? `Mettre ${NOM_RENCONTRE[a.rencontre]} de ${nom} au ${dateFr(a.date)}` : `Retirer la date de ${NOM_RENCONTRE[a.rencontre]} de ${nom}`
    case 'cocher_etape': return `${a.valeur ? 'Cocher' : 'Décocher'} ${NOM_ETAPE[a.etape]} de ${nom}`
    case 'changer_statut': return `Mettre ${nom} au statut « ${NOM_STATUT[a.statut]} »`
    case 'ajouter_note': return `Ajouter une note à ${nom} : « ${a.texte} »`
    case 'creer_tache': return `Créer la tâche « ${a.titre} » pour ${nom}, pour le ${dateFr(a.echeance)}`
    case 'progression_theorie': return `Mettre la théorie de ${nom} à ${a.pourcentage} %`
    case 'assigner_csm': return `Assigner ${nom} à ${a.csm}`
  }
}

/** Noms lisibles des champs d'une fiche CSM, pour la preuve. */
export const CHAMPS_FICHE: Record<string, string> = {
  onboarding_done: 'Onboarding faite', onboarding_date: 'Date de l’onboarding', m1_missed: 'Onboarding manquée',
  m2_done: 'M2 faite', m2_missed: 'M2 manquée', m2_date: 'Date de la M2', m3_done: 'M3 faite', m3_missed: 'M3 manquée', m3_date: 'Date de la M3',
  m4_done: 'M4 faite', m4_missed: 'M4 manquée', m4_date: 'Date de la M4',
  quiz_setter_done: 'Quiz setter', cert_setter_done: 'Certification setter', cert_setter_date: 'Date de la certification setter',
  theory_closer_done: 'Théorie closer', quiz_closer_done: 'Quiz closer', cert_closer_done: 'Certification closer', cert_closer_date: 'Date de la certification closer',
  opportunity_setter: 'Opportunités setter', opportunity_closer: 'Opportunités closer', status: 'Statut', notes: 'Notes', theory_pct: 'Théorie', csm_id: 'CSM',
}

/** Outils donnés à Claude : seulement des actions sur le suivi des clientes, jamais d'argent. */
export const OUTILS = [
  {
    name: 'marquer_rencontre', description: 'Marque une rencontre d’une cliente comme faite, manquée ou à faire.',
    input_schema: { type: 'object', properties: {
      cliente: { type: 'string', description: 'Nom de la cliente tel qu’écrit dans la commande' },
      rencontre: { type: 'string', enum: ['onboarding', 'm2', 'm3', 'm4'] },
      etat: { type: 'string', enum: ['faite', 'manquee', 'a_faire'] },
    }, required: ['cliente', 'rencontre', 'etat'] },
  },
  {
    name: 'fixer_date_rencontre', description: 'Met (ou retire) la date d’une rencontre. Date au format AAAA-MM-JJ, ou texte vide pour retirer la date.',
    input_schema: { type: 'object', properties: {
      cliente: { type: 'string' }, rencontre: { type: 'string', enum: ['onboarding', 'm2', 'm3', 'm4'] }, date: { type: 'string' },
    }, required: ['cliente', 'rencontre', 'date'] },
  },
  {
    name: 'cocher_etape', description: 'Coche ou décoche une étape du parcours : quiz setter, certification setter, théorie closer, quiz closer, certification closer, placement (accès Opportunités) setter ou closer.',
    input_schema: { type: 'object', properties: {
      cliente: { type: 'string' },
      etape: { type: 'string', enum: ['quiz_setter', 'cert_setter', 'theorie_closer', 'quiz_closer', 'cert_closer', 'placee_setter', 'placee_closer'] },
      valeur: { type: 'boolean' },
    }, required: ['cliente', 'etape', 'valeur'] },
  },
  {
    name: 'changer_statut', description: 'Change le statut de la cliente. active, paused (en pause), completed (terminée), dropped (abandon), eval_failed (évaluation échouée). Jamais « remboursée ».',
    input_schema: { type: 'object', properties: {
      cliente: { type: 'string' }, statut: { type: 'string', enum: ['active', 'paused', 'completed', 'dropped', 'eval_failed'] },
    }, required: ['cliente', 'statut'] },
  },
  {
    name: 'ajouter_note', description: 'Ajoute une note datée à la fiche de la cliente.',
    input_schema: { type: 'object', properties: { cliente: { type: 'string' }, texte: { type: 'string' } }, required: ['cliente', 'texte'] },
  },
  {
    name: 'creer_tache', description: 'Crée une tâche de suivi pour la cliente, avec une échéance AAAA-MM-JJ (aujourd’hui si rien n’est dit).',
    input_schema: { type: 'object', properties: { cliente: { type: 'string' }, titre: { type: 'string' }, echeance: { type: 'string' } }, required: ['cliente', 'titre', 'echeance'] },
  },
  {
    name: 'progression_theorie', description: 'Met le pourcentage de formation théorique complétée (0 à 100).',
    input_schema: { type: 'object', properties: { cliente: { type: 'string' }, pourcentage: { type: 'integer' } }, required: ['cliente', 'pourcentage'] },
  },
  {
    name: 'assigner_csm', description: 'Assigne la cliente à une CSM (nom de la CSM).',
    input_schema: { type: 'object', properties: { cliente: { type: 'string' }, csm: { type: 'string' } }, required: ['cliente', 'csm'] },
  },
  {
    name: 'infos_cliente', description: 'LECTURE SEULE. Tout ce qu’on sait d’une cliente : ventes et montants payés (date, montant, méthode), versements récurrents (reçus ou en attente), virements Interac reçus, financement Alveo, remboursement, parcours CSM (rencontres, certifications, placement), examens, RDV. À utiliser pour toute question sur une cliente.',
    input_schema: { type: 'object', properties: { cliente: { type: 'string' } }, required: ['cliente'] },
  },
  {
    name: 'chiffres_periode', description: 'LECTURE SEULE. Chiffres d’argent d’une période (dates AAAA-MM-JJ incluses) : cash collecté, nouvelles ventes, versements récurrents, dépôts Alveo, remboursements.',
    input_schema: { type: 'object', properties: { debut: { type: 'string' }, fin: { type: 'string' } }, required: ['debut', 'fin'] },
  },
  {
    name: 'recurrents_en_retard', description: 'LECTURE SEULE. Les versements récurrents : en retard (date prévue passée, pas reçus), prévus aujourd’hui, ou prévus d’ici 7 jours. Pour chacun : cliente, montant, date prévue, reçu ou non, jours de retard, relances envoyées, closer.',
    input_schema: { type: 'object', properties: { quand: { type: 'string', enum: ['en_retard', 'aujourdhui', 'semaine'] } }, required: ['quand'] },
  },
  {
    name: 'requete_sql', description: 'LECTURE SEULE. Exécute une requête SELECT (PostgreSQL) sur les tables du portail décrites dans les instructions, pour toute question qui demande des données : prévisions, listes, totaux, comparaisons, n’importe quelle table. 300 lignes au plus : agrège (sum, count, group by) plutôt que de tout lister.',
    input_schema: { type: 'object', properties: {
      sql: { type: 'string', description: 'Une seule requête SELECT ou WITH, sans point-virgule.' },
      but: { type: 'string', description: 'Ce que la requête cherche, en quelques mots.' },
    }, required: ['sql', 'but'] },
  },
  {
    name: 'pas_possible', description: 'À utiliser quand la demande ne correspond à aucun outil (ex. faire un remboursement, modifier la paie ou un paiement, envoyer un courriel) ou n’est pas claire. Les questions sur les paiements d’une cliente passent par infos_cliente.',
    input_schema: { type: 'object', properties: { raison: { type: 'string', description: 'Explication courte en français, tutoiement' } }, required: ['raison'] },
  },
] as const

/** Vérifie qu'une action reçue (de Claude ou du navigateur) est bien formée. */
export function actionValide(a: unknown): a is Action {
  const x = a as Record<string, unknown>
  if (!x || typeof x.cliente !== 'string' || !x.cliente.trim()) return false
  const date = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
  switch (x.outil) {
    case 'marquer_rencontre': return ['onboarding', 'm2', 'm3', 'm4'].includes(String(x.rencontre)) && ['faite', 'manquee', 'a_faire'].includes(String(x.etat))
    case 'fixer_date_rencontre': return ['onboarding', 'm2', 'm3', 'm4'].includes(String(x.rencontre)) && (x.date === null || x.date === '' || date(x.date))
    case 'cocher_etape': return String(x.etape) in CHAMP_ETAPE && typeof x.valeur === 'boolean'
    case 'changer_statut': return String(x.statut) in NOM_STATUT
    case 'ajouter_note': return typeof x.texte === 'string' && !!x.texte.trim() && x.texte.length <= 2000
    case 'creer_tache': return typeof x.titre === 'string' && !!x.titre.trim() && date(x.echeance)
    case 'progression_theorie': return Number.isInteger(x.pourcentage) && Number(x.pourcentage) >= 0 && Number(x.pourcentage) <= 100
    case 'assigner_csm': return typeof x.csm === 'string' && !!x.csm.trim()
    default: return false
  }
}
