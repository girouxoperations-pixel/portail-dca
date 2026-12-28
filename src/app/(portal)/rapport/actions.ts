'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { oublierCompte } from '@/lib/rapport'
import { creerCommissionManquante, reglerSignalement } from '@/app/(portal)/cash/transactions'

async function headCsm() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  const { data: p } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [p?.role, ...((p?.roles ?? []) as string[])]
  if (!roles.some(r => ['admin', 'head_csm'].includes(r))) throw new Error('Réservé à la head CSM et aux admins')
  return user.id
}

/**
 * Règle un élément du rapport :
 * - « commission » crée la commission manquante de la vente ;
 * - « signalement » règle le signalement ;
 * - « ok » note que l'élément a été regardé et que c'est voulu.
 * Dans les deux premiers cas, l'élément est aussi noté comme réglé.
 */
export async function reglerElement(cle: string, jour: string, action: 'ok' | 'commission' | 'signalement', id?: string) {
  const moi = await headCsm()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) throw new Error('Date invalide')
  if (action === 'commission' && id) await creerCommissionManquante(id)
  if (action === 'signalement' && id) await reglerSignalement(id)
  const { error } = await createAdminClient().from('rapport_regles').upsert({ cle, jour, regle_par: moi, regle_le: new Date().toISOString() }, { onConflict: 'cle' })
  if (error) throw new Error(error.message)
  oublierCompte()
  revalidatePath('/rapport')
}

/** Remet un élément dans « À régler ». */
export async function annulerReglement(cle: string) {
  await headCsm()
  const { error } = await createAdminClient().from('rapport_regles').delete().eq('cle', cle)
  if (error) throw new Error(error.message)
  oublierCompte()
  revalidatePath('/rapport')
}
