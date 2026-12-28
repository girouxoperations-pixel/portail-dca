'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

/** Marque une journée du rapport comme vérifiée (ou retire la marque). */
export async function marquerRapportVu(jour: string, vu: boolean, note: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  const { data: p } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [p?.role, ...((p?.roles ?? []) as string[])]
  if (!roles.some(r => ['admin', 'head_csm'].includes(r))) throw new Error('Réservé à la head CSM et aux admins')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) throw new Error('Date invalide')
  const db = createAdminClient()
  const { error } = vu
    ? await db.from('rapports_vus').upsert({ jour, vu_par: user.id, vu_le: new Date().toISOString(), note: note.trim() || null }, { onConflict: 'jour' })
    : await db.from('rapports_vus').delete().eq('jour', jour)
  if (error) throw new Error(error.message)
  revalidatePath('/rapport')
}
