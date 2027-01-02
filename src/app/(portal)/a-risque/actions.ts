'use server'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

async function moi() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non connectée')
  const { data: p } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [p?.role, ...((p?.roles ?? []) as string[])]
  if (!roles.some(r => ['admin', 'csm', 'head_csm'].includes(r))) throw new Error('Accès refusé')
  return user.id
}

/** La CSM a relancé la cliente (appel, texto, message) : on le note avec un mot. */
export async function noterRelance(clientId: string, note: string) {
  const par = await moi()
  const { error } = await createAdminClient().from('risque_contacts').insert({ csm_client_id: clientId, par, note: note.trim() || null })
  if (error) throw new Error(error.message)
  revalidatePath('/a-risque')
}

/** Annule la dernière relance notée (erreur de clic). */
export async function annulerRelance(clientId: string) {
  await moi()
  const db = createAdminClient()
  const { data } = await db.from('risque_contacts').select('id').eq('csm_client_id', clientId).order('le', { ascending: false }).limit(1).maybeSingle()
  if (data) await db.from('risque_contacts').delete().eq('id', data.id)
  revalidatePath('/a-risque')
}
