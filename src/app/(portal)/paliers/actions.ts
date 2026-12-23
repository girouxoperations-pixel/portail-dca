'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

async function gestion() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  const { data: p } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [p?.role, ...((p?.roles ?? []) as string[])]
  if (!roles.includes('admin')) throw new Error('Réservé aux admins')
  return user.id
}
const rafraichir = () => { revalidatePath('/paliers'); revalidatePath('/closer'); revalidatePath('/setter') }

/** Trophée du Club remis (ou annulé). */
export async function marquerRemis(userId: string, palier: number, remis: boolean, cadeau?: string) {
  await gestion()
  const db = createAdminClient()
  const { error } = remis
    ? await db.from('club_remises').upsert({ user_id: userId, palier, cadeau: cadeau?.trim() || null, remis_le: new Date().toISOString().slice(0, 10) }, { onConflict: 'user_id,palier' })
    : await db.from('club_remises').delete().eq('user_id', userId).eq('palier', palier)
  if (error) throw new Error(error.message)
  rafraichir()
}

/** Nomination au niveau Leader. */
export async function nommerLeader(userId: string, oui: boolean) {
  await gestion()
  const { error } = await createAdminClient().from('niveaux_membres').upsert({ user_id: userId, nomme_leader: oui, maj: new Date().toISOString() }, { onConflict: 'user_id' })
  if (error) throw new Error(error.message)
  rafraichir()
}

/** Critères des niveaux. */
export async function enregistrerNiveaux(lignes: { role: string; niveau: number; nom: string; anciennete_mois: number; cash_cumule: number; cash_moyen_3m: number; mois_atteints: number }[]) {
  await gestion()
  const propres = lignes
    .filter(l => (l.role === 'closer' || l.role === 'setter') && l.niveau >= 1 && l.niveau <= 4)
    .map(l => ({
      role: l.role, niveau: l.niveau, nom: String(l.nom).trim().slice(0, 40) || 'Niveau',
      anciennete_mois: Math.max(0, Math.round(+l.anciennete_mois || 0)), cash_cumule: Math.max(0, +l.cash_cumule || 0),
      cash_moyen_3m: Math.max(0, +l.cash_moyen_3m || 0), mois_atteints: Math.min(3, Math.max(0, Math.round(+l.mois_atteints || 0))),
      nomination: l.niveau === 4,
    }))
  const { error } = await createAdminClient().from('niveaux_vente').upsert(propres, { onConflict: 'role,niveau' })
  if (error) throw new Error(error.message)
  rafraichir()
}
