import { redirect } from 'next/navigation'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import CashView from '@/components/cash/CashView'
import { fetchAll } from '@/lib/supabase/fetchAll'

export default async function CashPage() {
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

  const closers = (allProfiles ?? []).filter(p => p.role === 'closer')
  const setters = (allProfiles ?? []).filter(p => p.role === 'setter')
  const recurringCashIds = (recOccs ?? [])
    .map(o => o.cash_entry_id as string)
    .filter(Boolean)
  const recurringOccMap: Record<string, string> = {}
  for (const o of (recOccs ?? [])) {
    if (o.cash_entry_id) recurringOccMap[o.cash_entry_id] = o.id
  }

  return (
    <CashView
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
    />
  )
}
