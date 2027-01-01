// « Ton objectif du mois » : chacune choisit le sien. Pas encore choisi : la carte passe en haut de Mon suivi ; sinon sous le voyage.
import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import { MOIS, fenetre, cibleDe, decaler, moisChoisi, chargerDonnees, reelDe, type ObjectifRow, type RoleVente } from '@/lib/objectifs'
import { chargerVoyage } from '@/lib/voyage'
import CarteMonMois, { type MoisChoix } from './CarteMonMois'

const charger = cache(async (userId: string, nom: string, role: RoleVente) => {
  const db = createAdminClient()
  const auj = todayQC()
  const f = fenetre('mois', auj, auj)
  const suivant = decaler('mois', f.debut, 1)
  const [donnees, { data, error }, voyage] = await Promise.all([
    chargerDonnees(db, f.debut, f.fin, [userId]),
    db.from('objectifs_vente').select('user_id, periode, debut, cash, ventes, rdv, paie, confirmations, updated_by').eq('user_id', userId).in('periode', ['mois', 'annee']),
    chargerVoyage(db, [{ id: userId, nom, role }], auj, userId),
  ])
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as ObjectifRow[]
  const mois = (debut: string): MoisChoix => {
    const sien = moisChoisi(rows, userId, debut)
    return {
      debut, nom: MOIS[Number(debut.slice(5, 7)) - 1],
      cash: sien ? Number(sien.cash) : null,
      paie: Number(sien?.paie ?? cibleDe(fenetre('mois', debut, auj), rows).cible.paie) || null,
    }
  }
  return {
    courant: mois(f.debut),
    // Le mois prochain se choisit pendant les 7 derniers jours du mois
    prochain: f.jours - f.ecoules < 7 ? mois(suivant) : null,
    reel: reelDe(donnees, f, { id: userId, nom, role }, auj).cash,
    voyageParMois: voyage.membres[0]?.objectif ? voyage.membres[0].parMois : null,
  }
})

export default async function MonMois({ userId, nom, role, lecture, place }: { userId: string; nom: string; role: RoleVente; lecture: boolean; place: 'haut' | 'bas' }) {
  let m: Awaited<ReturnType<typeof charger>>
  try { m = await charger(userId, nom, role) } catch (e) { console.error('MonMois', e); return null }
  if ((m.courant.cash === null) !== (place === 'haut')) return null
  return <CarteMonMois {...m} lecture={lecture} />
}
