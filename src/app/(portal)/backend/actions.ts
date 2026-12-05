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
  const ALLOWED = ['admin', 'head_csm', 'csm', 'closer_backend']
  const ok = profil && (
    ALLOWED.includes(profil.role as string) ||
    userRoles.some(r => ALLOWED.includes(r))
  )
  if (!ok) throw new Error('Non autorisé')
  return user.id
}

// ── Backend entries (succession tracker) ─────────────────────────

function parseBackendFields(formData: FormData) {
  return {
    entry_date:      formData.get('entry_date') as string,
    scheduled_calls: Number(formData.get('scheduled_calls')) || 0,
    show_calls:      Number(formData.get('show_calls'))      || 0,
    pitch_calls:     Number(formData.get('pitch_calls'))     || 0,
    closes:          Number(formData.get('closes'))          || 0,
    cash_collected:  Number(formData.get('cash_collected'))  || 0,
    revenue:         Number(formData.get('revenue'))         || 0,
    notes:           (formData.get('notes') as string)       || null,
  }
}

export async function ajouterEntreeBackend(formData: FormData) {
  const userId = await requireAdmin()
  const db = createAdminClient()
  const { error } = await db.from('backend_entries').insert({
    ...parseBackendFields(formData),
    created_by: userId,
  })
  if (error) throw new Error(error.message)
  revalidatePath('/backend')
}

export async function modifierEntreeBackend(id: string, formData: FormData) {
  await requireAdmin()
  const db = createAdminClient()
  const { error } = await db.from('backend_entries').update(parseBackendFields(formData)).eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/backend')
}

export async function supprimerEntreeBackend(id: string) {
  await requireAdmin()
  const db = createAdminClient()
  await db.from('backend_entries').delete().eq('id', id)
  revalidatePath('/backend')
}

export async function creerBackendDeal(data: {
  client_name:      string
  montant_mensuel:  number
  date_debut:       string
  versements_total: number
  notes:            string | null
  closer_id?:       string | null
  setter_id?:       string | null
  methode_paiement?: string | null
}) {
  await requireAdmin()
  await creerRecurringDeal({
    ...data,
    closer_id:       data.closer_id ?? null,
    setter_id:       data.setter_id ?? null,
    methode_paiement: data.methode_paiement ?? null,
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
