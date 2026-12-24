import { redirect } from 'next/navigation'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { chargerPrevision } from '@/lib/prevision'
import CashView from '@/components/cash/CashView'
import { fetchAll } from '@/lib/supabase/fetchAll'
import { calculerSante } from '@/lib/sante'
import { todayQC } from '@/lib/dates'

export default async function CashPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const { mois: m } = await searchParams
  const moisParam = m && /^\d{4}-\d{2}$/.test(m) ? m : null
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profil } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()
  if (!profil) redirect('/login')

  const role = profil.role as string
  if (role !== 'admin' && role !== 'csm' && role !== 'head_csm') redirect('/dashboard')

  const db = createAdminClient()

  // cash_entries, recurring_occurrences and csm_clients pass 1000 rows: load every page
  const [entrees, recOccs, csmClients, backendDeals] = await Promise.all([
    fetchAll((from, to) => db.from('cash_entries')
      .select('*')
      .order('entry_date', { ascending: false })
      .order('id')
      .range(from, to)),
    fetchAll<{ id: string; cash_entry_id: string | null }>((from, to) => db.from('recurring_occurrences')
      .select('id, cash_entry_id')
      .not('cash_entry_id', 'is', null)
      .order('id')
      .range(from, to)),
    fetchAll((from, to) => db.from('csm_clients')
      .select('id, status, payment_type, cash_entry_id, csm_id')
      .order('id')
      .range(from, to)),
    fetchAll((from, to) => db.from('recurring_deals')
      .select('id, date_debut, rembourse_le, montant_rembourse, recurring_occurrences(date_attendue, montant_attendu, montant_recu, recu, date_recue)')
      .eq('is_backend', true)
      .order('id')
      .range(from, to)),
  ])

  const [{ data: allProfiles }, { data: perfs }, { data: csmMembers }, { data: closerEntries }, { data: snapshots }] = await Promise.all([
    db.from('profiles')
      .select('id, full_name, role')
      .in('role', ['closer', 'setter'])
      .eq('active', true),
    db.from('weekly_perf')
      .select('*')
      .order('year', { ascending: false })
      .order('quarter', { ascending: false })
      .order('week_number', { ascending: true }),
    db.from('profiles')
      .select('id, full_name, role')
      .or('roles.cs.{csm},roles.cs.{head_csm}'),
    fetchAll<{ entry_date: string; pitch_calls: number; closes: number }>((from, to) => db.from('closer_entries')
      .select('entry_date, pitch_calls, closes')
      .order('id')
      .range(from, to)).then(data => ({ data })),
    db.from('cash_monthly_snapshots')
      .select('month_key, collected'),
  ])

  // ── Santé de l'entreprise ─────────────────────────────────────
  const [occs, setterAct, closerAct, payes, eleves] = await Promise.all([
    fetchAll<{ date_attendue: string; montant_attendu: number; montant_recu: number | null; recu: boolean; recurring_deals: any }>((from, to) => db.from('recurring_occurrences')
      .select('date_attendue, montant_attendu, montant_recu, recu, recurring_deals(annule_le, rembourse_le)')
      .order('id').range(from, to)),
    fetchAll<{ entry_date: string; rdv_booked: number | null }>((from, to) => db.from('setter_entries')
      .select('entry_date, rdv_booked').order('id').range(from, to)),
    fetchAll<{ entry_date: string; scheduled_calls: number | null; show_calls: number | null }>((from, to) => db.from('closer_entries')
      .select('entry_date, scheduled_calls, show_calls').order('id').range(from, to)),
    fetchAll<{ cash_entry_id: string | null; created_at: string; commission: number | null; commission_setter: number | null }>((from, to) => db.from('paye_entries')
      .select('cash_entry_id, created_at, commission, commission_setter').order('id').range(from, to)),
    fetchAll<{ enrollment_date: string | null; opportunity_setter: boolean | null; opportunity_closer: boolean | null; cert_setter_done: boolean | null; cert_closer_done: boolean | null; refund_done: boolean | null; status: string | null }>((from, to) => db.from('csm_clients')
      .select('enrollment_date, opportunity_setter, opportunity_closer, cert_setter_done, cert_closer_done, refund_done, status').order('id').range(from, to)),
  ])
  const recSet = new Set((recOccs ?? []).map(o => o.cash_entry_id as string))
  const dateDe = new Map((entrees ?? []).map((e: any) => [e.id as string, e.entry_date as string]))
  const parMois = new Map<string, { rdv: number; prevus: number; shows: number }>()
  const ajoute = (d: string, k: 'rdv' | 'prevus' | 'shows', n: number) => {
    const m = parMois.get(d.slice(0, 7)) ?? { rdv: 0, prevus: 0, shows: 0 }; m[k] += n; parMois.set(d.slice(0, 7), m)
  }
  for (const s of setterAct ?? []) ajoute(s.entry_date, 'rdv', s.rdv_booked ?? 0)
  for (const c of closerAct ?? []) { ajoute(c.entry_date, 'prevus', c.scheduled_calls ?? 0); ajoute(c.entry_date, 'shows', c.show_calls ?? 0) }
  const sante = calculerSante({
    aujourdhui: todayQC(),
    nbMois: 25,
    entrees: (entrees ?? []).map((e: any) => ({
      entry_date: e.entry_date, client_name: e.client_name, client_email: e.client_email,
      montant_courant: Number(e.montant_courant ?? 0), collected: Number(e.collected ?? 0),
      close_type: e.close_type, notes: e.notes, source_type: e.source_type, is_refunded: e.is_refunded,
      recurrent: recSet.has(e.id) || e.close_type === 'recurring' || !!e.notes?.startsWith('Récurrent') || !!e.notes?.startsWith('Versement récurrent'),
    })),
    occurrences: (occs ?? []).map(o => ({
      date_attendue: o.date_attendue, montant_attendu: Number(o.montant_attendu ?? 0), montant_recu: o.montant_recu, recu: !!o.recu,
      actif: (() => { const rd = Array.isArray(o.recurring_deals) ? o.recurring_deals[0] : o.recurring_deals; return !rd?.annule_le && !rd?.rembourse_le })(),
    })),
    perfs: (perfs ?? []).map((p: any) => ({ year: p.year, week_number: p.week_number, source_type: p.source_type, budget: Number(p.budget ?? 0) })),
    activite: [...parMois.entries()].map(([mois, v]) => ({ mois, ...v })),
    commissions: (payes ?? []).map(p => ({
      date: (p.cash_entry_id && dateDe.get(p.cash_entry_id)) || p.created_at.slice(0, 10),
      montant: Number(p.commission ?? 0) + Number(p.commission_setter ?? 0),
    })),
    eleves: (eleves ?? []).map(e => ({
      enrollment_date: e.enrollment_date,
      opportunite: !!(e.opportunity_setter || e.opportunity_closer),
      certifiee: !!(e.cert_setter_done || e.cert_closer_done),
      remboursee: !!e.refund_done || /rembours|refund/i.test(e.status ?? ''),
    })),
  })

  const closers = (allProfiles ?? []).filter(p => p.role === 'closer')
  const setters = (allProfiles ?? []).filter(p => p.role === 'setter')
  const recurringCashIds = (recOccs ?? [])
    .map(o => o.cash_entry_id as string)
    .filter(Boolean)
  const recurringOccMap: Record<string, string> = {}
  for (const o of (recOccs ?? [])) {
    if (o.cash_entry_id) recurringOccMap[o.cash_entry_id] = o.id
  }

  // ── Transactions : provenance, commissions, vérifications, clôtures, objectifs ──
  const [paiements, { data: tousProfils }, { data: ignorees }, { data: clotures }, { data: objMois }, { data: signalementsBruts }] = await Promise.all([
    fetchAll<{ cash_entry_id: string | null; source: string | null; qbo_invoice_id: string | null }>((from, to) => db.from('paiements_recus')
      .select('cash_entry_id, source, qbo_invoice_id').not('cash_entry_id', 'is', null).order('id').range(from, to)),
    db.from('profiles').select('id, full_name, role'),
    db.from('cash_verifs_ignorees').select('cash_entry_id, type'),
    db.from('clotures_mois').select('mois, cash_portail, depots_banque, interac_recus, cloture_le'),
    db.from('objectifs_vente').select('user_id, periode, debut, cash').in('periode', ['mois', 'annee']),
    db.from('signalements_ventes').select('id, cash_entry_id, user_id, entry_date, message, created_at').is('regle_le', null).order('created_at'),
  ])
  const nomDe = new Map((tousProfils ?? []).map(p => [p.id as string, (p.full_name ?? '') as string]))
  const roleDe = new Map((tousProfils ?? []).map(p => [p.id as string, p.role as string]))
  const parPaiement = new Map((paiements ?? []).map(p => [p.cash_entry_id as string, p]))
  const provenance: Record<string, string> = {}
  for (const e of (entrees ?? []) as any[]) {
    const pr = parPaiement.get(e.id)
    provenance[e.id] = pr ? `${pr.source ?? 'Interac'} automatique${pr.qbo_invoice_id ? ` · facture QuickBooks #${pr.qbo_invoice_id}` : ''}`
      : (e.client_name ?? '').toLowerCase().startsWith('alveo') ? 'Dépôt Alveo'
      : e.ghl_opportunity_id ? 'Vente GHL automatique'
      : e.created_by ? `Entrée par ${(nomDe.get(e.created_by) ?? '').split(' ')[0] || 'la gestion'}`
      : 'Automatique'
  }
  const payeIds = [...new Set((payes ?? []).map(p => p.cash_entry_id).filter((x): x is string => !!x))]
  // Objectif du mois de l'entreprise : somme des objectifs mensuels des closers (sinon l'annuel ÷ 12)
  const objectifs: Record<string, number> = {}
  const annuels: Record<string, number> = {}
  for (const o of (objMois ?? []) as { user_id: string; periode: string; debut: string; cash: number }[]) {
    if (roleDe.get(o.user_id) !== 'closer') continue
    if (o.periode === 'mois') objectifs[o.debut.slice(0, 7)] = (objectifs[o.debut.slice(0, 7)] ?? 0) + Number(o.cash ?? 0)
    else annuels[o.debut.slice(0, 4)] = (annuels[o.debut.slice(0, 4)] ?? 0) + Number(o.cash ?? 0)
  }

  return (
    <CashView
      prevision={await chargerPrevision(db, todayQC(), new Map((snapshots ?? []).map(x => [x.month_key as string, Number(x.collected)])))}
      moisInitial={moisParam}
      provenance={provenance}
      payeIds={payeIds}
      ignorees={(ignorees ?? []).map(i => `${i.cash_entry_id}|${i.type}`)}
      signalements={(signalementsBruts ?? []).map(x => ({ id: x.id as string, cashId: x.cash_entry_id as string | null, par: nomDe.get(x.user_id as string) ?? '', date: x.entry_date as string, message: x.message as string }))}
      clotures={(clotures ?? []).map(c => ({ mois: c.mois as string, cash: Number(c.cash_portail), depots: c.depots_banque == null ? null : Number(c.depots_banque), le: c.cloture_le as string }))}
      objectifsMois={objectifs}
      objectifsAnnee={annuels}
      entrees={entrees ?? []}
      closers={closers}
      setters={setters}
      allProfiles={allProfiles ?? []}
      csmMembers={csmMembers ?? []}
      isAdmin={role === 'admin' || role === 'csm' || role === 'head_csm'}
      recurringCashIds={recurringCashIds}
      recurringOccMap={recurringOccMap}
      perfs={perfs ?? []}
      closerEntries={closerEntries ?? []}
      csmClients={csmClients ?? []}
      backendDeals={backendDeals}
      snapshots={snapshots ?? []}
      sante={sante}
    />
  )
}
