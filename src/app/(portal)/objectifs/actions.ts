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

/** Enregistre le plan d'investissement de la personne connectée (elle seule peut modifier le sien). */
export async function enregistrerPlanInvestissement(initial: number, mensuel: number, annees: number) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  const n = (x: number) => (Number.isFinite(x) && x > 0 ? x : 0)
  const { error } = await supabase.from('plans_investissement').upsert({
    user_id: user.id, initial: n(initial), mensuel: n(mensuel),
    annees: Math.min(60, Math.max(1, Math.round(annees) || 1)), updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' })
  if (error) throw new Error(error.message)
  revalidatePath('/objectifs')
}

/** Objectifs du jour de toute l'équipe en une fois (admin). Une ligne « jour » par membre pour cette date. */
export async function enregistrerObjectifsJour(date: string, items: { userId: string; ventes: number; rdv: number; confirmations: number }[]) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  const { data: moi } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const admin = moi?.role === 'admin' || (moi?.roles ?? []).includes('admin')
  if (!admin) throw new Error('Seuls les admins peuvent fixer les objectifs')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Date invalide')

  const n = (x: number) => (Number.isFinite(x) && x > 0 ? Math.round(x) : 0)
  const maintenant = new Date().toISOString()
  const db = createAdminClient()
  const { error } = await db.from('objectifs_vente').upsert(items.map(i => ({
    user_id: i.userId, periode: 'jour', debut: date,
    cash: 0, paie: 0, ventes: n(i.ventes), rdv: n(i.rdv), confirmations: n(i.confirmations),
    updated_at: maintenant, updated_by: user.id,
  })), { onConflict: 'user_id,periode,debut' })
  if (error) throw new Error(error.message)
  revalidatePath('/objectifs')
}
