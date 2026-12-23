import { redirect } from 'next/navigation'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import AdminView      from '@/components/payes/AdminView'
import PersonnelView  from '@/components/payes/PersonnelView'
import PaieView       from '@/components/payes/PaieView'
import { chargerPaie } from '@/lib/paie'
import { normaliserPlan } from '@/lib/remuneration'
import MaPaie from '@/components/payes/MaPaie'

import { getPalier } from '@/lib/constants'
import { currentPeriode, genPeriodes } from '@/lib/payroll'
import { dateQC }                      from '@/lib/dates'
import { allRows } from '@/lib/supabase/fetchAll'
// getPalier kept for PersonnelView (my own bonus tier display)

// ── Page ─────────────────────────────────────────────────────────────

export default async function PayesPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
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

    // Paie de la période choisie (par défaut : la plus ancienne pas encore confirmée, sinon la période en cours)
    const params = await searchParams
    const passees = periodes.filter(p => p.start <= periode.start).slice(0, 8)   // en cours + 7 précédentes
    const { data: statuts } = await db.from('paies').select('period_label, statut').in('period_label', passees.map(p => p.label))
    const payees = new Set((statuts ?? []).filter(s => s.statut === 'payee').map(s => s.period_label))
    const nonPayee = [...passees].reverse().find(p => !payees.has(p.label))
    const choisie = passees.find(p => p.label === params.p) ?? nonPayee ?? periode
    const [paie, { data: plansR }] = await Promise.all([
      chargerPaie(db, choisie),
      db.from('plans_remuneration').select('*').order('debut', { ascending: false }),
    ])
    const plans = ((plansR ?? []) as Record<string, unknown>[]).map(normaliserPlan)
    const equipe = (allProfiles ?? []).map(p => ({ id: p.id as string, nom: (p.full_name ?? '—') as string, role: p.role as string }))
      .filter((p, i, t) => t.findIndex(x => x.id === p.id) === i)

    return (
      <>
      <PaieView
        key={choisie.label}
        paie={paie}
        periodes={passees.map(p => ({ ...p, payee: payees.has(p.label) }))}
        plans={plans}
        equipe={equipe}
        peutConfirmer={role === 'admin' || role === 'head_csm'}
        etape={role === 'head_csm' ? 'verif' : role === 'admin' ? 'approb' : null}
      />
      <details className="mx-auto max-w-6xl px-5 pb-16 sm:px-8 group">
        <summary className="cursor-pointer list-none rounded-[16px] bg-white px-5 py-4 text-[14px] font-medium text-gray-700 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]">
          Outils avancés : détail ligne par ligne, bonus, remboursements, CSM et historique
        </summary>
        <div className="mt-4">
      <AdminView
        plans={plans}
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
        </div>
      </details>
      </>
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

  // Ma paie : le relevé de la période choisie (par défaut, la plus ancienne pas encore versée)
  const params = await searchParams
  const passees = periodes.filter(p => p.start <= periode.start).slice(0, 8)
  const { data: statuts } = await db.from('paies').select('period_label, statut').in('period_label', passees.map(p => p.label))
  const payees = new Set((statuts ?? []).filter(s => s.statut === 'payee').map(s => s.period_label))
  const choisie = passees.find(p => p.label === params.p) ?? [...passees].reverse().find(p => !payees.has(p.label)) ?? periode
  const maPaie = await chargerPaie(db, choisie, user.id)

  return (
    <>
    <MaPaie p={maPaie.personnes[0] ?? null} periode={choisie} periodes={passees} payee={payees.has(choisie.label)} />
    <details className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8">
      <summary className="cursor-pointer list-none rounded-[16px] bg-white px-5 py-4 text-[14px] font-medium text-gray-700 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]">Historique de mes commissions</summary>
      <div className="mt-4">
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
      </div>
    </details>
    </>
  )
}
