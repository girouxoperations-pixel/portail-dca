// Textos prêts pour relancer une cliente à risque, selon sa raison principale.
// La CSM relit et ajuste le texte, puis l'envoie elle-même dans GHL (jamais envoyé automatiquement).

const LOCATION_GHL = '12gIO1TjZqYY0QiI1wEH'
export const lienConversationGhl = (contactId: string | null) =>
  contactId ? `https://app.gohighlevel.com/v2/location/${LOCATION_GHL}/contacts/detail/${contactId}` : null

export function textoPret(raison: string | undefined, prenomCliente: string, prenomCsm: string): string {
  const bonjour = `Salut ${prenomCliente} ! C'est ${prenomCsm} de She Closes`
  const r = raison ?? ''
  if (r.startsWith('Introuvable dans Circle') || r.startsWith("N'a pas encore activé"))
    return `${bonjour} 😊 Je vois que ton accès à la plateforme n'est pas encore activé. Veux-tu que je t'aide à le faire ? Ça prend 2 minutes et tout ton parcours t'attend là-bas.`
  if (r.startsWith('Pas connectée à Circle'))
    return `${bonjour} 😊 On ne t'a pas vue sur la plateforme depuis quelques jours, est-ce que tout va bien ? Dis-moi ce qui te bloque, je suis là pour t'aider à avancer 💪`
  if (r.startsWith('Versement en retard')) {
    const montant = r.match(/:\s*([\d\s,.]+\s*\$)/)?.[1]?.trim()
    return `${bonjour}. Petit rappel : ton versement${montant ? ` de ${montant}` : ''} n'est pas encore passé. Est-ce que tout est correct de ton côté ? Si tu as besoin, on peut trouver une solution ensemble.`
  }
  if (r.startsWith('Onboarding'))
    return `${bonjour} 😊 Ta rencontre d'onboarding n'est pas encore faite, et c'est elle qui lance tout ton parcours. Je te réserve une place cette semaine ? Dis-moi tes disponibilités.`
  if (r.startsWith('A manqué une rencontre')) {
    const quoi = r.match(/\(([^)]+)\)/)?.[1]
    return `${bonjour} 😊 On s'est manquées pour ta rencontre${quoi ? ` ${quoi}` : ''}, pas de stress ! On la replace quand ça te convient ? Envoie-moi tes disponibilités.`
  }
  if (r.startsWith('Pas encore certifiée'))
    return `${bonjour} 😊 Tu avances bien dans ton parcours et ta certification setter est la prochaine grosse étape. On se fixe un objectif pour la passer cette semaine ? Je peux t'aider à te préparer.`
  if (r.startsWith("N'a rien publié"))
    return `${bonjour} 😊 Viens te présenter dans la communauté sur la plateforme ! Les filles qui participent avancent beaucoup plus vite, et c'est là que tu vas trouver des partenaires de pratique.`
  return `${bonjour} 😊 Je voulais prendre de tes nouvelles : comment ça se passe dans ton parcours ? Dis-moi si je peux t'aider avec quelque chose.`
}
