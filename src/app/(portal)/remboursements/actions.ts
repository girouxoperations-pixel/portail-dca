'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { CATEGORIES_REMBOURSEMENT } from '@/lib/remboursementsCommun'

/** Classe un remboursement dans une catégorie de raison. */
export async function classerRemboursement(id: string, categorie: string, raison?: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  const { data: p } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [p?.role, ...((p?.roles ?? []) as string[])]
  if (!roles.some(r => ['admin', 'csm', 'head_csm'].includes(r))) throw new Error('Réservé à la gestion')
  if (categorie && !CATEGORIES_REMBOURSEMENT.some(c => c.cle === categorie)) throw new Error('Catégorie inconnue')
  const maj: Record<string, string | null> = { categorie: categorie || null }
  if (raison !== undefined) maj.raison = raison.trim() || null
  const { error } = await createAdminClient().from('remboursements').update(maj).eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/remboursements')
}
