// Les chiffres de la barre toujours visible : aujourd'hui, la semaine, le mois et le voyage d'une vendeuse.
import type { createAdminClient } from '@/lib/supabase/admin'
import { fenetre, cibleDe, rowsMembre, chargerDonnees, reelDe, type ObjectifRow, type Periode, type RoleVente } from '@/lib/objectifs'
import { chargerVoyage } from '@/lib/voyage'

export interface MesureBarre { cle: 'jour' | 'semaine' | 'mois' | 'voyage'; label: string; reel: number; cible: number | null; unite: '$' | string }

export async function chargerMesObjectifs(db: ReturnType<typeof createAdminClient>, membre: { id: string; nom: string; role: RoleVente }, aujourdhui: string): Promise<MesureBarre[]> {
  const f = (['jour', 'semaine', 'mois'] as Periode[]).map(p => fenetre(p, aujourdhui, aujourdhui))
  const debut = f.reduce((m, x) => (x.debut < m ? x.debut : m), f[0].debut)
  const fin = f.reduce((m, x) => (x.fin > m ? x.fin : m), f[0].fin)
  const [donnees, { data: obj, error }, voyage] = await Promise.all([
    chargerDonnees(db, debut, fin, [membre.id]),
    db.from('objectifs_vente').select('user_id, periode, debut, cash, ventes, rdv, paie, confirmations, updated_by').eq('user_id', membre.id).lte('debut', fin),
    chargerVoyage(db, [membre], aujourdhui, membre.id),
  ])
  if (error) throw new Error(error.message)
  const rows = rowsMembre((obj ?? []) as ObjectifRow[], membre.id)
  const [jour, semaine, mois] = f.map(x => ({ reel: reelDe(donnees, x, membre, aujourdhui), cible: cibleDe(x, rows).cible }))

  // Objectif du jour : deals (closer) ; confirmations le lundi et mardi, RDV les autres jours (setter)
  const dow = new Date(aujourdhui + 'T00:00:00Z').getUTCDay()
  const webi = membre.role === 'setter' && (dow === 1 || dow === 2) && jour.cible.confirmations > 0
  const cle = membre.role === 'closer' ? 'ventes' : webi ? 'confirmations' : 'rdv'
  const unite = membre.role === 'closer' ? 'deals' : webi ? 'confirmations' : 'RDV'
  const v = voyage.membres[0]
  return [
    { cle: 'jour', label: "Aujourd'hui", reel: jour.reel[cle], cible: jour.cible[cle] || null, unite },
    { cle: 'semaine', label: 'Semaine', reel: semaine.reel.cash, cible: semaine.cible.cash || null, unite: '$' },
    { cle: 'mois', label: 'Mois', reel: mois.reel.cash, cible: mois.cible.cash || null, unite: '$' },
    { cle: 'voyage', label: 'Voyage', reel: v.cash, cible: v.objectif, unite: '$' },
  ]
}
