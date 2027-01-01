import { redirect }         from 'next/navigation'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { nowQC }             from '@/lib/dates'
import CsmClientList         from './CsmClientList'
import type { CsmTask, RdvAnnule, RecurrentKpi } from './types'
import { allRows } from '@/lib/supabase/fetchAll'
import { todayQC } from '@/lib/dates'
import { chargerObjectifsCsm } from '@/lib/objectifsCsm'
import { MaJourneeCsm } from '@/components/csm/ObjectifsCsm'

export default async function CsmPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, roles')
    .eq('id', user.id)
    .single()

  const userRoles = (profile?.roles ?? []) as string[]
  if (!profile || !userRoles.some(r => ['admin', 'csm', 'head_csm'].includes(r))) redirect('/dashboard')

  const db = createAdminClient()
  const { year, month } = nowQC()

  const isCsmOnly = !userRoles.includes('admin') && !userRoles.includes('head_csm')

  // Fetch clients first so we can scope subsequent queries for plain CSM users
  const { data: clients } = await (isCsmOnly
    ? allRows(db.from('csm_clients').select('*').eq('csm_id', user.id).order('enrollment_date', { ascending: false }))
    : allRows(db.from('csm_clients').select('*').order('enrollment_date', { ascending: false }))
  )

  const ownClientIds = (clients ?? []).map(c => c.id)

  const tasksQuery = isCsmOnly
    ? (ownClientIds.length > 0
        ? db.from('csm_tasks')
            .select('id, csm_client_id, title, due_date, done, done_at, created_at, recurring_occurrences(date_attendue)')
            .in('csm_client_id', ownClientIds)
            .order('due_date', { ascending: true })
        : Promise.resolve({ data: [] as CsmTask[] }))
    : db.from('csm_tasks')
        .select('id, csm_client_id, title, due_date, done, done_at, created_at, recurring_occurrences(date_attendue)')
        .order('due_date', { ascending: true })

  const [
    { data: dealData },
    { data: csmMembers },
    { data: dashCommissions },
    { data: csmGoals },
    { data: virementDeals },
    { data: cashEntries },
    { data: csmTasks },
    { data: perdusDeals },
  ] = await Promise.all([
    allRows(db.from('recurring_deals').select('client_name, versements_total, recurring_occurrences(recu)')),
    db.from('profiles').select('id, full_name').or('roles.cs.{csm},roles.cs.{head_csm}'),
    isCsmOnly
      ? allRows(db.from('csm_commissions')
          .select('csm_id, type, amount, created_at, month, year, client_name')
          .in('type', ['cert_setter', 'placement', 'cert_closer', 'upsell', 'carte_2pct'])
          .eq('csm_id', user.id)
          .order('created_at', { ascending: false }))
      : allRows(db.from('csm_commissions')
          .select('csm_id, type, amount, created_at, month, year, client_name')
          .in('type', ['cert_setter', 'placement', 'cert_closer', 'upsell', 'carte_2pct'])
          .order('created_at', { ascending: false })),
    isCsmOnly
      ? db.from('user_goals')
          .select('user_id, year, month, target_cert_setter, target_placement, target_cert_closer, target_upsell')
          .eq('year', year)
          .eq('user_id', user.id)
      : db.from('user_goals')
          .select('user_id, year, month, target_cert_setter, target_placement, target_cert_closer, target_upsell')
          .eq('year', year),
    allRows(db.from('recurring_deals')
      .select('id, client_name, recurring_occurrences(mois, annee, montant_attendu, montant_recu, recu)')
      .eq('methode_paiement', 'virement')),
    allRows(db.from('cash_entries')
      .select('client_name, entry_date')
      .order('entry_date', { ascending: false })),
    tasksQuery,
    allRows(db.from('recurring_deals')
      .select('id, client_name, montant_mensuel, annule_le, csm_id, closer_id, notes, profiles!recurring_deals_closer_id_fkey(full_name)')
      .eq('actif', false)
      .eq('raison_annulation', '__PERDU__')
      .order('annule_le', { ascending: false })),
  ])

  // Build per-CSM virement stats (attendu / collecté) per month
  const nameToCsmId = new Map<string, string>()
  for (const c of clients ?? []) {
    if (c.csm_id && c.name) nameToCsmId.set(c.name.toLowerCase().trim(), c.csm_id)
  }

  type VirementStatEntry = { csm_id: string; month: number; year: number; attendu: number; recu_montant: number }
  const virementMap = new Map<string, VirementStatEntry>()

  for (const deal of virementDeals ?? []) {
    const csmId = nameToCsmId.get((deal.client_name ?? '').toLowerCase().trim())
    if (!csmId) continue
    for (const occ of (deal.recurring_occurrences ?? []) as { mois: number; annee: number; montant_attendu: number | null; montant_recu: number | null; recu: boolean }[]) {
      const key = `${csmId}|${occ.annee}|${occ.mois}`
      if (!virementMap.has(key)) virementMap.set(key, { csm_id: csmId, month: occ.mois, year: occ.annee, attendu: 0, recu_montant: 0 })
      const stat = virementMap.get(key)!
      stat.attendu      += occ.montant_attendu ?? 0
      if (occ.recu) stat.recu_montant += occ.montant_recu ?? occ.montant_attendu ?? 0
    }
  }
  const virementStats = Array.from(virementMap.values())

  // Clients from cash_entries not yet in csm_clients
  const csmNames = new Set((clients ?? []).map(c => c.name.toLowerCase().trim()))
  const seen = new Set<string>()
  const availableClients: { name: string; entryDate: string }[] = []
  for (const e of cashEntries ?? []) {
    if (!e.client_name) continue
    const key = e.client_name.toLowerCase().trim()
    if (csmNames.has(key) || seen.has(key)) continue
    seen.add(key)
    availableClients.push({ name: e.client_name, entryDate: e.entry_date })
  }
  availableClients.sort((a, b) => a.name.localeCompare(b.name, 'fr'))

  // Build set of client names that have fully paid all their installments
  const fullyPaidNames: string[] = (dealData ?? [])
    .filter(d => {
      const occs = (d.recurring_occurrences ?? []) as { recu: boolean }[]
      if (!occs.length) return false
      if (d.versements_total && occs.length < d.versements_total) return false
      return occs.every(o => o.recu)
    })
    .map(d => (d.client_name ?? '').toLowerCase().trim())
    .filter(Boolean)

  // Enrichir les perdus avec le nom de la CSM
  type PerduDeal = {
    id: string
    client_name: string | null
    montant_mensuel: number
    annule_le: string | null
    csm_id: string | null
    closer_name: string | null
    notes: string | null
  }
  const perdusEnrichis: PerduDeal[] = (perdusDeals ?? []).map(d => ({
    id:              d.id,
    client_name:     d.client_name,
    montant_mensuel: d.montant_mensuel,
    annule_le:       d.annule_le,
    csm_id:          d.csm_id ?? nameToCsmId.get((d.client_name ?? '').toLowerCase().trim()) ?? null,
    closer_name:     (d.profiles as unknown as { full_name: string | null } | null)?.full_name ?? null,
    notes:           d.notes ?? null,
  }))

  // Paiements récurrents (front end) pour le KPI « Paiements récurrents reçus »
  const { data: recDeals } = await allRows(db.from('recurring_deals')
    .select('id, client_name, csm_id, date_debut, is_backend, recurring_occurrences(date_attendue, montant_attendu, montant_recu, recu)'))
  const todayKpi = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })
  const recurrents: RecurrentKpi[] = []
  for (const d of (recDeals ?? []) as {
    client_name: string | null; csm_id: string | null; date_debut: string | null; is_backend: boolean | null
    recurring_occurrences: { date_attendue: string | null; montant_attendu: number | null; montant_recu: number | null; recu: boolean }[]
  }[]) {
    if (d.is_backend) continue
    const csmId = d.csm_id ?? nameToCsmId.get((d.client_name ?? '').toLowerCase().trim()) ?? null
    if (isCsmOnly && csmId !== user.id) continue
    let attendu = 0, recu = 0
    for (const o of d.recurring_occurrences ?? []) {
      if (!o.date_attendue || o.date_attendue > todayKpi) continue
      attendu += Number(o.montant_attendu ?? 0)
      if (o.recu) recu += Number(o.montant_recu ?? o.montant_attendu ?? 0)
    }
    if (attendu > 0) recurrents.push({ csm_id: csmId, date_debut: d.date_debut, attendu, recu })
  }

  // Rendez-vous GHL annulés sans nouveau rendez-vous (vue csm_rdv_annules, synchro GHL toutes les 30 min)
  const { data: rdvAnnulesData } = await allRows(db.from('csm_rdv_annules').select('client_id, etape, date_annulee, jours, alerte'))
  const idsVisibles = new Set(ownClientIds)
  const rdvAnnules = ((rdvAnnulesData ?? []) as RdvAnnule[]).filter(r => idsVisibles.has(r.client_id))

  // Ma journée : seulement pour une CSM (ses rencontres du jour et ses objectifs)
  const estCsm = userRoles.includes('csm') || userRoles.includes('head_csm')
  const { data: monNom } = estCsm ? await db.from('profiles').select('full_name').eq('id', user.id).single() : { data: null }
  const maJournee = estCsm
    ? <MaJourneeCsm o={await chargerObjectifsCsm(db, user.id, monNom?.full_name ?? 'CSM', todayQC())} />
    : null

  return (
    <CsmClientList
      maJournee={maJournee}
      rdvAnnules={rdvAnnules}
      recurrents={recurrents}
      clients={clients ?? []}
      fullyPaidNames={fullyPaidNames}
      csmMembers={csmMembers ?? []}
      dashCommissions={dashCommissions ?? []}
      csmGoals={csmGoals ?? []}
      virementStats={virementStats}
      availableClients={availableClients}
      tasks={csmTasks ?? []}
      perdusDeals={perdusEnrichis}
      currentYear={year}
      currentMonth={month}
      currentUserId={user.id}
      isAdmin={userRoles.includes('admin')}
      canSeeAll={!isCsmOnly}
    />
  )
}
