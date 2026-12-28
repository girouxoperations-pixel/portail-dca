'use server'

import { revalidatePath } from 'next/cache'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { periodLabel }       from '@/lib/payroll'
import { nowQC }             from '@/lib/dates'
import { allRows } from '@/lib/supabase/fetchAll'
import { noterRemboursement } from '@/lib/remboursementsNoter'

const TAUX_CLOSER = 0.10
const TAUX_SETTER = 0.05

// ── Auth guard ──────────────────────────────────────────────────────

async function requireRole(roles: string[]) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifié')

  const { data: profil } = await supabase
    .from('profiles').select('roles').eq('id', user.id).single()

  const userRoles = (profil?.roles ?? []) as string[]
  if (!profil || !userRoles.some((r: string) => roles.includes(r))) throw new Error('Non autorisé')
  return { userId: user.id, role: userRoles[0] as string }
}

function parseYearMonth(entryDate: string) {
  const [year, month] = entryDate.split('-').map(Number)
  return { year, month }
}

// ── Actions ──────────────────────────────────────────────────────────

export async function creerCash(formData: FormData) {
  const { userId } = await requireRole(['admin', 'csm', 'head_csm'])
  const db = createAdminClient()

  const entryDate = formData.get('entry_date') as string
  const { year, month } = parseYearMonth(entryDate)

  const { error } = await db.from('cash_entries').insert({
    entry_date:       entryDate,
    client_name:      (formData.get('client_name') as string) || null,
    client_phone:     (formData.get('client_phone') as string) || null,
    client_email:     (formData.get('client_email') as string) || null,
    montant_courant:  Number(formData.get('montant_courant')),
    collected:        Number(formData.get('collected')),
    methode:          (formData.get('methode') as string) || null,
    close_type:       (formData.get('close_type') as string) || null,
    closed_by:        (formData.get('closed_by') as string) || null,
    set_by:           (formData.get('set_by') as string) || null,
    source_type:      (formData.get('source_type') as string) || null,
    onboarding_date:  (formData.get('onboarding_date') as string) || null,
    month,
    year,
    notes:            (formData.get('notes') as string) || null,
    created_by:       userId,
  })

  if (error) throw new Error(error.message)
  revalidatePath('/cash')
}

export async function modifierCash(id: string, formData: FormData) {
  await requireRole(['admin', 'csm', 'head_csm'])
  const db = createAdminClient()

  const entryDate      = formData.get('entry_date') as string
  const { year, month } = parseYearMonth(entryDate)
  const clientName     = (formData.get('client_name') as string) || null
  const montantCourant = Number(formData.get('montant_courant'))
  const collected      = Number(formData.get('collected'))
  const closedBy       = (formData.get('closed_by') as string) || null
  const setBy          = (formData.get('set_by') as string) || null
  const csmId          = (formData.get('csm_id') as string) || null

  const { error } = await db
    .from('cash_entries')
    .update({
      entry_date:       entryDate,
      client_name:      clientName,
      client_phone:     (formData.get('client_phone') as string) || null,
      client_email:     (formData.get('client_email') as string) || null,
      montant_courant:  montantCourant,
      collected,
      methode:          (formData.get('methode') as string) || null,
      close_type:       (formData.get('close_type') as string) || null,
      closed_by:        closedBy,
      set_by:           setBy,
      csm_id:           csmId,
      source_type:      (formData.get('source_type') as string) || null,
      onboarding_date:  (formData.get('onboarding_date') as string) || null,
      month,
      year,
      notes:            (formData.get('notes') as string) || null,
    })
    .eq('id', id)

  if (error) throw new Error(error.message)

  // Sync CSM assignment on linked csm_clients record
  if (csmId !== null) {
    await db.from('csm_clients').update({ csm_id: csmId }).eq('cash_entry_id', id)
  }

  // Sync linked paye entry
  await db.from('paye_entries').update({
    period_label:      periodLabel(entryDate),
    month,
    year,
    client_name:       clientName ?? 'Client',
    closer_id:         closedBy,
    setter_id:         setBy,
    montant:           montantCourant,
    commission:        Math.round(collected * TAUX_CLOSER * 100) / 100,
    commission_setter: Math.round(collected * TAUX_SETTER * 100) / 100,
  }).eq('cash_entry_id', id)

  revalidatePath('/cash')
  revalidatePath('/payes')
}

export async function marquerRemboursementDepuisCash(cashEntryId: string, montantAvantTaxe: number, categorie?: string | null, raison?: string | null) {
  const { userId } = await requireRole(['admin', 'csm', 'head_csm'])
  const db = createAdminClient()

  const { data: entry } = await db
    .from('cash_entries')
    .select('id, client_name, closed_by, set_by, month, year, entry_date')
    .eq('id', cashEntryId)
    .single()
  if (!entry) throw new Error('Entrée introuvable')

  const dateStr: string = entry.entry_date
  const month = entry.month ?? parseYearMonth(dateStr).month
  const year  = entry.year  ?? parseYearMonth(dateStr).year
  const { year: ty, month: tm, day: td } = nowQC()
  const pl = periodLabel(`${ty}-${String(tm).padStart(2,'0')}-${String(td).padStart(2,'0')}`)

  // Zero original paye entries
  await db.from('paye_entries')
    .update({
      montant:           0,
      commission:        0,
      commission_setter: 0,
      statut:            'Remboursé',
      notes:             `[REMBOURSÉ le ${dateStr}] — ${entry.client_name ?? ''}`,
    })
    .eq('cash_entry_id', cashEntryId)

  const refundedAt = `${ty}-${String(tm).padStart(2,'0')}-${String(td).padStart(2,'0')}`

  // Garder le détail du remboursement (montant payé, raison) avant de mettre la vente à 0
  await noterRemboursement(db, { cashEntryId, clientName: entry.client_name ?? 'Cliente', montantAvantTaxe, dateRemboursement: refundedAt, categorie, raison, parId: userId })

  // Mark cash entry as refunded
  const { data: updated, error: refundError } = await db.from('cash_entries')
    .update({ collected: 0, close_type: 'refund', is_refunded: true, notes: `[REMBOURSÉ le ${dateStr}]`, refunded_at: refundedAt })
    .eq('id', cashEntryId)
    .select('id')
  if (refundError) throw new Error(`Erreur DB: ${refundError.message}`)
  if (!updated || updated.length === 0) throw new Error(`Aucune ligne mise à jour — vérifier l'ID: ${cashEntryId}`)

  // Insert negative paye entry (closer 10%, setter 5%)
  if (entry.closed_by || entry.set_by) {
    const commCloser = Math.round(montantAvantTaxe * TAUX_CLOSER * 100) / 100
    const commSetter = Math.round(montantAvantTaxe * TAUX_SETTER * 100) / 100
    await db.from('paye_entries').insert({
      period_label:      pl,
      month,
      year,
      client_name:       entry.client_name ?? '',
      closer_id:         entry.closed_by,
      setter_id:         entry.set_by,
      montant:           -montantAvantTaxe,
      commission:        entry.closed_by ? -commCloser : 0,
      commission_setter: entry.set_by    ? -commSetter : 0,
      statut:            'En attente',
      notes:             'Remboursement',
    })
  }

  // Propagate to CSM clients (by cash_entry_id first, then by name as fallback)
  await db.from('csm_clients').update({ status: 'refund' }).eq('cash_entry_id', cashEntryId)
  if (entry.client_name) {
    await db.from('csm_clients').update({ status: 'refund' }).ilike('name', entry.client_name.trim())
  }

  // Propagate to CM followups — update existing rows, then create one if none existed
  await db.from('cm_followups').update({ status: 'remboursee' }).eq('cash_entry_id', cashEntryId)
  if (entry.client_name) {
    await db.from('cm_followups').update({ status: 'remboursee' }).ilike('client_name', entry.client_name.trim())
  }
  // If no cm_followup existed, create one so the CM always sees refunded clients
  if (entry.client_name) {
    const { data: existing } = await db.from('cm_followups')
      .select('id')
      .or(`cash_entry_id.eq.${cashEntryId},client_name.ilike.${entry.client_name.trim()}`)
      .limit(1)
    if (!existing || existing.length === 0) {
      await db.from('cm_followups').insert({
        client_name:   entry.client_name,
        cash_entry_id: cashEntryId,
        status:        'remboursee',
      })
    }
  }

  // Cancel active recurring deals
  if (entry.client_name) {
    const { data: activeDeals } = await allRows(db
      .from('recurring_deals')
      .select('id')
      .eq('client_name', entry.client_name)
      .eq('actif', true))
    if (activeDeals && activeDeals.length > 0) {
      await db.from('recurring_deals')
        .update({ actif: false, annule_le: new Date().toISOString(), raison_annulation: `Remboursement — ${dateStr}` })
        .in('id', activeDeals.map(d => d.id))
    }
  }

  revalidatePath('/cash')
  revalidatePath('/payes')
  revalidatePath('/recurrents')
  revalidatePath('/clients')
  revalidatePath('/cm')
  revalidatePath('/csm')
  revalidatePath('/cashcollect')
  revalidatePath('/dashboard')
}

export async function supprimerCash(id: string) {
  await requireRole(['admin'])
  const db = createAdminClient()

  // If this cash entry is linked to a recurring occurrence, delete the whole recurring deal
  const { data: occ } = await db
    .from('recurring_occurrences')
    .select('id, recurring_deal_id')
    .eq('cash_entry_id', id)
    .maybeSingle()

  if (occ?.recurring_deal_id) {
    await db.from('recurring_occurrences').delete().eq('recurring_deal_id', occ.recurring_deal_id)
    await db.from('recurring_deals').delete().eq('id', occ.recurring_deal_id)
  }

  // Delete linked paye entry
  await db.from('paye_entries').delete().eq('cash_entry_id', id)

  // Delete linked CSM client and community follow-up (auto-created on deal entry)
  await db.from('csm_clients').delete().eq('cash_entry_id', id)
  await db.from('cm_followups').delete().eq('cash_entry_id', id)

  const { error } = await db.from('cash_entries').delete().eq('id', id)
  if (error) throw new Error(error.message)

  revalidatePath('/cash')
  revalidatePath('/payes')
  revalidatePath('/recurrents')
  revalidatePath('/csm')
  revalidatePath('/cm')
}

// ── Weekly performance (Webi / VSL) ──────────────────────────────

export async function ajouterWeeklyPerf(formData: FormData) {
  const { userId } = await requireRole(['admin', 'csm', 'head_csm'])
  const db = createAdminClient()

  const week_number = Number(formData.get('week_number'))
  const quarter     = Math.min(4, Math.ceil(week_number / 13))

  const { error } = await db.from('weekly_perf').insert({
    year:         Number(formData.get('year')),
    quarter,
    week_number,
    source_type:  formData.get('source_type') as string,
    budget:       Number(formData.get('budget'))       || 0,
    leads:        Number(formData.get('leads'))        || 0,
    webinar_att:  Number(formData.get('webinar_att'))  || 0,
    booked:       Number(formData.get('booked'))       || 0,
    showed:       Number(formData.get('showed'))       || 0,
    closed:       Number(formData.get('closed'))       || 0,
    revenue:      Number(formData.get('revenue'))      || 0,
    cash_collect: Number(formData.get('cash_collect')) || 0,
    notes:        (formData.get('notes') as string)    || null,
    created_by:   userId,
  })

  if (error) throw new Error(error.message)
  revalidatePath('/cash')
}

export async function modifierWeeklyPerf(id: string, formData: FormData) {
  await requireRole(['admin', 'csm', 'head_csm'])
  const db = createAdminClient()

  const { error } = await db.from('weekly_perf').update({
    week_number:  Number(formData.get('week_number')),
    budget:       Number(formData.get('budget'))       || 0,
    leads:        Number(formData.get('leads'))        || 0,
    webinar_att:  Number(formData.get('webinar_att'))  || 0,
    booked:       Number(formData.get('booked'))       || 0,
    showed:       Number(formData.get('showed'))       || 0,
    closed:       Number(formData.get('closed'))       || 0,
    revenue:      Number(formData.get('revenue'))      || 0,
    cash_collect: Number(formData.get('cash_collect')) || 0,
    notes:        (formData.get('notes') as string)    || null,
  }).eq('id', id)

  if (error) throw new Error(error.message)
  revalidatePath('/cash')
}

export async function supprimerWeeklyPerf(id: string) {
  await requireRole(['admin'])
  const db = createAdminClient()

  const { error } = await db.from('weekly_perf').delete().eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/cash')
}

// ── Bulk import ───────────────────────────────────────────────────

export interface CashImportRow {
  date: string
  client: string
  montant: string
  collecte: string
  methode: string
  type_close: string
  closer: string
  setter: string
  source: string
  notes: string
}

export interface PerfImportRow {
  annee: string
  trimestre: string
  semaine: string
  source: string
  budget: string
  leads: string
  presentes_webi: string
  bookes: string
  shows: string
  closes: string
  revenue: string
  cash_collect: string
  notes: string
}

export async function importerCashEntries(rows: CashImportRow[]) {
  const { userId } = await requireRole(['admin', 'csm', 'head_csm'])
  const db = createAdminClient()

  const { data: profiles } = await db.from('profiles').select('id, full_name')
  const nameToId = new Map(
    (profiles ?? []).map(p => [p.full_name?.toLowerCase().trim(), p.id])
  )
  // First-name fallback so "Shanny" matches "Shanny Leduc" etc.
  const firstNameToId = new Map(
    (profiles ?? []).map(p => [p.full_name?.split(' ')[0]?.toLowerCase().trim(), p.id])
  )
  const resolveId = (name: string) => {
    if (!name) return null
    const key = name.toLowerCase().trim()
    return nameToId.get(key) ?? firstNameToId.get(key) ?? null
  }

  const entries = rows
    .filter(r => r.date && r.montant)
    .map(r => {
      const { year, month } = parseYearMonth(r.date)
      return {
        entry_date:      r.date,
        client_name:     r.client   || null,
        montant_courant: Number(r.montant) || 0,
        collected:       Number(r.collecte) || 0,
        methode:         r.methode  || null,
        close_type:      r.type_close || null,
        closed_by:       resolveId(r.closer ?? ''),
        set_by:          resolveId(r.setter ?? ''),
        source_type:     (['webi', 'vsl'].includes(r.source?.toLowerCase())
                           ? r.source.toLowerCase() : null) as 'webi' | 'vsl' | null,
        notes:           r.notes || null,
        month,
        year,
        created_by:      userId,
      }
    })

  if (entries.length === 0) throw new Error('Aucune ligne valide trouvée')

  const CHUNK = 100
  const insertedEntries: { id: string; entry_date: string; client_name: string | null; montant_courant: number; collected: number; closed_by: string | null; set_by: string | null; month: number | null; year: number | null }[] = []

  for (let i = 0; i < entries.length; i += CHUNK) {
    const { data, error } = await db
      .from('cash_entries')
      .insert(entries.slice(i, i + CHUNK))
      .select('id, entry_date, client_name, montant_courant, collected, closed_by, set_by, month, year')
    if (error) throw new Error(error.message)
    if (data) insertedEntries.push(...data)
  }

  // Create paye_entries for all inserted deals that have a collected amount
  const payeRows = insertedEntries
    .filter(e => e.collected > 0 && (e.closed_by || e.set_by))
    .map(e => ({
      cash_entry_id:     e.id,
      period_label:      periodLabel(e.entry_date),
      month:             e.month,
      year:              e.year,
      client_name:       e.client_name ?? 'Client',
      closer_id:         e.closed_by,
      setter_id:         e.set_by,
      montant:           e.montant_courant,
      commission:        Math.round(e.collected * TAUX_CLOSER * 100) / 100,
      commission_setter: Math.round(e.collected * TAUX_SETTER * 100) / 100,
      statut:            'En attente',
      created_by:        userId,
    }))

  if (payeRows.length > 0) {
    for (let i = 0; i < payeRows.length; i += CHUNK) {
      const { error } = await db.from('paye_entries').insert(payeRows.slice(i, i + CHUNK))
      if (error) throw new Error(error.message)
    }
  }

  revalidatePath('/cash')
  revalidatePath('/payes')
  return { count: entries.length }
}

export interface RecurringDealRow {
  originalDate:    string   // YYYY-MM-DD — used for day-of-month in occurrences
  client:          string
  montant:         string   // monthly installment amount
  collecte:        string   // amount actually collected in the import month
  methode:         string
  closer:          string
  setter:          string
  notes:           string
  versementsTotal?: number  // explicit count; if absent, inferred from montant
}

export async function importerRecurringDeals(
  rows: RecurringDealRow[],
  collectYear: number,
  collectMonth: number,
  forceCreate = false,
) {
  const { userId } = await requireRole(['admin', 'csm', 'head_csm'])
  const db = createAdminClient()

  const { data: profiles } = await db.from('profiles').select('id, full_name')
  const nameToId = new Map((profiles ?? []).map(p => [p.full_name?.toLowerCase().trim(), p.id]))
  const firstNameToId = new Map((profiles ?? []).map(p => [p.full_name?.split(' ')[0]?.toLowerCase().trim(), p.id]))
  const resolveId = (name: string) => {
    if (!name) return null
    const key = name.toLowerCase().trim()
    return nameToId.get(key) ?? firstNameToId.get(key) ?? null
  }

  // Fall back to current month if caller didn't provide valid values
  const { year: _cy, month: _cm } = nowQC()
  const cy = collectYear  || _cy
  const cm = collectMonth || _cm

  let created = 0
  let updated = 0

  for (const r of rows) {
    if (!r.client) continue
    const montant  = Number(r.montant)  || 0
    const collecte = Number(r.collecte) || 0

    // Check if a deal for this client already exists (e.g. from a prior month's import)
    const existingDealResult = forceCreate ? null : await db
      .from('recurring_deals')
      .select('id, versements_total')
      .ilike('client_name', r.client)
      .maybeSingle()
    const existingDeal = existingDealResult?.data ?? null

    if (existingDeal) {
      // Deal exists — add the collect-month occurrence if not already there
      const { data: existingOcc } = await db
        .from('recurring_occurrences')
        .select('id')
        .eq('recurring_deal_id', existingDeal.id)
        .eq('mois', cm)
        .eq('annee', cy)
        .maybeSingle()

      if (!existingOcc) {
        const { data: cashEntry } = await db
          .from('cash_entries')
          .select('id')
          .ilike('client_name', r.client)
          .eq('year', cy)
          .eq('month', cm)
          .limit(1)
          .maybeSingle()

        await db.from('recurring_occurrences').insert({
          recurring_deal_id: existingDeal.id,
          mois:              cm,
          annee:             cy,
          date_attendue:     r.originalDate,
          montant_attendu:   montant,
          recu:              collecte > 0,
          montant_recu:      collecte > 0 ? collecte : null,
          date_recue:        collecte > 0 ? r.originalDate : null,
          cash_entry_id:     cashEntry?.id ?? null,
        })

        // Auto-deactivate if all versements now received
        if (existingDeal.versements_total) {
          const { data: allOccs } = await allRows(db
            .from('recurring_occurrences')
            .select('recu')
            .eq('recurring_deal_id', existingDeal.id))
          if (allOccs && allOccs.length >= existingDeal.versements_total && allOccs.every(o => o.recu)) {
            await db.from('recurring_deals').update({ actif: false }).eq('id', existingDeal.id)
          }
        }
      }

      updated++
      continue
    }

    // No existing deal — first import for this client, create deal + occurrences
    const inferred = montant > 0 ? Math.round(4000 / montant) : 2
    const versementsTotal = r.versementsTotal ?? ((inferred === 2 || inferred === 3) ? inferred : 2)

    const { data: deal, error } = await db
      .from('recurring_deals')
      .insert({
        client_name:      r.client,
        closer_id:        resolveId(r.closer),
        setter_id:        resolveId(r.setter),
        montant_mensuel:  montant,
        date_debut:       r.originalDate,
        versements_total: versementsTotal,
        notes:            r.notes || null,
        created_by:       userId,
      })
      .select('id')
      .single()

    if (error || !deal) continue

    // Generate occurrences up to and including the collect month
    const start = new Date(r.originalDate + 'T00:00:00')
    const baseDay = start.getDate()
    const occs: object[] = []
    let collectMonthDateAttendue = ''

    for (let i = 0; i < versementsTotal; i++) {
      const d = new Date(start)
      d.setDate(1)
      d.setMonth(d.getMonth() + i)
      const ld = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
      d.setDate(Math.min(baseDay, ld))

      const occMois  = d.getMonth() + 1
      const occAnnee = d.getFullYear()
      const dateAttendue = d.toISOString().split('T')[0]

      const isBeforeCollect = occAnnee < cy || (occAnnee === cy && occMois < cm)
      const isCollectMonth  = occAnnee === cy && occMois === cm

      if (!isBeforeCollect && !isCollectMonth) continue
      if (isCollectMonth) collectMonthDateAttendue = dateAttendue

      occs.push({
        recurring_deal_id: deal.id,
        mois:              occMois,
        annee:             occAnnee,
        date_attendue:     dateAttendue,
        montant_attendu:   montant,
        recu:        isBeforeCollect || (isCollectMonth && collecte > 0),
        montant_recu: isBeforeCollect ? montant : (isCollectMonth && collecte > 0 ? collecte : null),
        date_recue:   isBeforeCollect ? dateAttendue : (isCollectMonth && collecte > 0 ? dateAttendue : null),
      })
    }

    const { error: occErr } = await db.from('recurring_occurrences').insert(occs)
    if (occErr) continue

    // Link the collect-month occurrence to the existing cash_entry
    if (collecte > 0 && collectMonthDateAttendue) {
      const { data: cashEntry } = await db
        .from('cash_entries')
        .select('id')
        .ilike('client_name', r.client)
        .eq('year', cy)
        .eq('month', cm)
        .limit(1)
        .maybeSingle()

      if (cashEntry) {
        await db.from('recurring_occurrences')
          .update({ cash_entry_id: cashEntry.id })
          .eq('recurring_deal_id', deal.id)
          .eq('mois', cm)
          .eq('annee', cy)
      }
    }

    created++
  }

  revalidatePath('/recurrents')
  revalidatePath('/cash')
  return { count: created + updated, created, updated }
}

export async function importerWeeklyPerfs(rows: PerfImportRow[]) {
  const { userId } = await requireRole(['admin', 'csm', 'head_csm'])
  const db = createAdminClient()

  const perfs = rows
    .filter(r => r.annee && r.semaine && r.source)
    .map(r => {
      const week_number = Number(r.semaine)
      const quarter     = r.trimestre ? Number(r.trimestre) : Math.min(4, Math.ceil(week_number / 13))
      return {
      year:         Number(r.annee),
      quarter,
      week_number,
      source_type:  r.source.toLowerCase() as 'webi' | 'vsl',
      budget:       Number(r.budget)        || 0,
      leads:        Number(r.leads)         || 0,
      webinar_att:  Number(r.presentes_webi)|| 0,
      booked:       Number(r.bookes)        || 0,
      showed:       Number(r.shows)         || 0,
      closed:       Number(r.closes)        || 0,
      revenue:      Number(r.revenue)       || 0,
      cash_collect: Number(r.cash_collect)  || 0,
      notes:        r.notes || null,
      created_by:   userId,
    }
    })

  if (perfs.length === 0) throw new Error('Aucune ligne valide trouvée')

  const { error } = await db
    .from('weekly_perf')
    .upsert(perfs, { onConflict: 'year,quarter,week_number,source_type' })
  if (error) throw new Error(error.message)

  revalidatePath('/cash')
  return { count: perfs.length }
}
