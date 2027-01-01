import { redirect } from 'next/navigation'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import SetterView      from '@/components/setter/SetterView'
import AdminSetterView from '@/components/setter/AdminSetterView'
import { dateQC } from '@/lib/dates'
import { allRows } from '@/lib/supabase/fetchAll'
import TableauDeBordMembre from '@/components/objectifs/TableauDeBordMembre'
import MonVoyage from '@/components/paliers/MonVoyage'
import MonMois from '@/components/paliers/MonMois'
import MonArgent from '@/components/paliers/MonArgent'
import ApercuMembres from '@/components/objectifs/ApercuMembres'
import SanteDepartement from '@/components/departement/SanteDepartement'

export default async function SetterPage({ searchParams }: { searchParams: Promise<{ d?: string; u?: string; p?: string }> }) {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profil } = await supabase
    .from('profiles').select('role, full_name').eq('id', user.id).single()
  if (!profil) redirect('/login')

  const role = profil.role as string
  const db   = createAdminClient()
  const params = await searchParams
  const estGestion = role === 'admin' || role === 'csm' || role === 'head_csm'
  const { data: listeSetters } = estGestion
    ? await db.from('profiles').select('id, full_name').eq('role', 'setter').eq('active', true).order('full_name')
    : { data: [] as { id: string; full_name: string | null }[] }
  // Aperçu admin : le Mon suivi d'une setter, tel qu'elle le voit
  const apercu = estGestion && params.u && (listeSetters ?? []).some(c => c.id === params.u) ? params.u : null
  const cibleId = apercu ?? user.id

  // ── Vue setter : uniquement ses propres entrées ───────────────────
  if (role === 'setter' || apercu) {
    const [{ data: entrees }, { data: deals }, { data: recurrents }] = await Promise.all([
      allRows(db.from('setter_entries')
        .select('*')
        .eq('user_id', cibleId)
        .order('entry_date', { ascending: false })),
      allRows(db.from('cash_entries')
        .select('id, entry_date, client_name, montant_courant, collected, methode, close_type, notes, profiles!closed_by(full_name)')
        .eq('set_by', cibleId)
        .order('entry_date', { ascending: false })),
      allRows(db.from('recurring_deals')
        .select('id, client_name, montant_mensuel, date_debut, actif, notes, recurring_occurrences(id, mois, annee, date_attendue, montant_attendu, recu, date_recue, montant_recu)')
        .eq('setter_id', cibleId)
        .order('created_at', { ascending: false })),
    ])

    const prenom = apercu ? ((listeSetters ?? []).find(c => c.id === apercu)?.full_name ?? '').split(' ')[0] : ((profil.full_name as string | null)?.split(' ')[0] ?? 'vous')

    return (
      <>
      {apercu && <ApercuMembres base="/setter" membres={listeSetters ?? []} actif={apercu} />}
      <MonMois userId={cibleId} nom={prenom} role="setter" lecture={!!apercu} place="haut" />
      <MonVoyage userId={cibleId} nom={prenom} role="setter" />
      <MonMois userId={cibleId} nom={prenom} role="setter" lecture={!!apercu} place="bas" />
      <MonArgent userId={cibleId} nom={prenom} role="setter" />
      <SetterView
        tableauDeBord={<TableauDeBordMembre userId={cibleId} role="setter" d={params.d} />}
        entrees={entrees ?? []}
        deals={deals ?? []}
        recurrents={recurrents ?? []}
        userId={cibleId}
        prenom={prenom}
      />
      </>
    )
  }

  // ── Vue admin / CSM : toutes les entrées + liste des setters ─────
  if (role !== 'admin' && role !== 'csm' && role !== 'head_csm') redirect('/dashboard')

  const now = dateQC()
  const [{ data: entrees }, { data: setters }, { data: cashEntries }, { data: userGoalsRaw }] = await Promise.all([
    allRows(db.from('setter_entries')
      .select('*')
      .order('entry_date', { ascending: false })),
    db.from('profiles').select('id, full_name').eq('role', 'setter').eq('active', true),
    allRows(db.from('cash_entries')
      .select('id, entry_date, set_by, montant_courant, collected, close_type, notes')
      .order('entry_date', { ascending: false })),
    db.from('user_goals')
      .select('user_id, target_rdv, target_calls')
      .eq('year', now.getFullYear())
      .eq('month', now.getMonth() + 1),
  ])

  return (
    <>
    <ApercuMembres base="/setter" membres={listeSetters ?? []} />
    <AdminSetterView
        ensemble={<SanteDepartement role="setter" periode={params.p} />}
      entrees={entrees         ?? []}
      setters={setters         ?? []}
      cashEntries={cashEntries ?? []}
      isAdmin={role === 'admin'}
      userGoals={userGoalsRaw  ?? []}
    />
      </>
  )
}
