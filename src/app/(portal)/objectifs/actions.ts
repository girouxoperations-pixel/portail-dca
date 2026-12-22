'use server'

import { revalidatePath } from 'next/cache'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Periode, Cibles } from '@/lib/objectifs'

/** Enregistre les objectifs d'une membre pour une période. Réservé aux admins. */
export async function enregistrerObjectif(userId: string, periode: Periode, debut: string, cibles: Cibles) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')

  const { data: moi } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const admin = moi?.role === 'admin' || (moi?.roles ?? []).includes('admin')
  if (!admin) throw new Error('Seuls les admins peuvent fixer les objectifs')

  if (!['jour', 'semaine', 'mois', 'annee'].includes(periode) || !/^\d{4}-\d{2}-\d{2}$/.test(debut)) throw new Error('Période invalide')
  const n = (x: number) => (Number.isFinite(x) && x > 0 ? x : 0)

  const db = createAdminClient()
  const { error } = await db.from('objectifs_vente').upsert({
    user_id: userId, periode, debut,
    cash: n(cibles.cash), ventes: Math.round(n(cibles.ventes)), rdv: Math.round(n(cibles.rdv)), paie: n(cibles.paie),
    confirmations: Math.round(n(cibles.confirmations)),
    updated_at: new Date().toISOString(), updated_by: user.id,
  }, { onConflict: 'user_id,periode,debut' })
  if (error) throw new Error(error.message)

  revalidatePath('/objectifs')
}
