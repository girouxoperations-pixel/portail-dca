'use server'

import { revalidatePath } from 'next/cache'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { currentPeriode }    from '@/lib/payroll'
import { dateQC, todayQC }   from '@/lib/dates'
import { allRows } from '@/lib/supabase/fetchAll'

async function requireAdminOrCsm() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifié')

  const { data: profil } = await supabase
    .from('profiles').select('role').eq('id', user.id).single()

  if (!profil || !['admin', 'csm', 'head_csm'].includes(profil.role as string)) {
    throw new Error('Non autorisé')
  }
  return { userId: user.id, role: profil.role as string }
}

export async function ajouterDeal(data: {
  client_name:  string
  deal_date:    string | null
  montant:      number
  collected:    number
  methode:      string
  setter_name:  string
  closer_name:  string
  notes:        string
  versements?:  3 | 4
}) {
  const { userId } = await requireAdminOrCsm()
  const db = createAdminClient()

  const nVersements = data.versements ?? 3
  const commission_setter = Math.round(data.montant * 0.05 * 100) / 100
  const commission_closer = Math.round(data.montant * 0.10 * 100) / 100
  const moisAmount_s = Math.round((commission_setter / nVersements) * 100) / 100
  const moisAmount_c = Math.round((commission_closer / nVersements) * 100) / 100

  const { data: deal, error } = await db.from('alveo_deals').insert({
    client_name:      data.client_name.trim(),
    deal_date:        data.deal_date || null,
    montant:          data.montant,
    collected:        data.collected,
    methode:          data.methode || 'Financement',
    setter_name:      data.setter_name.trim() || null,
    closer_name:      data.closer_name.trim() || null,
    commission_setter,
    commission_closer,
    notes:            data.notes.trim() || null,
    statut:           'actif',
    created_by:       userId,
  }).select('id').single()

  if (error) throw new Error(error.message)

  const payments = []
  if (commission_setter > 0) {
    for (let m = 1; m <= nVersements; m++) {
      payments.push({
        deal_id:     deal.id,
        person_role: 'setter' as const,
        mois:        m,
        amount:      moisAmount_s,
        paid:        false,
      })
    }
  }
  if (commission_closer > 0) {
    for (let m = 1; m <= nVersements; m++) {
      payments.push({
        deal_id:     deal.id,
        person_role: 'closer' as const,
        mois:        m,
        amount:      moisAmount_c,
        paid:        false,
      })
    }
  }

  if (payments.length > 0) {
    const { error: pe } = await db.from('alveo_payments').insert(payments)
    if (pe) throw new Error(pe.message)
  }

  // Create CSM client record (dedup by name) so client appears in suivi CSM
  const { data: defaultCsm } = await db
    .from('profiles')
    .select('id')
    .ilike('full_name', 'Jacinthe%')
    .limit(1)
    .single()
  const clientName = data.client_name.trim()
  const enrollDate = data.deal_date || todayQC()
  const { data: existing } = await db
    .from('csm_clients')
    .select('id')
    .ilike('name', clientName)
    .limit(1)
    .single()
  if (!existing) {
    await db.from('csm_clients').insert({
      name:           clientName,
      enrollment_date: enrollDate,
      onboarding_date: enrollDate,
      payment_type:   'financement',
      csm_id:         defaultCsm?.id ?? null,
    })
  }

  revalidatePath('/alveo')
}

export async function modifierNoms(dealId: string, setterName: string, closerName: string) {
  await requireAdminOrCsm()
  const db = createAdminClient()

  const { data: deal } = await db.from('alveo_deals').select('montant').eq('id', dealId).single()
  if (!deal) throw new Error('Deal introuvable')

  const montant = deal.montant as number
  const commS = Math.round(montant * 0.05 * 100) / 100
  const commC = Math.round(montant * 0.10 * 100) / 100

  const { error } = await db.from('alveo_deals').update({
    setter_name:       setterName.trim() || null,
    closer_name:       closerName.trim() || null,
    commission_setter: setterName.trim() ? commS : 0,
    commission_closer: closerName.trim() ? commC : 0,
  }).eq('id', dealId)

  if (error) throw new Error(error.message)
  revalidatePath('/alveo')
}

export async function modifierMontant(dealId: string, montant: number) {
  await requireAdminOrCsm()
  const db = createAdminClient()
  const m = Math.round(Number(montant) * 100) / 100
  if (!(m > 0)) throw new Error('Montant invalide')

  const { data: deal } = await db.from('alveo_deals')
    .select('setter_name, closer_name, cash_entry_id').eq('id', dealId).single()
  if (!deal) throw new Error('Deal introuvable')
  if (deal.cash_entry_id) throw new Error('Ce deal est lié à Cash / Stats : modifie le montant là-bas')

  const commS = deal.setter_name ? Math.round(m * 0.05 * 100) / 100 : 0
  const commC = deal.closer_name ? Math.round(m * 0.10 * 100) / 100 : 0

  const { error } = await db.from('alveo_deals').update({
    montant: m, commission_setter: commS, commission_closer: commC,
  }).eq('id', dealId)
  if (error) throw new Error(error.message)

  // Les versements de commission non payés sont recalculés (le déjà payé ne bouge pas)
  const { data: pays } = await allRows(db.from('alveo_payments')
    .select('id, person_role, amount, paid').eq('deal_id', dealId))
  for (const role of ['setter', 'closer'] as const) {
    const liste = (pays ?? []).filter(p => p.person_role === role)
    const nonPayes = liste.filter(p => !p.paid)
    if (!nonPayes.length) continue
    const dejaPaye = liste.filter(p => p.paid).reduce((t, p) => t + Number(p.amount), 0)
    const reste = Math.max(0, (role === 'setter' ? commS : commC) - dejaPaye)
    const part = Math.round((reste / nonPayes.length) * 100) / 100
    for (const [i, p] of nonPayes.entries()) {
      // Le dernier versement absorbe l'écart d'arrondi
      const amount = i === nonPayes.length - 1
        ? Math.round((reste - part * (nonPayes.length - 1)) * 100) / 100
        : part
      await db.from('alveo_payments').update({ amount }).eq('id', p.id)
    }
  }

  revalidatePath('/alveo')
  revalidatePath('/payes')
}

export async function modifierCollected(dealId: string, collected: number) {
  await requireAdminOrCsm()
  const db = createAdminClient()

  const { error } = await db
    .from('alveo_deals')
    .update({ collected })
    .eq('id', dealId)

  if (error) throw new Error(error.message)
  revalidatePath('/alveo')
}

export async function togglePaiement(paymentId: string, paid: boolean) {
  const { userId } = await requireAdminOrCsm()
  const db = createAdminClient()

  // Fetch payment + deal details before updating
  const { data: payment } = await db
    .from('alveo_payments')
    .select('*, alveo_deals(*)')
    .eq('id', paymentId)
    .single()

  if (!payment) throw new Error('Paiement introuvable')
  const deal = payment.alveo_deals as Record<string, unknown>

  const { error } = await db
    .from('alveo_payments')
    .update({
      paid,
      paid_at: paid ? new Date().toISOString() : null,
      paid_by: paid ? userId : null,
    })
    .eq('id', paymentId)

  if (error) throw new Error(error.message)

  if (paid) {
    // Determine current payroll period
    const periode = currentPeriode(dateQC())

    // Try to match person name to a profile (by first name)
    const personName = (payment.person_role === 'setter'
      ? (deal.setter_name as string)
      : (deal.closer_name as string)) ?? ''

    const { data: profiles } = await db
      .from('profiles')
      .select('id, full_name')

    const needle = personName.toLowerCase().trim()
    const firstName = needle.split(/[\s\-–]/)[0]
    const matched = (profiles ?? []).find(p => {
      const hay = (p.full_name ?? '').toLowerCase().trim()
      return hay === needle || hay.startsWith(firstName + ' ')
    })

    const isCloser = payment.person_role === 'closer'

    await db.from('paye_entries').insert({
      period_label:      periode.label,
      month:             periode.month,
      year:              periode.year,
      client_name:       `${deal.client_name as string} — Alveo M${payment.mois as number}`,
      closer_id:         isCloser ? (matched?.id ?? null) : null,
      setter_id:         !isCloser ? (matched?.id ?? null) : null,
      montant:           deal.montant as number,
      commission:        isCloser ? (payment.amount as number) : 0,
      commission_setter: !isCloser ? (payment.amount as number) : 0,
      statut:            'Payé',
      notes:             `Alveo|${paymentId}`,
      created_by:        userId,
    })
  } else {
    // Remove the auto-created paye_entry when unmarking
    await db.from('paye_entries')
      .delete()
      .like('notes', `Alveo|${paymentId}`)
  }

  revalidatePath('/alveo')
  revalidatePath('/payes')
}

export async function toggleRoleComplet(dealId: string, role: 'setter' | 'closer', pay: boolean) {
  const { userId } = await requireAdminOrCsm()
  const db = createAdminClient()

  const { data: deal } = await db.from('alveo_deals').select('*').eq('id', dealId).single()
  if (!deal) throw new Error('Deal introuvable')

  const { data: payments } = await allRows(db
    .from('alveo_payments')
    .select('id, amount')
    .eq('deal_id', dealId)
    .eq('person_role', role))

  if (pay) {
    // Marquer tous les paiements comme payés
    if (payments && payments.length > 0) {
      await db.from('alveo_payments')
        .update({ paid: true, paid_at: new Date().toISOString(), paid_by: userId })
        .eq('deal_id', dealId)
        .eq('person_role', role)

      // Supprimer les paye_entries individuelles déjà créées (anciens M1/M2/M3)
      for (const p of payments) {
        await db.from('paye_entries').delete().like('notes', `Alveo|${p.id}`)
      }
    }

    // Supprimer une éventuelle paye_entry groupée existante avant de recréer
    await db.from('paye_entries').delete().like('notes', `Alveo|${dealId}|${role}`)

    // Résoudre le profil par nom complet puis prénom
    const personName = role === 'setter' ? (deal.setter_name ?? '') : (deal.closer_name ?? '')
    const { data: profiles } = await db.from('profiles').select('id, full_name')
    const needle2 = personName.toLowerCase().trim()
    const firstName2 = needle2.split(/[\s\-–]/)[0]
    const matched = (profiles ?? []).find(p => {
      const hay = (p.full_name ?? '').toLowerCase().trim()
      return hay === needle2 || hay.startsWith(firstName2 + ' ')
    })

    const periode      = currentPeriode(dateQC())
    const fullComm     = role === 'closer' ? (deal.commission_closer as number) : (deal.commission_setter as number)
    const isCloser     = role === 'closer'

    await db.from('paye_entries').insert({
      period_label:      periode.label,
      month:             periode.month,
      year:              periode.year,
      client_name:       `${deal.client_name as string} — Alveo`,
      closer_id:         isCloser  ? (matched?.id ?? null) : null,
      setter_id:         !isCloser ? (matched?.id ?? null) : null,
      montant:           deal.montant as number,
      commission:        isCloser  ? fullComm : 0,
      commission_setter: !isCloser ? fullComm : 0,
      statut:            'Payé',
      notes:             `Alveo|${dealId}|${role}`,
      created_by:        userId,
    })
  } else {
    // Démarquer tous les paiements
    if (payments && payments.length > 0) {
      await db.from('alveo_payments')
        .update({ paid: false, paid_at: null, paid_by: null })
        .eq('deal_id', dealId)
        .eq('person_role', role)

      // Supprimer les paye_entries individuelles
      for (const p of payments) {
        await db.from('paye_entries').delete().like('notes', `Alveo|${p.id}`)
      }
    }
    // Supprimer la paye_entry groupée
    await db.from('paye_entries').delete().like('notes', `Alveo|${dealId}|${role}`)
  }

  revalidatePath('/alveo')
  revalidatePath('/payes')
}

export async function rembourserDeal(dealId: string, montantRembourse: number, closerId: string | null, setterId: string | null) {
  const { userId } = await requireAdminOrCsm()
  const db = createAdminClient()

  const { data: deal } = await db.from('alveo_deals').select('client_name').eq('id', dealId).single()
  if (!deal) throw new Error('Deal introuvable')

  const deductCloser = Math.round(montantRembourse * 0.10 * 100) / 100
  const deductSetter = Math.round(montantRembourse * 0.05 * 100) / 100
  const periode = currentPeriode(dateQC())

  if (deductCloser > 0 && closerId) {
    await db.from('paye_entries').insert({
      period_label:      periode.label,
      month:             periode.month,
      year:              periode.year,
      client_name:       `${deal.client_name as string} — Alveo (Remboursement)`,
      closer_id:         closerId,
      setter_id:         null,
      montant:           montantRembourse,
      commission:        -deductCloser,
      commission_setter: 0,
      statut:            'Remboursement',
      notes:             `Remboursement Alveo|${dealId}|closer`,
      created_by:        userId,
    })
  }
  if (deductSetter > 0 && setterId) {
    await db.from('paye_entries').insert({
      period_label:      periode.label,
      month:             periode.month,
      year:              periode.year,
      client_name:       `${deal.client_name as string} — Alveo (Remboursement)`,
      closer_id:         null,
      setter_id:         setterId,
      montant:           montantRembourse,
      commission:        0,
      commission_setter: -deductSetter,
      statut:            'Remboursement',
      notes:             `Remboursement Alveo|${dealId}|setter`,
      created_by:        userId,
    })
  }

  await db.from('alveo_deals').update({ statut: 'remboursé' }).eq('id', dealId)

  revalidatePath('/alveo')
  revalidatePath('/payes')
}

export async function renverserRemboursementAlveo(dealId: string) {
  await requireAdminOrCsm()
  const db = createAdminClient()

  // Supprimer les paye_entries négatives créées par le remboursement
  await db.from('paye_entries')
    .delete()
    .like('notes', `Remboursement Alveo|${dealId}%`)

  // Remettre le deal à actif
  await db.from('alveo_deals').update({ statut: 'actif' }).eq('id', dealId)

  revalidatePath('/alveo')
  revalidatePath('/payes')
}

export async function annulerDeal(dealId: string) {
  await requireAdminOrCsm()
  const db = createAdminClient()

  const { error } = await db
    .from('alveo_deals')
    .update({ statut: 'annulé' })
    .eq('id', dealId)

  if (error) throw new Error(error.message)
  revalidatePath('/alveo')
}

export async function toggleFondsCollectes(dealId: string, value: boolean) {
  await requireAdminOrCsm()
  const db = createAdminClient()

  const { error } = await db.from('alveo_deals').update({ fonds_collectes: value }).eq('id', dealId)
  if (error) throw new Error(error.message)
  revalidatePath('/alveo')
}

export async function toggleEnCollection(dealId: string, value: boolean) {
  await requireAdminOrCsm()
  const db = createAdminClient()

  const { error } = await db.from('alveo_deals').update({ en_collection: value }).eq('id', dealId)
  if (error) throw new Error(error.message)
  revalidatePath('/alveo')
}

export async function supprimerDeal(dealId: string) {
  await requireAdminOrCsm()
  const db = createAdminClient()

  const { error } = await db.from('alveo_deals').delete().eq('id', dealId)
  if (error) throw new Error(error.message)
  revalidatePath('/alveo')
}

// ── Créances ──────────────────────────────────────────────────────────

export async function ajouterCreance(data: {
  client_name:       string
  contenu_consomme:  number
  capital_paye:      number
  csm_id:            string | null
  notes:             string
}) {
  await requireAdminOrCsm()
  const db = createAdminClient()
  const { error } = await db.from('alveo_creances').insert({
    client_name:      data.client_name.trim(),
    contenu_consomme: data.contenu_consomme,
    capital_paye:     data.capital_paye,
    csm_id:           data.csm_id || null,
    notes:            data.notes.trim() || null,
    status:           'actif',
  })
  if (error) throw new Error(error.message)
  revalidatePath('/alveo')
}

export async function modifierCreance(id: string, data: {
  client_name:       string
  contenu_consomme:  number
  capital_paye:      number
  csm_id:            string | null
  notes:             string
  status:            string
}) {
  await requireAdminOrCsm()
  const db = createAdminClient()
  const { error } = await db.from('alveo_creances').update({
    client_name:      data.client_name.trim(),
    contenu_consomme: data.contenu_consomme,
    capital_paye:     data.capital_paye,
    csm_id:           data.csm_id || null,
    notes:            data.notes.trim() || null,
    status:           data.status,
  }).eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/alveo')
}

export async function supprimerCreance(id: string) {
  await requireAdminOrCsm()
  const db = createAdminClient()
  const { error } = await db.from('alveo_creances').delete().eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/alveo')
}

// ── Paiements sautés (dossiers de défaut) ─────────────────────────────

const ETAPE_PAR_ACTION: Record<string, string | null> = {
  relance: 'relancee', repondu: 'discussion', entente: 'entente', regle: 'regle',
  suspendu: 'suspendu', collection: 'collection', ferme: 'ferme', note: null, reouvert: 'avisee',
  capital: null, pourcentage: null, acces_retire: null, resiliation: 'discussion', md_envoyee: null, c6_envoye: null,
}
// Type d'événement inscrit dans l'historique pour chaque action
const EVT_PAR_ACTION: Record<string, string> = { md_envoyee: 'mise_en_demeure', c6_envoye: 'courriel' }

export async function actionDossierAlveo(dossierId: string, type: string, detail: string, ententeLe?: string | null, valeur?: number | null) {
  const { userId } = await requireAdminOrCsm()
  if (!(type in ETAPE_PAR_ACTION)) throw new Error('Action inconnue')
  const db = createAdminClient()
  const now = new Date().toISOString()

  const { data: dos, error: e0 } = await db.from('alveo_dossiers').select('id, alveo_deal_id').eq('id', dossierId).single()
  if (e0 || !dos) throw new Error(e0?.message ?? 'Dossier introuvable')

  const maj: Record<string, unknown> = { derniere_action: now }
  let texte = detail.trim()
  if (type === 'capital') {
    if (valeur == null || !(valeur >= 0)) throw new Error('Montant du capital invalide')
    Object.assign(maj, { capital_alveo: valeur, capital_confirme_le: now })
    texte = `Capital versé par Alveo confirmé : ${valeur.toFixed(2)} $` + (texte ? ` — ${texte}` : '')
  }
  if (type === 'pourcentage') {
    if (valeur == null || valeur < 0 || valeur > 100) throw new Error('Le % doit être entre 0 et 100')
    Object.assign(maj, { pct_formation: Math.round(valeur), pct_source: 'portail', pct_le: now })
    texte = `% de formation complété (Circle) : ${Math.round(valeur)} %` + (texte ? ` — ${texte}` : '')
  }
  if (type === 'acces_retire') { maj.acces_retire_le = now; texte = texte || "Accès retirés dans Circle" }
  if (type === 'resiliation') { maj.resiliation_le = now; texte = texte || "Elle veut résilier : courriel des deux options en préparation" }
  if (type === 'md_envoyee') { maj.md_envoyee_le = now; texte = texte || 'Mise en demeure envoyée' }
  if (type === 'c6_envoye') { maj.c6_envoye_le = now; texte = texte || 'Courriel des deux options envoyé' }

  const { error: e1 } = await db.from('alveo_dossier_evenements').insert({
    dossier_id: dossierId, type: EVT_PAR_ACTION[type] ?? type, detail: texte || null, source: 'portail', par: userId,
  })
  if (e1) throw new Error(e1.message)

  const etape = ETAPE_PAR_ACTION[type]
  if (etape) maj.etape = etape
  if (type === 'entente') maj.entente_le = ententeLe || null
  if (type === 'regle' || type === 'ferme') maj.ferme_le = now
  if (type === 'reouvert') { maj.ferme_le = null; maj.entente_le = null }
  if (type === 'repondu') maj.repondu_le = now
  if (type === 'note' && texte) maj.note = texte
  const { error: e2 } = await db.from('alveo_dossiers').update(maj).eq('id', dossierId)
  if (e2) throw new Error(e2.message)

  // Garde le calcul et le Tracker Alveo à jour
  if (['capital', 'pourcentage'].includes(type)) {
    const { data: c } = await db.rpc('calcul_alveo', { p_id: dossierId })
    if (c) await db.from('alveo_dossiers').update({ calcul: c }).eq('id', dossierId)
  }
  if (dos.alveo_deal_id && (type === 'collection' || type === 'regle')) {
    await db.from('alveo_deals').update({ en_collection: type === 'collection' }).eq('id', dos.alveo_deal_id)
  }
  revalidatePath('/', 'layout')
}

// Envoi d'un courriel préparé par la séquence (mise en demeure ou courriel des deux options), après relecture
const ENVOI_ALVEO = 'https://hook.us2.make.com/ctg997gf0jgi9dvlugpcgbngogr0dtj2' // Make « Portail — Courriels Alveo (envoi) »

export async function envoyerBrouillonAlveo(dossierId: string, adresse: string) {
  const { userId } = await requireAdminOrCsm()
  const db = createAdminClient()
  const { data: d, error } = await db.from('alveo_dossiers').select('id, client_name, courriel, brouillon, md_envoyee_le, c6_envoye_le').eq('id', dossierId).single()
  if (error || !d) throw new Error(error?.message ?? 'Dossier introuvable')
  const b = d.brouillon as { n: string; a: string | null; sujet: string; html: string; envoye_le?: string } | null
  if (!b || b.envoye_le) throw new Error('Aucun courriel à envoyer pour ce dossier')
  const a = b.a || d.courriel
  if (!a) throw new Error("Courriel de l'élève inconnu")
  let html = b.html
  if (b.n === '5') {
    if (!adresse.trim()) throw new Error("Ajoute l'adresse postale du contrat avant d'envoyer la mise en demeure")
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    html = html.replace('[ADRESSE]', esc(adresse.trim()))
  }
  const r = await fetch(ENVOI_ALVEO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'envoyer', a, sujet: b.sujet, html }) })
  const t = await r.text()
  let ok = false
  try { ok = r.ok && JSON.parse(t).ok === true } catch { ok = false }
  if (!ok) throw new Error(`L'envoi n'a pas été confirmé par Make (${t.slice(0, 80)}). Rien n'est marqué comme envoyé.`)

  const now = new Date().toISOString()
  await db.from('alveo_dossiers').update({
    brouillon: { ...b, html, envoye_le: now },
    ...(b.n === '5' ? { md_envoyee_le: now } : { c6_envoye_le: now }),
    derniere_action: now,
  }).eq('id', dossierId)
  await db.from('alveo_dossier_evenements').insert({
    dossier_id: dossierId, type: b.n === '5' ? 'mise_en_demeure' : 'courriel', source: 'portail', par: userId,
    detail: b.n === '5' ? `Mise en demeure envoyée à ${a}` : `Courriel des deux options envoyé à ${a}`,
  })
  revalidatePath('/', 'layout')
}
