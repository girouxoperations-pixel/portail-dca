'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { updateMeetingDone } from '@/app/(portal)/csm/actions'
import type { Mesures, TypeRencontre } from '@/lib/objectifsCsm'

async function roles() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  const { data: p } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  return { id: user.id, roles: [p?.role, ...((p?.roles ?? []) as string[])] as string[] }
}
async function admin() {
  const r = await roles()
  if (!r.roles.includes('admin')) throw new Error('Réservé aux admins')
  return r
}
const entier = (n: number) => Math.max(0, Math.round(Number(n) || 0))
const refaire = () => { revalidatePath('/objectifs'); revalidatePath('/csm') }

/** Objectif standard de chaque semaine. */
export async function enregistrerSemaineCsm(userId: string, m: Mesures) {
  await admin()
  const { error } = await createAdminClient().from('objectifs_csm_semaine').upsert({
    user_id: userId, cert_setter: entier(m.cert_setter), cert_closer: entier(m.cert_closer), placements: entier(m.placements), maj_le: new Date().toISOString(),
  }, { onConflict: 'user_id' })
  if (error) throw new Error(error.message)
  refaire()
}

/** Objectif d'un mois (même table que la carte Performance CSM ; l'objectif d'upsell est gardé). */
export async function enregistrerMoisCsm(userId: string, annee: number, mois: number, m: Mesures) {
  await admin()
  const db = createAdminClient()
  const { data: avant } = await db.from('user_goals').select('target_upsell').eq('user_id', userId).eq('year', annee).eq('month', mois).maybeSingle()
  const { error } = await db.from('user_goals').upsert({
    user_id: userId, year: annee, month: mois, target_cert_setter: entier(m.cert_setter), target_cert_closer: entier(m.cert_closer),
    target_placement: entier(m.placements), target_upsell: avant?.target_upsell ?? 0,
  }, { onConflict: 'user_id,year,month' })
  if (error) throw new Error(error.message)
  refaire()
}

/** Coche ou décoche une rencontre à faire un jour de la semaine (1 = lundi). */
export async function basculerTacheCsm(userId: string, jour: number, type: TypeRencontre, valeur: boolean) {
  await admin()
  if (!(jour >= 1 && jour <= 7) || !['onboarding', 'm2', 'm3', 'm4'].includes(type)) throw new Error('Valeur invalide')
  const db = createAdminClient()
  const { data: avant } = await db.from('taches_csm').select('*').eq('user_id', userId).eq('jour', jour).maybeSingle()
  const { error } = await db.from('taches_csm').upsert({
    user_id: userId, jour, onboarding: !!avant?.onboarding, m2: !!avant?.m2, m3: !!avant?.m3, m4: !!avant?.m4, [type]: valeur,
  }, { onConflict: 'user_id,jour' })
  if (error) throw new Error(error.message)
  refaire()
}

/** La CSM coche une rencontre faite (ou la décoche). */
export async function marquerRencontreCsm(clientId: string, type: TypeRencontre, faite: boolean) {
  await updateMeetingDone(clientId, type === 'onboarding' ? 'onboarding' : (Number(type.slice(1)) as 2 | 3 | 4), faite)
  refaire()
}
