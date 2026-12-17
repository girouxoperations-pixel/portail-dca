import { redirect }         from 'next/navigation'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import CloserFollowupView    from './CloserFollowupView'
import AdminFollowupView     from './AdminFollowupView'
import { allRows } from '@/lib/supabase/fetchAll'

export default async function SuiviClientPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, role')
    .eq('id', user.id)
    .single()

  if (!profile) redirect('/login')

  const role = profile.role
  if (role === 'setter') redirect('/dashboard')

  const db = createAdminClient()

  if (role === 'closer') {
    // Fetch recurring cash entry IDs to exclude their followups
    const { data: recurringCashIds } = await allRows(db
      .from('cash_entries')
      .select('id')
      .or("close_type.eq.recurring,notes.ilike.Récurrent%,notes.ilike.Versement%"))

    const recurringSet = new Set((recurringCashIds ?? []).map(r => r.id))

    const [{ data: followupsRaw }, { data: prospects }] = await Promise.all([
      allRows(db.from('client_followups')
        .select('*')
        .eq('closer_id', user.id)
        .order('close_date', { ascending: false })),
      allRows(db.from('prospect_followups')
        .select('id, prospect_name, followup_date, notes, done, done_date, statut')
        .eq('closer_id', user.id)
        .in('statut', ['actif', 'contacté'])
        .order('followup_date', { ascending: true })),
    ])

    const prospectItems = (prospects ?? []).map(p => ({
      id:           p.id,
      prospectName: p.prospect_name,
      followupDate: p.followup_date,
      notes:        p.notes,
      done:         p.done,
      doneDate:     p.done_date,
      statut:       p.statut ?? 'actif',
    }))

    const followups = (followupsRaw ?? []).filter(f =>
      !f.cash_entry_id || !recurringSet.has(f.cash_entry_id),
    )

    return <CloserFollowupView followups={followups} prospects={prospectItems} />
  }

  // admin / csm — fetch recurring cash IDs to exclude
  const { data: recurringCashIds } = await allRows(db
    .from('cash_entries')
    .select('id')
    .or("close_type.eq.recurring,notes.ilike.Récurrent%,notes.ilike.Versement%"))

  const recurringSet = new Set((recurringCashIds ?? []).map(r => r.id))

  const [{ data: followupsRaw }, { data: profiles }, { data: allProspects }] = await Promise.all([
    allRows(db.from('client_followups')
      .select('*')
      .order('close_date', { ascending: false })),
    db.from('profiles')
      .select('id, full_name')
      .eq('role', 'closer')
      .eq('active', true),
    allRows(db.from('prospect_followups')
      .select('id, closer_id, prospect_name, followup_date, notes, done, done_date, statut')
      .order('followup_date', { ascending: false })),
  ])

  const adminProspects = (allProspects ?? []).map(p => ({
    id:           p.id,
    closerId:     p.closer_id,
    prospectName: p.prospect_name,
    followupDate: p.followup_date,
    notes:        p.notes,
    done:         p.done,
    doneDate:     p.done_date,
    statut:       p.statut ?? 'actif',
  }))

  const followups = (followupsRaw ?? []).filter(f =>
    !f.cash_entry_id || !recurringSet.has(f.cash_entry_id),
  )

  return (
    <AdminFollowupView
      followups={followups}
      profiles={profiles ?? []}
      prospects={adminProspects}
    />
  )
}
