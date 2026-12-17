'use server'

import { revalidatePath }    from 'next/cache'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC }           from '@/lib/dates'
import { allRows } from '@/lib/supabase/fetchAll'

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
  const userId = await requireAdmin()
  const db = createAdminClient()
  const n = Math.max(1, Math.round(data.versements_total))
  const { data: deal, error } = await db.from('recurring_deals').insert({
    client_name:      data.client_name,
    closer_id:        data.closer_id ?? null,
    setter_id:        data.setter_id ?? null,
    methode_paiement: data.methode_paiement ?? null,
    montant_mensuel:  data.montant_mensuel,
    date_debut:       data.date_debut,
    versements_total: n,
    notes:            data.notes,
    is_backend:       true,
    created_by:       userId,
  }).select('id').single()
  if (error) throw new Error(error.message)

  const occs = Array.from({ length: n }, (_, i) => {
    const d = ajouterMois(data.date_debut, i)
    const [y, m] = d.split('-').map(Number)
    return { recurring_deal_id: deal.id, mois: m, annee: y, date_attendue: d, montant_attendu: data.montant_mensuel }
  })
  const { error: e2 } = await db.from('recurring_occurrences').insert(occs)
  if (e2) throw new Error(e2.message)
  revalidatePath('/backend')
}

function ajouterMois(date: string, k: number): string {
  const [y, m, j] = date.split('-').map(Number)
  const base = new Date(Date.UTC(y, m - 1 + k, 1))
  const dernier = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate()
  return new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), Math.min(j, dernier))).toISOString().slice(0, 10)
}

// Vérifie que le deal est bien un deal backend
async function dealBackend(db: ReturnType<typeof createAdminClient>, dealId: string) {
  const { data } = await db.from('recurring_deals').select('id, is_backend').eq('id', dealId).single()
  if (!data || !data.is_backend) throw new Error('Pas un deal backend')
}

// Recalcule le nombre de versements, le montant et l'état actif/payé à partir des versements
async function resynchroniserDeal(db: ReturnType<typeof createAdminClient>, dealId: string) {
  const { data: occs } = await allRows(db.from('recurring_occurrences')
    .select('montant_attendu, recu, date_attendue').eq('recurring_deal_id', dealId).order('date_attendue'))
  const liste = occs ?? []
  const { data: deal } = await db.from('recurring_deals').select('rembourse_le').eq('id', dealId).single()
  await db.from('recurring_deals').update({
    versements_total: liste.length,
    montant_mensuel:  liste.length ? Number(liste[liste.length - 1].montant_attendu) : 0,
    // Une vente remboursée reste inactive : plus aucune relance
    actif:            !deal?.rembourse_le && (liste.length === 0 || !liste.every(o => o.recu)),
  }).eq('id', dealId)
}

export async function modifierBackendDeal(dealId: string, data: {
  client_name:      string
  date_debut:       string
  closer_id:        string | null
  setter_id:        string | null
  methode_paiement: string | null
  notes:            string | null
}) {
  await requireAdmin()
  const db = createAdminClient()
  await dealBackend(db, dealId)
  if (!data.client_name.trim()) throw new Error('Le nom de la cliente est requis')
  const { error } = await db.from('recurring_deals').update({
    client_name:      data.client_name.trim(),
    date_debut:       data.date_debut,
    closer_id:        data.closer_id,
    setter_id:        data.setter_id,
    methode_paiement: data.methode_paiement,
    notes:            data.notes,
  }).eq('id', dealId)
  if (error) throw new Error(error.message)
  revalidatePath('/backend')
}

export async function supprimerBackendDeal(dealId: string) {
  await requireAdmin()
  const db = createAdminClient()
  await dealBackend(db, dealId)
  await db.from('recurring_occurrences').delete().eq('recurring_deal_id', dealId)
  const { error } = await db.from('recurring_deals').delete().eq('id', dealId)
  if (error) throw new Error(error.message)
  revalidatePath('/backend')
}

// ── Remboursement d'une vente backend ────────────────────────────
// La vente sort des ventes actives : le montant remboursé est retiré du cash collecté
// et les versements non reçus ne sont plus à collecter.

export async function rembourserBackendDeal(dealId: string, data: {
  montant: number
  date:    string
  raison:  string | null
}) {
  await requireAdmin()
  const db = createAdminClient()
  await dealBackend(db, dealId)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date)) throw new Error('Date invalide')
  const montant = Math.round(Number(data.montant) * 100) / 100
  if (!(montant > 0)) throw new Error('Montant invalide')

  const { data: occs } = await allRows(db.from('recurring_occurrences')
    .select('montant_recu, montant_attendu, recu').eq('recurring_deal_id', dealId))
  const collecte = (occs ?? []).filter(o => o.recu)
    .reduce((t, o) => t + Number(o.montant_recu ?? o.montant_attendu ?? 0), 0)
  if (montant > collecte + 0.005) {
    throw new Error(`Le remboursement (${montant.toFixed(2)} $) dépasse le cash collecté (${collecte.toFixed(2)} $)`)
  }

  const { error } = await db.from('recurring_deals').update({
    rembourse_le:         data.date,
    montant_rembourse:    montant,
    raison_remboursement: data.raison?.trim() || null,
    actif:                false,
  }).eq('id', dealId)
  if (error) throw new Error(error.message)
  revalidatePath('/backend')
}

export async function annulerRemboursementBackend(dealId: string) {
  await requireAdmin()
  const db = createAdminClient()
  await dealBackend(db, dealId)
  const { error } = await db.from('recurring_deals').update({
    rembourse_le: null, montant_rembourse: null, raison_remboursement: null,
  }).eq('id', dealId)
  if (error) throw new Error(error.message)
  await resynchroniserDeal(db, dealId)
  revalidatePath('/backend')
}

export async function modifierVersementBackend(occurrenceId: string, data: {
  montant: number
  date_attendue: string
  recu: boolean
  date_recue: string | null
}) {
  await requireAdmin()
  const db = createAdminClient()
  const { data: occ } = await db.from('recurring_occurrences')
    .select('recurring_deal_id').eq('id', occurrenceId).single()
  if (!occ) throw new Error('Versement introuvable')
  await dealBackend(db, occ.recurring_deal_id)
  if (!(data.montant > 0)) throw new Error('Montant invalide')
  const [y, m] = data.date_attendue.split('-').map(Number)
  const { error } = await db.from('recurring_occurrences').update({
    montant_attendu: data.montant,
    date_attendue:   data.date_attendue,
    mois: m, annee: y,
    recu:            data.recu,
    montant_recu:    data.recu ? data.montant : null,
    date_recue:      data.recu ? (data.date_recue || todayQC()) : null,
  }).eq('id', occurrenceId)
  if (error) throw new Error(error.message)
  await resynchroniserDeal(db, occ.recurring_deal_id)
  revalidatePath('/backend')
}

export async function ajouterVersementBackend(dealId: string, data: { montant: number; date_attendue: string }) {
  await requireAdmin()
  const db = createAdminClient()
  await dealBackend(db, dealId)
  if (!(data.montant > 0)) throw new Error('Montant invalide')
  const [y, m] = data.date_attendue.split('-').map(Number)
  const { error } = await db.from('recurring_occurrences').insert({
    recurring_deal_id: dealId, mois: m, annee: y,
    date_attendue: data.date_attendue, montant_attendu: data.montant,
  })
  if (error) throw new Error(error.message)
  await resynchroniserDeal(db, dealId)
  revalidatePath('/backend')
}

export async function supprimerVersementBackend(occurrenceId: string) {
  await requireAdmin()
  const db = createAdminClient()
  const { data: occ } = await db.from('recurring_occurrences')
    .select('recurring_deal_id').eq('id', occurrenceId).single()
  if (!occ) throw new Error('Versement introuvable')
  await dealBackend(db, occ.recurring_deal_id)
  const { error } = await db.from('recurring_occurrences').delete().eq('id', occurrenceId)
  if (error) throw new Error(error.message)
  await resynchroniserDeal(db, occ.recurring_deal_id)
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
  const { data: toutes } = await allRows(db
    .from('recurring_occurrences')
    .select('recu')
    .eq('recurring_deal_id', occ.recurring_deal_id))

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

  if (occ.recurring_deal_id) await resynchroniserDeal(db, occ.recurring_deal_id)

  revalidatePath('/backend')
}

// ── Suivi CSM des clientes backend (SMS 1-2-3 + notes) ───────────

export async function cocherSmsBackend(dealId: string, numero: 1 | 2 | 3, date: string | null) {
  const userId = await requireAdmin()
  if (![1, 2, 3].includes(numero)) throw new Error('SMS invalide')
  if (date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Date invalide')
  const db = createAdminClient()
  await dealBackend(db, dealId)
  const { error } = await db.from('backend_suivis').upsert({
    deal_id: dealId,
    [`sms${numero}_le`]:  date,
    [`sms${numero}_par`]: date ? userId : null,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'deal_id' })
  if (error) throw new Error(error.message)
  revalidatePath('/backend')
}

export async function ajouterNoteBackend(dealId: string, texte: string) {
  const userId = await requireAdmin()
  const t = texte.trim()
  if (!t) throw new Error('Note vide')
  const db = createAdminClient()
  await dealBackend(db, dealId)
  const { error } = await db.from('backend_notes').insert({ deal_id: dealId, texte: t, auteur_id: userId })
  if (error) throw new Error(error.message)
  revalidatePath('/backend')
}

export async function supprimerNoteBackend(noteId: string) {
  const userId = await requireAdmin()
  const db = createAdminClient()
  const { data: note } = await db.from('backend_notes').select('auteur_id').eq('id', noteId).single()
  if (!note) throw new Error('Note introuvable')
  if (note.auteur_id !== userId) {
    const { data: profil } = await db.from('profiles').select('role, roles').eq('id', userId).single()
    const roles = [profil?.role, ...((profil?.roles ?? []) as string[])]
    if (!roles.some(r => r === 'admin' || r === 'head_csm')) throw new Error('Seule l’autrice ou une admin peut supprimer cette note')
  }
  const { error } = await db.from('backend_notes').delete().eq('id', noteId)
  if (error) throw new Error(error.message)
  revalidatePath('/backend')
}
