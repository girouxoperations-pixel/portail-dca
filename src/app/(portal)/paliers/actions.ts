'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

async function gestion() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  const { data: p } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [p?.role, ...((p?.roles ?? []) as string[])]
  if (!roles.includes('admin')) throw new Error('Réservé aux admins')
  return user.id
}
const rafraichir = () => { revalidatePath('/paliers'); revalidatePath('/closer'); revalidatePath('/setter') }

/** Trophée du Club remis (ou annulé). */
export async function marquerRemis(userId: string, palier: number, remis: boolean, cadeau?: string) {
  await gestion()
  const db = createAdminClient()
  const { error } = remis
    ? await db.from('club_remises').upsert({ user_id: userId, palier, cadeau: cadeau?.trim() || null, remis_le: new Date().toISOString().slice(0, 10) }, { onConflict: 'user_id,palier' })
    : await db.from('club_remises').delete().eq('user_id', userId).eq('palier', palier)
  if (error) throw new Error(error.message)
  rafraichir()
}

/** Nomination au niveau Leader. */
export async function nommerLeader(userId: string, oui: boolean) {
  await gestion()
  const { error } = await createAdminClient().from('niveaux_membres').upsert({ user_id: userId, nomme_leader: oui, maj: new Date().toISOString() }, { onConflict: 'user_id' })
  if (error) throw new Error(error.message)
  rafraichir()
}

/** Critères des niveaux. */
export async function enregistrerNiveaux(lignes: { role: string; niveau: number; nom: string; anciennete_mois: number; cash_cumule: number; cash_moyen_3m: number; mois_atteints: number }[]) {
  await gestion()
  const propres = lignes
    .filter(l => (l.role === 'closer' || l.role === 'setter') && l.niveau >= 1 && l.niveau <= 4)
    .map(l => ({
      role: l.role, niveau: l.niveau, nom: String(l.nom).trim().slice(0, 40) || 'Niveau',
      anciennete_mois: 0, cash_cumule: Math.max(0, +l.cash_cumule || 0),
      cash_moyen_3m: Math.max(0, +l.cash_moyen_3m || 0), mois_atteints: Math.min(12, Math.max(0, Math.round(+l.mois_atteints || 0))),
      nomination: l.niveau === 4,
    }))
  const { error } = await createAdminClient().from('niveaux_vente').upsert(propres, { onConflict: 'role,niveau' })
  if (error) throw new Error(error.message)
  rafraichir()
}

/** Objectifs du voyage d'équipe. persos : null = à confirmer ; une fille absente suit l'objectif de son rôle. */
export async function enregistrerVoyage(v: { objectif_closer: number; objectif_setter: number; objectif_equipe: number | null; persos: { user_id: string; objectif: number | null }[] }) {
  await gestion()
  const ok = (n: number) => Number.isFinite(n) && n > 0
  if (!ok(v.objectif_closer) || !ok(v.objectif_setter)) throw new Error('Les objectifs closer et setter doivent être plus grands que 0')
  if ((v.objectif_equipe !== null && !ok(v.objectif_equipe)) || v.persos.some(p => p.objectif !== null && !ok(p.objectif))) throw new Error('Un montant est invalide')
  const db = createAdminClient()
  const { data, error } = await db.from('voyages_equipe')
    .update({ objectif_closer: v.objectif_closer, objectif_setter: v.objectif_setter, objectif_equipe: v.objectif_equipe, maj: new Date().toISOString() })
    .eq('id', '2027').select('id')
  if (error) throw new Error(error.message)
  if (!data?.length) throw new Error("Le voyage n'est pas encore configuré dans la base")
  if (v.persos.length) {
    const { error: e1 } = await db.from('voyage_objectifs').upsert(v.persos.map(p => ({ voyage_id: '2027', user_id: p.user_id, objectif: p.objectif })), { onConflict: 'voyage_id,user_id' })
    if (e1) throw new Error(e1.message)
  }
  const { data: avant, error: e2 } = await db.from('voyage_objectifs').select('user_id').eq('voyage_id', '2027')
  if (e2) throw new Error(e2.message)
  const enlever = (avant ?? []).map(a => a.user_id as string).filter(id => !v.persos.some(p => p.user_id === id))
  if (enlever.length) {
    const { error: e3 } = await db.from('voyage_objectifs').delete().eq('voyage_id', '2027').in('user_id', enlever)
    if (e3) throw new Error(e3.message)
  }
  rafraichir()
}
