import { redirect } from 'next/navigation'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import AdminView      from '@/components/payes/AdminView'
import PersonnelView  from '@/components/payes/PersonnelView'

import { getPalier } from '@/lib/constants'
import { currentPeriode, genPeriodes } from '@/lib/payroll'
import { dateQC }                      from '@/lib/dates'
import { allRows } from '@/lib/supabase/fetchAll'
// getPalier kept for PersonnelView (my own bonus tier display)

// ── Page ─────────────────────────────────────────────────────────────

export default async function PayesPage() {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profil } = await supabase
    .from('profiles')
    .select('full_name, role')
    .eq('id', user.id)
    .single()
  if (!profil) redirect('/login')

  const db      = createAdminClient()
  const now     = dateQC()
  const annee   = now.getFullYear()

  const periode     = currentPeriode(now)
  const periodes    = genPeriodes(now)
  const moisLabel   = periode.label
  const role        = profil.role as string
  const periodStart = periode.start

  // ── Vue admin / CSM ───────────────────────────────────────────────
  if (role === 'admin' || role === 'head_csm' || role === 'csm') {
    const [
      { data: entrees },
      { data: closers },
      { data: setters },
      { data: allProfiles },
      { data: csmCommissions },
      { data: csmProfiles },
    ] = await Promise.all([
      allRows(db.from('paye_entries')
        .select('id, period_label, month, year, client_name, closer_id, setter_id, montant, commission, commission_setter, statut, notes, cash_entries(collected)')
        .gte('year', annee - 1)
        .order('created_at', { ascending: false })),
      db.from('profiles').select('id, full_name, role').eq('role', 'closer').eq('active', true),
      db.from('profiles').select('id, full_name, role').eq('role', 'setter').eq('active', true),
      db.from('profiles').select('id, full_name, role').in('role', ['closer', 'setter', 'csm', 'head_csm']).eq('active', true),
      allRows(db.from('csm_commissions')
        .select('id, csm_id, client_name, type, amount, paid, paid_at, month, year, description, created_at')
        .order('created_at', { ascending: false })),
      db.from('profiles').select('id, full_name').or('roles.cs.{csm},roles.cs.{head_csm}'),
    ])

    const entreesNorm = (entrees ?? []).map(e => ({
      ...e,
      cash_entries: Array.isArray(e.cash_entries) ? (e.cash_entries[0] ?? null) : (e.cash_entries ?? null),
    }))

    return (
      <AdminView
        entrees={entreesNorm}
        closers={closers ?? []}
        setters={setters ?? []}
        allProfiles={allProfiles ?? []}
        teamMembers={allProfiles ?? []}
        isAdmin={role === 'admin' || role === 'head_csm'}
        periodesCourant={periodes}
        periodeDefaut={periode.label}
        csmCommissions={csmCommissions ?? []}
        csmProfiles={csmProfiles ?? []}
      />
    )
  }

  // ── Vue closer / setter (lecture seule) ───────────────────────────
  const isCloser = role === 'closer'

  const [{ data: entrees }, { data: cashPeriode }] = await Promise.all([
    isCloser
      ? allRows(db.from('paye_entries')
          .select('id, period_label, month, year, client_name, closer_id, setter_id, montant, commission, commission_setter, statut, notes, cash_entries(collected)')
          .eq('closer_id', user.id).gte('year', annee - 1)
          .order('created_at', { ascending: false }))
      : allRows(db.from('paye_entries')
          .select('id, period_label, month, year, client_name, closer_id, setter_id, montant, commission, commission_setter, statut, notes, cash_entries(collected)')
          .eq('setter_id', user.id).gte('year', annee - 1)
          .order('created_at', { ascending: false })),
    allRows(db.from('cash_entries')
      .select('collected, closed_by, set_by')
      .gte('entry_date', periodStart)),
  ])

  const myCollected = (cashPeriode ?? []).reduce((s, e) => {
    if (isCloser && e.closed_by === user.id) return s + (e.collected ?? 0)
    if (!isCloser && e.set_by === user.id)   return s + (e.collected ?? 0)
    return s
  }, 0)

  const entreesNorm = (entrees ?? []).map(e => ({
    ...e,
    cash_entries: Array.isArray(e.cash_entries) ? (e.cash_entries[0] ?? null) : (e.cash_entries ?? null),
  }))

  return (
    <PersonnelView
      entrees={entreesNorm}
      role={role}
      userId={user.id}
      myCollected={myCollected}
      myBonus={getPalier(myCollected)}
      moisLabel={moisLabel}
      periodesCourant={periodes}
      periodeDefaut={periode.label}
    />
  )
}
