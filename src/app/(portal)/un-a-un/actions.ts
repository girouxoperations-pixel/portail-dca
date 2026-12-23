'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Engagement } from '@/lib/unAUn'

async function moi() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  const { data: p } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [p?.role, ...((p?.roles ?? []) as string[])]
  return { id: user.id, gestion: roles.some(r => ['admin', 'csm', 'head_csm'].includes(r)) }
}
const propres = (e: Engagement[]) => e.map(x => ({ texte: String(x.texte ?? '').trim().slice(0, 300), fait: !!x.fait })).filter(x => x.texte)

/** Enregistre le 1:1 d'une fille pour une semaine (gestion). */
export async function enregistrerUnAUn(userId: string, semaine: string, champs: { notes: string; points_forts: string; a_travailler: string; engagements: Engagement[] }) {
  const m = await moi()
  if (!m.gestion) throw new Error('Réservé à la gestion')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(semaine)) throw new Error('Semaine invalide')
  const { error } = await createAdminClient().from('un_a_un').upsert({
    user_id: userId, semaine,
    notes: champs.notes.trim() || null, points_forts: champs.points_forts.trim() || null, a_travailler: champs.a_travailler.trim() || null,
    engagements: propres(champs.engagements), maj: new Date().toISOString(), maj_par: m.id,
  }, { onConflict: 'user_id,semaine' })
  if (error) throw new Error(error.message)
  revalidatePath('/un-a-un'); revalidatePath('/closer'); revalidatePath('/setter')
}

/** Coche ou décoche un engagement. La fille peut cocher les siens ; la gestion, ceux de tout le monde. */
export async function cocherEngagement(idUnAUn: string, index: number, fait: boolean) {
  const m = await moi()
  const db = createAdminClient()
  const { data: row } = await db.from('un_a_un').select('user_id, engagements').eq('id', idUnAUn).single()
  if (!row) throw new Error('1:1 introuvable')
  if (row.user_id !== m.id && !m.gestion) throw new Error('Non autorisée')
  const eng = (Array.isArray(row.engagements) ? row.engagements : []) as Engagement[]
  if (!eng[index]) return
  eng[index] = { ...eng[index], fait }
  const { error } = await db.from('un_a_un').update({ engagements: eng }).eq('id', idUnAUn)
  if (error) throw new Error(error.message)
  revalidatePath('/un-a-un'); revalidatePath('/closer'); revalidatePath('/setter')
}
