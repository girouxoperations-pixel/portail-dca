'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

/** Notes et décisions de la revue d'une semaine (gestion). */
export async function enregistrerRevue(semaine: string, notes: string, decisions: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  const { data: p } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [p?.role, ...((p?.roles ?? []) as string[])]
  if (!roles.some(r => ['admin', 'csm', 'head_csm'].includes(r))) throw new Error('Réservé à la gestion')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(semaine)) throw new Error('Semaine invalide')
  const { error } = await createAdminClient().from('revues_hebdo').upsert({
    semaine, notes: notes.trim() || null, decisions: decisions.trim() || null, maj: new Date().toISOString(), maj_par: user.id,
  }, { onConflict: 'semaine' })
  if (error) throw new Error(error.message)
  revalidatePath('/revue')
}
