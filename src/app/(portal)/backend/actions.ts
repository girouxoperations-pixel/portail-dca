'use server'

import { revalidatePath }    from 'next/cache'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC }           from '@/lib/dates'
import { creerRecurringDeal } from '@/app/(portal)/recurrents/actions'

async function requireAdmin() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifié')
  const { data: profil } = await supabase
    .from('profiles').select('role, roles').eq('id', user.id).single()
  const userRoles = (profil?.roles ?? []) as string[]
  const ok = profil && (
    ['admin', 'head_csm', 'csm'].includes(profil.role as string) ||
    userRoles.some(r => ['admin', 'head_csm', 'csm'].includes(r))
  )
  if (!ok) throw new Error('Non autorisé')
}

export async function creerBackendDeal(data: {
  client_name:      string
  montant_mensuel:  number
  date_debut:       string
  versements_total: number
  notes:            string | null
}) {
  await requireAdmin()
  await creerRecurringDeal({
    ...data,
    closer_id:       null,
    setter_id:       null,
    methode_paiement: null,
    frequence:       'mensuel',
    is_backend:      true,
  })
  revalidatePath('/backend')
}

export async function marquerVersementBackend(occurrenceId: string, montantRecu: number) {
  await requireAdmin()
  const db = createAdminClient()

  const { data: occ } = await db
    .from('recurring_occurrences')
    .select('*, recurring_deals(id, client_name, is_backend)')
    .eq('id', occurrenceId)
    .single()

  if (!occ) throw new Error('Occurrence introuvable')
  if (occ.recu) throw new Error('Déjà reçue')

  const deal = occ.recurring_deals as { id: string; client_name: string; is_backend: boolean }
  if (!deal.is_backend) throw new Error('Pas un deal backend')

  const today = todayQC()

  await db.from('recurring_occurrences').update({
    recu:         true,
    date_recue:   today,
    montant_recu: montantRecu,
  }).eq('id', occurrenceId)

  // Auto-désactiver si tout est payé
  const { data: toutes } = await db
    .from('recurring_occurrences')
    .select('recu')
    .eq('recurring_deal_id', occ.recurring_deal_id)

  if (toutes && toutes.every(o => o.recu)) {
    await db.from('recurring_deals').update({ actif: false }).eq('id', occ.recurring_deal_id)
  }

  revalidatePath('/backend')
}

export async function annulerVersementBackend(occurrenceId: string) {
  await requireAdmin()
  const db = createAdminClient()

  const { data: occ } = await db
    .from('recurring_occurrences')
    .select('recurring_deal_id, recurring_deals(is_backend)')
    .eq('id', occurrenceId)
    .single()

  if (!occ) throw new Error('Occurrence introuvable')

  await db.from('recurring_occurrences').update({
    recu: false, date_recue: null, montant_recu: null,
  }).eq('id', occurrenceId)

  if (occ.recurring_deal_id) {
    await db.from('recurring_deals').update({ actif: true }).eq('id', occ.recurring_deal_id)
  }

  revalidatePath('/backend')
}
