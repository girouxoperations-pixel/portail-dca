'use server'

import { revalidatePath } from 'next/cache'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import { cibleDe, decaler, fenetre, type Periode, type Cibles, type ObjectifRow } from '@/lib/objectifs'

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

/** La membre choisit elle-même son objectif du mois en cours ou du mois prochain (cash et paie). */
export async function choisirMonObjectifMois(debut: string, cash: number, paie: number): Promise<{ erreur?: string }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { erreur: 'Reconnecte-toi pour enregistrer ton objectif.' }
  const { data: moi } = await supabase.from('profiles').select('role, roles, active').eq('id', user.id).single()
  const roles = [moi?.role, ...((moi?.roles ?? []) as string[])]
  if (!moi?.active || !(roles.includes('closer') || roles.includes('setter'))) return { erreur: 'Réservé à l’équipe de vente.' }

  const courant = `${todayQC().slice(0, 7)}-01`
  if (debut !== courant && debut !== decaler('mois', courant, 1)) return { erreur: 'Tu peux choisir ton objectif du mois en cours ou du mois prochain.' }
  if (!(Number.isFinite(cash) && cash >= 1 && cash <= 2_000_000)) return { erreur: 'Entre un montant de cash valide.' }
  if (!(Number.isFinite(paie) && paie >= 0 && paie <= 500_000)) return { erreur: 'Entre un montant de paie valide.' }

  // Les autres cibles du mois (ventes, rendez-vous, confirmations) restent comme elles étaient
  const db = createAdminClient()
  const { data: rows, error: e1 } = await db.from('objectifs_vente').select('user_id, periode, debut, cash, ventes, rdv, paie, confirmations')
    .eq('user_id', user.id).in('periode', ['mois', 'annee'])
  if (e1) return { erreur: 'L’objectif n’a pas été enregistré. Réessaie.' }
  const { cible } = cibleDe(fenetre('mois', debut, debut), (rows ?? []) as ObjectifRow[])
  const { error } = await db.from('objectifs_vente').upsert({
    user_id: user.id, periode: 'mois', debut, cash: Math.round(cash), paie: Math.round(paie),
    ventes: Math.round(cible.ventes), rdv: Math.round(cible.rdv), confirmations: Math.round(cible.confirmations),
    updated_at: new Date().toISOString(), updated_by: user.id,
  }, { onConflict: 'user_id,periode,debut' })
  if (error) { console.error('choisirMonObjectifMois', error); return { erreur: 'L’objectif n’a pas été enregistré. Réessaie.' } }
  revalidatePath('/closer'); revalidatePath('/setter'); revalidatePath('/objectifs'); revalidatePath('/dashboard')
  return {}
}

/** Enregistre le plan d'investissement de la personne connectée (elle seule peut modifier le sien). */
export async function enregistrerPlanInvestissement(initial: number, mensuel: number, annees: number, extra?: { taux: number; hausse: number; age: number | null; objectif: number | null }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  const n = (x: number) => (Number.isFinite(x) && x > 0 ? x : 0)
  const { error } = await supabase.from('plans_investissement').upsert({
    user_id: user.id, initial: n(initial), mensuel: n(mensuel),
    annees: Math.min(60, Math.max(1, Math.round(annees) || 1)), updated_at: new Date().toISOString(),
    ...(extra ? {
      taux: [0.05, 0.07, 0.10].includes(extra.taux) ? extra.taux : 0.10,
      hausse: Math.min(0.2, Math.max(0, Number(extra.hausse) || 0)),
      age: extra.age && extra.age >= 16 && extra.age <= 90 ? Math.round(extra.age) : null,
      objectif: extra.objectif && extra.objectif > 0 ? extra.objectif : null,
    } : {}),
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

/** Ajoute un investissement réellement fait par la personne connectée. */
export async function ajouterInvestissement(date: string, montant: number, note: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(montant > 0)) throw new Error('Date ou montant invalide')
  const { error } = await supabase.from('investissements_reels').insert({ user_id: user.id, date, montant, note: note.trim() || null })
  if (error) throw new Error(error.message)
  revalidatePath('/closer'); revalidatePath('/setter'); revalidatePath('/objectifs')
}

export async function supprimerInvestissement(id: string) {
  const supabase = await createClient()
  const { error } = await supabase.from('investissements_reels').delete().eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/closer'); revalidatePath('/setter'); revalidatePath('/objectifs')
}

/**
 * « Ma journée » : la fille enregistre ses chiffres du jour depuis son tableau de bord.
 * Met à jour sa ligne du jour (celle remplie automatiquement s'il y en a une) sans toucher aux autres champs
 * (closes, cash et revenu viennent des deals). Les chiffres qu'elle entre ont priorité sur le remplissage automatique.
 */
export async function enregistrerMaJournee(date: string, champs: Record<string, number>) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Date invalide')
  const { data: moi } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [moi?.role, ...((moi?.roles ?? []) as string[])]
  const setter = roles.includes('setter')
  if (!setter && !roles.includes('closer')) throw new Error('Réservé à l’équipe de vente')

  const permis = setter ? ['attempts', 'contacts', 'rdv_booked', 'confirmations', 'showed', 'rebook'] : ['scheduled_calls', 'show_calls', 'pitch_calls']
  const valeurs: Record<string, number> = {}
  for (const k of permis) if (k in champs) valeurs[k] = Math.max(0, Math.round(Number(champs[k]) || 0))

  const table = setter ? 'setter_entries' : 'closer_entries'
  const db = createAdminClient()
  const { data: lignes } = await db.from(table).select('id, auto, created_by').eq('user_id', user.id).eq('entry_date', date).order('created_at', { ascending: true })
  const cible = (lignes ?? []).find(l => l.auto && !l.created_by) ?? (lignes ?? [])[0]
  if (cible) {
    const { error } = await db.from(table).update({ ...valeurs, confirme_le: new Date().toISOString() }).eq('id', cible.id)
    if (error) throw new Error(error.message)
  } else {
    const base = setter ? {} : { closes: 0, cash_collected: 0, revenue: 0, scheduled_calls: 0, show_calls: 0, pitch_calls: 0 }
    const { error } = await db.from(table).insert({ ...base, ...valeurs, user_id: user.id, entry_date: date, created_by: user.id, confirme_le: new Date().toISOString() })
    if (error) throw new Error(error.message)
  }
  revalidatePath(setter ? '/setter' : '/closer'); revalidatePath('/objectifs'); revalidatePath('/dashboard')
}

/** Une fille signale une erreur sur une de ses ventes du jour, ou une vente qui n'est pas arrivée de GHL. */
export async function signalerVente(date: string, cashEntryId: string | null, message: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Date invalide')
  const texte = message.trim().slice(0, 1000)
  if (!texte) throw new Error('Écris ce qui ne va pas')
  const db = createAdminClient()
  if (cashEntryId) {
    const { data: v } = await db.from('cash_entries').select('closed_by, set_by').eq('id', cashEntryId).maybeSingle()
    if (!v || (v.closed_by !== user.id && v.set_by !== user.id)) throw new Error('Cette vente n’est pas à toi')
  }
  const { error } = await db.from('signalements_ventes').insert({ cash_entry_id: cashEntryId, user_id: user.id, entry_date: date, message: texte })
  if (error) throw new Error(error.message)
  revalidatePath('/cash'); revalidatePath('/closer'); revalidatePath('/setter')
}
