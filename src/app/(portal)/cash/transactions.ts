'use server'

// Transactions (Cash / Stats) : détail d'une entrée, vérifications et clôture du mois.
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { allRows } from '@/lib/supabase/fetchAll'

async function gestion() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifiée')
  const { data: p } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!['admin', 'csm', 'head_csm'].includes(p?.role ?? '')) throw new Error('Réservé à la gestion')
  return { id: user.id, admin: p?.role === 'admin' || p?.role === 'head_csm' }
}

export interface DetailEntree {
  commissions: { nom: string; role: string; montant: number; periode: string; statut: string; notes: string | null }[]
  paiement: { source: string | null; compte: string | null; qbo: string | null; ttc: number; date: string } | null
  plan: { client: string; mensuel: number; debut: string | null; annule: boolean; versements: { date: string; montant: number; recu: boolean; montantRecu: number | null }[] } | null
  alveo: { statut: string | null; montant: number; fonds: boolean | null; enCollection: boolean | null } | null
  creePar: string | null
}

export async function detailEntree(id: string): Promise<DetailEntree> {
  await gestion()
  const db = createAdminClient()
  const { data: e } = await db.from('cash_entries').select('client_name, created_by').eq('id', id).single()
  const [{ data: paye }, { data: pay }, { data: occ }, { data: alv }, { data: profs }] = await Promise.all([
    db.from('paye_entries').select('closer_id, setter_id, csm_id, commission, commission_setter, period_label, statut, notes').eq('cash_entry_id', id),
    db.from('paiements_recus').select('source, compte, qbo_invoice_id, montant_ttc, date_recue').eq('cash_entry_id', id).limit(1),
    db.from('recurring_occurrences').select('recurring_deal_id').eq('cash_entry_id', id).limit(1),
    db.from('alveo_deals').select('statut, montant, fonds_collectes, en_collection').eq('cash_entry_id', id).limit(1),
    db.from('profiles').select('id, full_name'),
  ])
  const nom = new Map((profs ?? []).map(p => [p.id, p.full_name ?? '—']))
  const commissions: DetailEntree['commissions'] = []
  for (const l of paye ?? []) {
    if (l.closer_id && Number(l.commission)) commissions.push({ nom: nom.get(l.closer_id) ?? '—', role: 'Closer', montant: Number(l.commission), periode: l.period_label, statut: l.statut, notes: l.notes })
    if (l.setter_id && Number(l.commission_setter)) commissions.push({ nom: nom.get(l.setter_id) ?? '—', role: 'Setter', montant: Number(l.commission_setter), periode: l.period_label, statut: l.statut, notes: l.notes })
  }

  // Plan de paiement : celui du versement, sinon celui au nom de la cliente
  let dealId = occ?.[0]?.recurring_deal_id as string | undefined
  if (!dealId && e?.client_name) {
    const { data: d } = await db.from('recurring_deals').select('id').ilike('client_name', e.client_name.trim()).eq('is_backend', false).order('date_debut', { ascending: false }).limit(1)
    dealId = d?.[0]?.id
  }
  let plan: DetailEntree['plan'] = null
  if (dealId) {
    const { data: d } = await db.from('recurring_deals').select('client_name, montant_mensuel, date_debut, annule_le, recurring_occurrences(date_attendue, montant_attendu, recu, montant_recu)').eq('id', dealId).single()
    if (d) plan = {
      client: d.client_name, mensuel: Number(d.montant_mensuel ?? 0), debut: d.date_debut, annule: !!d.annule_le,
      versements: ((d.recurring_occurrences ?? []) as any[]).sort((a, b) => a.date_attendue.localeCompare(b.date_attendue))
        .map(o => ({ date: o.date_attendue, montant: Number(o.montant_attendu ?? 0), recu: !!o.recu, montantRecu: o.montant_recu != null ? Number(o.montant_recu) : null })),
    }
  }
  const p = pay?.[0]
  const a = alv?.[0]
  return {
    commissions,
    paiement: p ? { source: p.source, compte: p.compte, qbo: p.qbo_invoice_id, ttc: Number(p.montant_ttc ?? 0), date: p.date_recue } : null,
    plan,
    alveo: a ? { statut: a.statut, montant: Number(a.montant ?? 0), fonds: a.fonds_collectes, enCollection: a.en_collection } : null,
    creePar: e?.created_by ? nom.get(e.created_by) ?? null : null,
  }
}

/** Crée la commission manquante d'un paiement (10 % closer, 5 % setter ; le taux du plan de chacune s'applique). */
export async function creerCommissionManquante(id: string) {
  await gestion()
  const db = createAdminClient()
  const { data: e } = await db.from('cash_entries').select('client_name, entry_date, collected, closed_by, set_by, csm_id, close_type, notes').eq('id', id).single()
  if (!e) throw new Error('Entrée introuvable')
  const { count } = await db.from('paye_entries').select('id', { count: 'exact', head: true }).eq('cash_entry_id', id)
  if (count) throw new Error('Une commission existe déjà pour ce paiement')
  const montant = Number(e.collected ?? 0)
  const { data: lib } = await db.rpc('periode_paie', { d: new Date().toISOString().slice(0, 10) })
  const recurrent = e.close_type === 'recurring' || !!e.notes?.startsWith('Récurrent') || !!e.notes?.startsWith('Versement')
  const { error } = await db.from('paye_entries').insert({
    period_label: lib as string, month: Number(e.entry_date.slice(5, 7)), year: Number(e.entry_date.slice(0, 4)),
    client_name: e.client_name, closer_id: e.closed_by, setter_id: e.set_by, csm_id: e.csm_id, montant,
    commission: Math.round(montant * 0.10 * 100) / 100, commission_setter: Math.round(montant * 0.05 * 100) / 100,
    statut: 'En attente', notes: recurrent ? 'Récurrent' : null, cash_entry_id: id,
  })
  if (error) throw new Error(error.message)
  revalidatePath('/cash'); revalidatePath('/payes')
}

/** Marque un point « À vérifier » comme normal. */
export async function ignorerVerification(id: string, type: string) {
  const moi = await gestion()
  const { error } = await createAdminClient().from('cash_verifs_ignorees').upsert({ cash_entry_id: id, type, par: moi.id }, { onConflict: 'cash_entry_id,type' })
  if (error) throw new Error(error.message)
  revalidatePath('/cash')
}

export interface DonneesCloture {
  mois: string
  cash: number
  parMethode: { methode: string; montant: number; n: number }[]
  interacPortail: number
  interacRecus: number
  nbRecus: number
  nonAssocies: number
}

const groupeMethode = (e: { methode: string | null; client_name: string | null; close_type: string | null }) => {
  if ((e.client_name ?? '').toLowerCase().startsWith('alveo')) return 'Dépôts Alveo'
  const m = (e.methode ?? '').toLowerCase()
  if (m.includes('interac') || e.close_type === 'recurring' || !m) return 'Interac'
  if (m.includes('créd') || m.includes('cred') || m === 'cc' || m.includes('carte') || m.includes('stripe')) return 'Carte de crédit'
  if (m.includes('vir')) return 'Virement'
  return 'Autres'
}

/** Chiffres d'un mois à clôturer : cash du portail par méthode, et Interac reçus. */
export async function donneesCloture(mois: string): Promise<DonneesCloture> {
  await gestion()
  if (!/^\d{4}-\d{2}$/.test(mois)) throw new Error('Mois invalide')
  const db = createAdminClient()
  const debut = `${mois}-01`
  const fin = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0)).toISOString().slice(0, 10)
  const [cashR, payR] = await Promise.all([
    allRows(db.from('cash_entries').select('collected, methode, client_name, close_type, is_refunded').gte('entry_date', debut).lte('entry_date', fin)),
    allRows(db.from('paiements_recus').select('montant_ht, source, statut, cash_entry_id, occurrence_id').gte('date_recue', debut).lte('date_recue', fin)),
  ])
  const groupes = new Map<string, { montant: number; n: number }>()
  let cash = 0
  for (const e of (cashR.data ?? []) as any[]) {
    if (e.is_refunded || !Number(e.collected)) continue
    cash += Number(e.collected)
    const g = groupeMethode(e)
    const x = groupes.get(g) ?? { montant: 0, n: 0 }
    x.montant += Number(e.collected); x.n++; groupes.set(g, x)
  }
  const recus = ((payR.data ?? []) as any[]).filter(p => (p.source ?? 'Interac') === 'Interac')
  return {
    mois, cash: Math.round(cash * 100) / 100,
    parMethode: [...groupes.entries()].map(([methode, v]) => ({ methode, montant: Math.round(v.montant * 100) / 100, n: v.n })).sort((a, b) => b.montant - a.montant),
    interacPortail: Math.round((groupes.get('Interac')?.montant ?? 0) * 100) / 100,
    interacRecus: Math.round(recus.reduce((t, p) => t + Number(p.montant_ht ?? 0), 0) * 100) / 100,
    nbRecus: recus.length,
    nonAssocies: recus.filter(p => !p.cash_entry_id && !p.occurrence_id).length,
  }
}

export async function cloturerMois(mois: string, depotsBanque: number | null, note: string) {
  const moi = await gestion()
  if (!moi.admin) throw new Error('La clôture est faite par les admins')
  const d = await donneesCloture(mois)
  const { error } = await createAdminClient().from('clotures_mois').upsert({
    mois, cash_portail: d.cash, interac_portail: d.interacPortail, interac_recus: d.interacRecus,
    depots_banque: depotsBanque, note: note.trim() || null, cloture_le: new Date().toISOString(), cloture_par: moi.id,
  }, { onConflict: 'mois' })
  if (error) throw new Error(error.message)
  revalidatePath('/cash')
}

export async function rouvrirMois(mois: string) {
  const moi = await gestion()
  if (!moi.admin) throw new Error('Réservé aux admins')
  const { error } = await createAdminClient().from('clotures_mois').delete().eq('mois', mois)
  if (error) throw new Error(error.message)
  revalidatePath('/cash')
}

/** Objectif de cash collecté de l'entreprise pour une année. */
export async function enregistrerObjectifAnnee(annee: number, cash: number) {
  const moi = await gestion()
  if (!moi.admin) throw new Error('Réservé aux admins')
  if (!(annee > 2020 && annee < 2100) || !(cash > 0)) throw new Error('Montant invalide')
  const { error } = await createAdminClient().from('objectifs_entreprise').upsert({ annee, cash, maj: new Date().toISOString() }, { onConflict: 'annee' })
  if (error) throw new Error(error.message)
  revalidatePath('/cash')
}

/** La gestion règle un signalement envoyé par une closer ou une setter. */
export async function reglerSignalement(id: string) {
  const moi = await gestion()
  const { error } = await createAdminClient().from('signalements_ventes').update({ regle_le: new Date().toISOString(), regle_par: moi.id }).eq('id', id)
  if (error) throw new Error(error.message)
  revalidatePath('/cash'); revalidatePath('/closer'); revalidatePath('/setter')
}
