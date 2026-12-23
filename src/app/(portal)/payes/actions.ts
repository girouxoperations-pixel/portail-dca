'use server'

import { revalidatePath } from 'next/cache'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { allRows } from '@/lib/supabase/fetchAll'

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

// ── Actions ──────────────────────────────────────────────────────────

export async function creerPaye(formData: FormData) {
  const { userId } = await requireRole(['admin'])
  const db = createAdminClient()

  const { error } = await db.from('paye_entries').insert({
    period_label:      formData.get('period_label') as string,
    month:             Number(formData.get('month')),
    year:              Number(formData.get('year')),
    client_name:       formData.get('client_name') as string,
    closer_id:         (formData.get('closer_id') as string) || null,
    setter_id:         (formData.get('setter_id') as string) || null,
    montant:           Number(formData.get('montant')),
    commission:        Number(formData.get('commission')),
    commission_setter: Number(formData.get('commission_setter')),
    statut:            formData.get('statut') as string,
    notes:             (formData.get('notes') as string) || null,
    created_by:        userId,
  })

  if (error) throw new Error(error.message)
  revalidatePath('/payes')
}

export async function basculerStatut(id: string, statutActuel: string) {
  await requireRole(['admin', 'csm'])
  const db = createAdminClient()

  const { error } = await db
    .from('paye_entries')
    .update({ statut: statutActuel === 'Payé' ? 'En attente' : 'Payé' })
    .eq('id', id)

  if (error) throw new Error(error.message)
  revalidatePath('/payes')
}

export async function supprimerPaye(id: string) {
  await requireRole(['admin', 'head_csm'])
  const db = createAdminClient()

  const { error } = await db.from('paye_entries').delete().eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/payes')
}

export async function supprimerCommissionCsm(id: string) {
  await requireRole(['admin', 'head_csm'])
  const db = createAdminClient()

  const { error } = await db.from('csm_commissions').delete().eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/payes')
}

export async function modifierPaye(id: string, data: {
  client_name?:       string
  commission?:        number
  commission_setter?: number
  montant?:           number
  notes?:             string | null
}) {
  await requireRole(['admin', 'csm'])
  const db = createAdminClient()

  const { error } = await db.from('paye_entries').update(data).eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/payes')
}

export async function approuverPeriode(periodLabel: string) {
  await requireRole(['admin', 'csm'])
  const db = createAdminClient()

  const { error } = await db
    .from('paye_entries')
    .update({ statut: 'Payé' })
    .eq('period_label', periodLabel)
    .eq('statut', 'En attente')

  if (error) throw new Error(error.message)
  revalidatePath('/payes')
}

export async function approuverPayesBatch(ids: string[]) {
  await requireRole(['admin', 'csm'])
  const db = createAdminClient()

  const { error } = await db
    .from('paye_entries')
    .update({ statut: 'Payé' })
    .in('id', ids)

  if (error) throw new Error(error.message)
  revalidatePath('/payes')
}

export async function ajouterBonusPeriode(
  items: Array<{ uid: string; role: 'closer' | 'setter'; bonus: number; seuil: number }>,
  period: { label: string; month: number; year: number },
): Promise<{ inserted: number; skipped: number }> {
  const { userId } = await requireRole(['admin'])
  if (items.length === 0) return { inserted: 0, skipped: 0 }

  const db = createAdminClient()

  // Find existing bonus entries for this period to prevent duplicates
  const { data: existing } = await allRows(db
    .from('paye_entries')
    .select('closer_id, setter_id')
    .eq('period_label', period.label)
    .ilike('notes', '%Bonus palier%'))

  const existingClosers = new Set((existing ?? []).map(e => e.closer_id).filter(Boolean) as string[])
  const existingSetters = new Set((existing ?? []).map(e => e.setter_id).filter(Boolean) as string[])

  const toInsert = items.filter(i =>
    i.role === 'closer' ? !existingClosers.has(i.uid) : !existingSetters.has(i.uid)
  )

  if (toInsert.length === 0) return { inserted: 0, skipped: items.length }

  const { error } = await db.from('paye_entries').insert(
    toInsert.map(i => ({
      period_label:      period.label,
      month:             period.month,
      year:              period.year,
      client_name:       `— Bonus palier ${i.seuil.toLocaleString('fr-FR')} $ —`,
      closer_id:         i.role === 'closer' ? i.uid : null,
      setter_id:         i.role === 'setter' ? i.uid : null,
      montant:           i.bonus,
      commission:        i.role === 'closer' ? i.bonus : 0,
      commission_setter: i.role === 'setter' ? i.bonus : 0,
      statut:            'En attente',
      notes:             `Bonus palier ${i.seuil.toLocaleString('fr-FR')} $`,
      created_by:        userId,
    }))
  )

  if (error) throw new Error(error.message)
  revalidatePath('/payes')
  return { inserted: toInsert.length, skipped: items.length - toInsert.length }
}

export async function ajouterBonusManuel(data: {
  personId:    string
  role:        'closer' | 'setter'
  periodLabel: string
  month:       number
  year:        number
  montant:     number
  label:       string
}) {
  const { userId } = await requireRole(['admin'])
  const db = createAdminClient()
  const isCloser = data.role === 'closer'

  const { error } = await db.from('paye_entries').insert({
    period_label:      data.periodLabel,
    month:             data.month,
    year:              data.year,
    client_name:       data.label.trim() || '— Bonus —',
    closer_id:         isCloser ? data.personId : null,
    setter_id:         isCloser ? null : data.personId,
    montant:           data.montant,
    commission:        isCloser ? data.montant : 0,
    commission_setter: isCloser ? 0 : data.montant,
    statut:            'En attente',
    notes:             `Bonus — ${data.label.trim() || 'Manuel'}`,
    created_by:        userId,
  })

  if (error) throw new Error(error.message)
  revalidatePath('/payes')
}

export async function renverserRemboursement(id: string, restaurerStatut: boolean) {
  await requireRole(['admin'])
  const db = createAdminClient()

  const { data: entry } = await db
    .from('paye_entries')
    .select('client_name, montant')
    .eq('id', id)
    .single()

  if (!entry) throw new Error('Remboursement introuvable')

  const { error } = await db.from('paye_entries').delete().eq('id', id)
  if (error) throw new Error(error.message)

  // Toujours restaurer le cash collect — ajouter le montant remboursé au collected
  const montantRembourse = Math.abs(entry.montant)
  const clientName = entry.client_name.trim()

  const { data: cashEntries } = await allRows(db
    .from('cash_entries')
    .select('id, collected, is_refunded')
    .ilike('client_name', clientName))

  for (const ce of cashEntries ?? []) {
    const newCollected = Math.round(((ce.collected ?? 0) + montantRembourse) * 100) / 100
    await db.from('cash_entries').update({
      collected:   newCollected,
      is_refunded: false,
    }).eq('id', ce.id)
  }

  if (restaurerStatut) {
    await Promise.all([
      db.from('csm_clients').update({ status: 'active' }).ilike('name', clientName),
      db.from('cm_followups').update({ status: 'active' }).ilike('client_name', clientName),
    ])
    revalidatePath('/csm')
    revalidatePath('/cm')
  }

  revalidatePath('/cash')
  revalidatePath('/cashcollect')
  revalidatePath('/payes')
}

export async function creerRemboursement(data: {
  clientName:    string
  closerId:      string | null
  setterId:      string | null
  montantRefund: number
  commCloser:    number
  commSetter:    number
  periodLabel:   string
  month:         number
  year:          number
  propagate:     boolean
}) {
  const { userId } = await requireRole(['admin'])
  const db = createAdminClient()

  const { error } = await db.from('paye_entries').insert({
    period_label:      data.periodLabel,
    month:             data.month,
    year:              data.year,
    client_name:       data.clientName,
    closer_id:         data.closerId,
    setter_id:         data.setterId,
    montant:           -data.montantRefund,
    commission:        -data.commCloser,
    commission_setter: -data.commSetter,
    statut:            'En attente',
    notes:             'Remboursement',
    created_by:        userId,
  })
  if (error) throw new Error(error.message)

  if (data.propagate) {
    const { data: csmClient } = await db
      .from('csm_clients')
      .select('id, cash_entry_id')
      .ilike('name', data.clientName.trim())
      .maybeSingle()

    if (csmClient) {
      await db.from('csm_clients').update({ status: 'refund' }).eq('id', csmClient.id)
      await db.from('cm_followups').update({ status: 'remboursee' }).eq('csm_client_id', csmClient.id)
      if (csmClient.cash_entry_id) {
        // Partial refund: reduce collected instead of marking fully refunded
        const { data: cashEntry } = await db
          .from('cash_entries')
          .select('collected')
          .eq('id', csmClient.cash_entry_id)
          .single()
        const originalCollected = cashEntry?.collected ?? 0
        const newCollected = Math.max(0, Math.round((originalCollected - data.montantRefund) * 100) / 100)
        if (newCollected === 0) {
          await db.from('cash_entries').update({ is_refunded: true, collected: 0 }).eq('id', csmClient.cash_entry_id)
        } else {
          await db.from('cash_entries').update({ collected: newCollected, notes: '[REMB_PARTIEL]' }).eq('id', csmClient.cash_entry_id)
        }
      }
    } else {
      // Name-match path: reduce collected per entry
      const { data: cashEntries } = await allRows(db
        .from('cash_entries')
        .select('id, collected')
        .ilike('client_name', data.clientName.trim())
        .eq('is_refunded', false))
      let remaining = data.montantRefund
      for (const entry of cashEntries ?? []) {
        if (remaining <= 0) break
        const deduct = Math.min(entry.collected ?? 0, remaining)
        const newCollected = Math.round(((entry.collected ?? 0) - deduct) * 100) / 100
        remaining = Math.round((remaining - deduct) * 100) / 100
        if (newCollected === 0) {
          await db.from('cash_entries').update({ is_refunded: true, collected: 0 }).eq('id', entry.id)
        } else {
          await db.from('cash_entries').update({ collected: newCollected, notes: '[REMB_PARTIEL]' }).eq('id', entry.id)
        }
      }
      await Promise.all([
        db.from('csm_clients').update({ status: 'refund' }).ilike('name', data.clientName.trim()),
        db.from('cm_followups').update({ status: 'remboursee' }).ilike('client_name', data.clientName.trim()),
      ])
    }

    revalidatePath('/csm')
    revalidatePath('/cm')
    revalidatePath('/cash')
    revalidatePath('/cashcollect')
  }

  revalidatePath('/payes')
}

export async function assignerMVP(
  personId: string,
  personRole: string,
  periodLabel: string,
  month: number,
  year: number,
) {
  const { userId } = await requireRole(['admin'])
  const db = createAdminClient()
  const isCloser = personRole === 'closer'

  const { error } = await db.from('paye_entries').insert({
    period_label:      periodLabel,
    month,
    year,
    client_name:       '— MVP du mois —',
    closer_id:         isCloser ? personId : null,
    setter_id:         isCloser ? null : personId,
    montant:           500,
    commission:        isCloser ? 500 : 0,
    commission_setter: isCloser ? 0 : 500,
    statut:            'En attente',
    notes:             'Bonus MVP du mois (500 $)',
    created_by:        userId,
  })

  if (error) throw new Error(error.message)
  revalidatePath('/payes')
}

// ── CSM commissions ──────────────────────────────────────────────────

export async function payerCommissionCsm(commissionId: string) {
  await requireRole(['admin'])
  const db = createAdminClient()
  const { error } = await db.from('csm_commissions')
    .update({ paid: true, paid_at: new Date().toISOString() })
    .eq('id', commissionId)
  if (error) throw new Error(error.message)
  revalidatePath('/payes')
}

export async function definirObjectifCsm(
  csmId: string,
  year: number,
  month: number,
  targetCertSetter: number,
  targetPlacement: number,
  targetCertCloser: number,
  targetUpsell: number = 0,
) {
  await requireRole(['admin', 'csm'])
  const db = createAdminClient()
  const { error } = await db.from('user_goals').upsert(
    {
      user_id:            csmId,
      year,
      month,
      target_cert_setter: targetCertSetter,
      target_placement:   targetPlacement,
      target_cert_closer: targetCertCloser,
      target_upsell:      targetUpsell,
    },
    { onConflict: 'user_id,year,month' },
  )
  if (error) throw new Error(error.message)
  revalidatePath('/csm')
}

// ── Refonte : paie confirmée par période et plans de rémunération ─────

async function adminId() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  const { data: p } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [p?.role, ...((p?.roles ?? []) as string[])]
  if (!roles.includes('admin') && !roles.includes('head_csm')) throw new Error('Réservé aux admins')
  return user.id
}

/** Confirme la paie d'une période : enregistre les overrides, marque tout payé et verrouille la période. */
export async function confirmerPaie(label: string, debut: string, fin: string, overrides: { userId: string; role: string; montant: number; pct: number }[], total: number, nbPersonnes: number) {
  const etape = await etapePaie()
  if (!etape.approuve) throw new Error('La paie est confirmée par les fondatrices')
  const moi = etape.id
  const db = createAdminClient()
  const { data: deja } = await db.from('paies').select('statut').eq('period_label', label).maybeSingle()
  if (deja?.statut === 'payee') throw new Error('Cette paie est déjà confirmée')
  const { count } = await db.from('paie_validations').select('user_id', { count: 'exact', head: true }).eq('period_label', label).not('approuve_le', 'is', null)
  if ((count ?? 0) < nbPersonnes) throw new Error('Tous les relevés doivent être vérifiés et approuvés avant de confirmer')
  const [an, mois] = [Number(debut.slice(0, 4)), Number(debut.slice(5, 7))]
  const lignes = overrides.filter(o => o.montant > 0).map(o => ({
    period_label: label, month: mois, year: an, client_name: `Override ${Math.round(o.pct * 1000) / 10} % du cash collecté`,
    closer_id: o.role === 'closer' ? o.userId : null, setter_id: o.role === 'closer' ? null : o.userId,
    csm_id: o.role === 'closer' || o.role === 'setter' ? null : o.userId,
    montant: 0, commission: o.role === 'closer' ? o.montant : 0, commission_setter: o.role === 'closer' ? 0 : o.montant,
    statut: 'Payé', notes: 'Bonus — Override', created_by: moi,
  }))
  if (lignes.length) { const { error } = await db.from('paye_entries').insert(lignes); if (error) throw new Error(error.message) }
  const { error: e1 } = await db.from('paye_entries').update({ statut: 'Payé' }).eq('period_label', label)
  if (e1) throw new Error(e1.message)
  await db.from('csm_commissions').update({ paid: true, paid_at: new Date().toISOString() }).eq('paid', false).gte('created_at', debut).lte('created_at', fin + 'T23:59:59')
  const { error: e2 } = await db.from('paies').upsert({ period_label: label, debut, fin, statut: 'payee', total, confirme_le: new Date().toISOString(), confirme_par: moi }, { onConflict: 'period_label' })
  if (e2) throw new Error(e2.message)
  revalidatePath('/payes')
}

/** Ajoute ou modifie une ligne de plan (une date d'effet par changement). */
export async function enregistrerPlan(plan: { user_id: string; debut: string; salaire: number; payroll: boolean; taux_closer: number; taux_setter: number; override_pct: number; note: string }) {
  await adminId()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(plan.debut)) throw new Error('Date invalide')
  const borne = (x: number, max: number) => Math.min(max, Math.max(0, Number(x) || 0))
  const { error } = await createAdminClient().from('plans_remuneration').upsert({
    user_id: plan.user_id, debut: plan.debut, salaire: borne(plan.salaire, 100000), payroll: !!plan.payroll,
    taux_closer: borne(plan.taux_closer, 1), taux_setter: borne(plan.taux_setter, 1), override_pct: borne(plan.override_pct, 0.2),
    note: plan.note?.trim() || null, maj: new Date().toISOString(),
  }, { onConflict: 'user_id,debut' })
  if (error) throw new Error(error.message)
  revalidatePath('/payes')
}

export async function supprimerPlan(id: string) {
  await adminId()
  const { error } = await createAdminClient().from('plans_remuneration').delete().eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/payes')
}

// ── Vérification (Jacinthe) puis approbation (fondatrices) ────────────

async function etapePaie() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  const { data: p } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  return { id: user.id, verifie: p?.role === 'head_csm', approuve: p?.role === 'admin' }
}

/** Étape 1 : la gestionnaire vérifie le relevé d'une personne (au total affiché). */
export async function verifierReleve(label: string, userId: string, total: number, oui: boolean) {
  const moi = await etapePaie()
  if (!moi.verifie) throw new Error('La vérification est faite par la gestionnaire')
  const { error } = await createAdminClient().from('paie_validations').upsert(
    oui ? { period_label: label, user_id: userId, total_valide: total, valide_par: moi.id, valide_le: new Date().toISOString() }
        : { period_label: label, user_id: userId, total_valide: null, valide_par: null, valide_le: null, total_approuve: null, approuve_par: null, approuve_le: null },
    { onConflict: 'period_label,user_id' })
  if (error) throw new Error(error.message)
  revalidatePath('/payes')
}

/** Étape 2 : les fondatrices approuvent un relevé déjà vérifié. */
export async function approuverReleve(label: string, userId: string, total: number, oui: boolean) {
  const moi = await etapePaie()
  if (!moi.approuve) throw new Error('L\'approbation est faite par les fondatrices')
  const db = createAdminClient()
  if (oui) {
    const { data: v } = await db.from('paie_validations').select('valide_le, total_valide').eq('period_label', label).eq('user_id', userId).maybeSingle()
    if (!v?.valide_le || Math.abs(Number(v.total_valide) - total) >= 0.01) throw new Error('Ce relevé doit d\'abord être vérifié par Jacinthe')
  }
  const { error } = await db.from('paie_validations').update(
    oui ? { total_approuve: total, approuve_par: moi.id, approuve_le: new Date().toISOString() } : { total_approuve: null, approuve_par: null, approuve_le: null })
    .eq('period_label', label).eq('user_id', userId)
  if (error) throw new Error(error.message)
  revalidatePath('/payes')
}
