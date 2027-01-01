import { redirect } from 'next/navigation'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import AdminView  from '@/components/closer/AdminView'
import CloserView from '@/components/closer/CloserView'
import { dateQC } from '@/lib/dates'
import { allRows } from '@/lib/supabase/fetchAll'
import TableauDeBordMembre from '@/components/objectifs/TableauDeBordMembre'
import MonVoyage from '@/components/paliers/MonVoyage'
import MonMois from '@/components/paliers/MonMois'
import MonArgent from '@/components/paliers/MonArgent'
import ApercuMembres from '@/components/objectifs/ApercuMembres'
import SanteDepartement from '@/components/departement/SanteDepartement'

export default async function CloserPage({ searchParams }: { searchParams: Promise<{ d?: string; u?: string; p?: string }> }) {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profil } = await supabase
    .from('profiles')
    .select('role, full_name')
    .eq('id', user.id)
    .single()
  if (!profil) redirect('/login')

  const role = profil.role as string
  const db   = createAdminClient()
  const params = await searchParams
  const estGestion = role === 'admin' || role === 'csm' || role === 'head_csm'
  const { data: listeClosers } = estGestion
    ? await db.from('profiles').select('id, full_name').eq('role', 'closer').eq('active', true).order('full_name')
    : { data: [] as { id: string; full_name: string | null }[] }
  // Aperçu admin : le Mon suivi d'une closer, tel qu'elle le voit
  const apercu = estGestion && params.u && (listeClosers ?? []).some(c => c.id === params.u) ? params.u : null
  const cibleId = apercu ?? user.id
  const prenomCible = apercu ? ((listeClosers ?? []).find(c => c.id === apercu)?.full_name ?? '').split(' ')[0] : (profil.full_name?.split(' ')[0] ?? 'vous')

  // ── Vue admin / CSM ─────────────────────────────────────────────
  if (estGestion && !apercu) {
    const now = dateQC()
    const [{ data: entrees }, { data: closers }, { data: cashEntries }, { data: teamGoalRaw }, { data: userGoalsRaw }] = await Promise.all([
      allRows(db.from('closer_entries')
        .select('*')
        .order('entry_date', { ascending: false })),
      db.from('profiles')
        .select('id, full_name')
        .eq('role', 'closer')
        .eq('active', true),
      allRows(db.from('cash_entries')
        .select('id, entry_date, closed_by, montant_courant, collected, close_type, notes')
        .order('entry_date', { ascending: false })),
      db.from('goals')
        .select('target_cash, target_closes')
        .eq('year', now.getFullYear())
        .eq('month', now.getMonth() + 1)
        .maybeSingle(),
      db.from('user_goals')
        .select('user_id, target_cash, target_closes')
        .eq('year', now.getFullYear())
        .eq('month', now.getMonth() + 1),
    ])

    return (
      <>
      <ApercuMembres base="/closer" membres={listeClosers ?? []} />
      <AdminView
        ensemble={<SanteDepartement role="closer" periode={params.p} />}
        entrees={entrees         ?? []}
        closers={closers         ?? []}
        cashEntries={cashEntries ?? []}
        isAdmin={role === 'admin'}
        teamTargetCash={teamGoalRaw?.target_cash ?? 0}
        teamTargetCloses={teamGoalRaw?.target_closes ?? 0}
        userGoals={userGoalsRaw  ?? []}
      />
      </>
    )
  }

  // ── Vue closer ──────────────────────────────────────────────────
  const now = dateQC()
  const [{ data: entrees }, { data: deals }, { data: setters }, { data: recurrents }, { data: goalRaw }, { data: prospectsRaw }] = await Promise.all([
    allRows(db.from('closer_entries')
      .select('*')
      .eq('user_id', cibleId)
      .order('entry_date', { ascending: false })),
    allRows(db.from('cash_entries')
      .select('id, entry_date, client_name, montant_courant, collected, methode, close_type, notes')
      .eq('closed_by', cibleId)
      .order('entry_date', { ascending: false })),
    db.from('profiles')
      .select('id, full_name')
      .eq('role', 'setter')
      .eq('active', true),
    allRows(db.from('recurring_deals')
      .select('id, client_name, montant_mensuel, date_debut, actif, notes, recurring_occurrences(id, mois, annee, date_attendue, montant_attendu, recu, date_recue, montant_recu)')
      .eq('closer_id', cibleId)
      .order('created_at', { ascending: false })),
    db.from('goals')
      .select('target_cash')
      .eq('year', now.getFullYear())
      .eq('month', now.getMonth() + 1)
      .maybeSingle(),
    allRows(db.from('prospect_followups')
      .select('id, prospect_name, followup_date, notes, done, done_date, statut')
      .eq('closer_id', cibleId)
      .order('followup_date', { ascending: true })),
  ])

  return (
    <>
    {apercu && <ApercuMembres base="/closer" membres={listeClosers ?? []} actif={apercu} />}
    <MonMois userId={cibleId} nom={prenomCible} role="closer" lecture={!!apercu} place="haut" />
    <MonVoyage userId={cibleId} nom={prenomCible} role="closer" />
    <MonMois userId={cibleId} nom={prenomCible} role="closer" lecture={!!apercu} place="bas" />
    <MonArgent userId={cibleId} nom={prenomCible} role="closer" />
    <CloserView
        tableauDeBord={<TableauDeBordMembre userId={cibleId} role="closer" d={params.d} />}
      entrees={entrees ?? []}
      deals={deals ?? []}
      setters={setters ?? []}
      recurrents={recurrents ?? []}
      userId={cibleId}
      prenom={prenomCible}
      targetCash={goalRaw?.target_cash ?? 0}
      prospects={prospectsRaw ?? []}
    />
    </>
  )
}
