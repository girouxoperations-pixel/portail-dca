import { redirect }        from 'next/navigation'
import { createClient }    from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import BackendView         from '@/components/backend/BackendView'
import { allRows } from '@/lib/supabase/fetchAll'

export default async function BackendPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profil } = await supabase
    .from('profiles').select('role, roles').eq('id', user.id).single()

  const userRoles = (profil?.roles ?? []) as string[]
  const ALLOWED = ['admin', 'head_csm', 'csm', 'closer_backend']
  const hasAccess = profil && (
    ALLOWED.includes(profil.role as string) ||
    userRoles.some(r => ALLOWED.includes(r))
  )
  if (!hasAccess) redirect('/dashboard')

  const isAdmin = ['admin', 'head_csm'].includes(profil.role as string) ||
    userRoles.some(r => ['admin', 'head_csm'].includes(r))

  // Closer backend sans autre rôle de gestion : ne voit que SES ventes
  // (Produit backend, Stats, Clients). Filtré ici, côté serveur, pour que les
  // ventes des autres ne soient jamais envoyées au navigateur.
  const seulementSesVentes = !isAdmin &&
    !['csm'].includes(profil.role as string) && !userRoles.includes('csm') &&
    (profil.role === 'closer_backend' || userRoles.includes('closer_backend'))

  // Le closer backend entre ses propres stats dans l'onglet Succession
  const canEnterStats = isAdmin || profil.role === 'closer_backend' || userRoles.includes('closer_backend')

  const db = createAdminClient()
  const currentYear = new Date().getFullYear()

  // ── Backend succession entries ─────────────────────────────────────
  const { data: backendEntries } = await db
    .from('backend_entries')
    .select('*')
    .order('entry_date', { ascending: false })

  // ── Backend product tracker (is_backend=true) ─────────────────────
  const dealsQuery = db
    .from('recurring_deals')
    .select('*, recurring_occurrences(*)')
    .eq('is_backend', true)
    .order('date_debut', { ascending: false })
  const { data: backendDeals } = await allRows(
    seulementSesVentes ? dealsQuery.eq('closer_id', user.id) : dealsQuery,
  )

  const [{ data: suivis }, { data: notes }] = await Promise.all([
    db.from('backend_suivis').select('*'),
    db.from('backend_notes').select('id, deal_id, texte, auteur_id, created_at').order('created_at', { ascending: false }),
  ])

  const { data: people } = await db
    .from('profiles')
    .select('id, full_name, role, roles')
    .order('full_name')

  const backendDealsNorm = (backendDeals ?? []).map(d => ({
    ...d,
    recurring_occurrences: (
      (d.recurring_occurrences ?? []) as {
        id: string; mois: number; annee: number; date_attendue: string;
        montant_attendu: number; montant_recu: number | null;
        recu: boolean; date_recue: string | null;
        cash_entry_id: string | null; paye_entry_id: string | null;
        recurring_deal_id: string
      }[]
    ).sort((a, b) => a.date_attendue.localeCompare(b.date_attendue)),
  }))

  // ── Formation clients — current year (csm_clients) ────────────────
  const [
    { data: csmRaw },
    { data: pendingOccs },
    { data: historical },
  ] = await Promise.all([
    allRows(db.from('csm_clients')
      .select(`
        id, name, enrollment_date, payment_type, status,
        phone, email, methode,
        cash_entries!cash_entry_id (
          id, client_phone, client_email, methode,
          montant_courant, collected, a_collecter
        )
      `)
      .gte('enrollment_date', `${currentYear}-01-01`)
      .lt('enrollment_date', `${currentYear + 1}-01-01`)
      .neq('status', 'refund')
      .order('enrollment_date', { ascending: false })),

    allRows(db.from('recurring_occurrences')
      .select('recurring_deal_id, montant_attendu, recurring_deals!inner(client_name)')
      .eq('recu', false)),

    allRows(db.from('clients_registry')
      .select('id, year, name, phone, email, entry_date, exit_date, methode, montant_reste, status, notes')
      .neq('status', 'refund')
      .order('entry_date', { ascending: false })),
  ])

  // Build pending map: client_name → total pending from recurring_occurrences
  const pendingByName = new Map<string, number>()
  for (const o of pendingOccs ?? []) {
    const rd = o.recurring_deals
    const name = Array.isArray(rd)
      ? rd[0]?.client_name
      : (rd as { client_name: string } | null)?.client_name
    if (name) pendingByName.set(name, (pendingByName.get(name) ?? 0) + (o.montant_attendu ?? 0))
  }

  const formationCurrent = (csmRaw ?? []).map(c => {
    const ce = Array.isArray(c.cash_entries) ? c.cash_entries[0] : c.cash_entries
    const pending = pendingByName.get(c.name) ?? 0
    const montantReste = pending > 0 ? pending : (ce?.a_collecter ?? 0)
    return {
      id:           c.id,
      year:         currentYear,
      name:         c.name,
      phone:        ce?.client_phone ?? c.phone ?? null,
      email:        ce?.client_email ?? c.email ?? null,
      entry_date:   c.enrollment_date,
      exit_date:    c.enrollment_date
        ? (() => { const d = new Date(c.enrollment_date + 'T00:00:00'); d.setDate(d.getDate() + 90); return d.toISOString().split('T')[0] })()
        : null,
      methode:      ce?.methode ?? c.methode ?? null,
      montant_courant: ce?.montant_courant ?? null,
      montant_reste: montantReste,
      payment_type: c.payment_type,
      status:       c.status as string,
    }
  })

  const formationHistorical = (historical ?? []).map(c => ({
    id:           c.id,
    year:         c.year as number,
    name:         c.name,
    phone:        c.phone ?? null,
    email:        c.email ?? null,
    entry_date:   c.entry_date ?? null,
    exit_date:    c.exit_date ?? null,
    methode:      c.methode ?? null,
    montant_courant: null as number | null,
    montant_reste: c.montant_reste ?? 0,
    payment_type: null as string | null,
    status:       c.status as string,
  }))

  const mesDeals = new Set(backendDealsNorm.map(d => d.id))

  const allFormationClients = [...formationCurrent, ...formationHistorical]

  return (
    <BackendView
      entries={backendEntries ?? []}
      deals={backendDealsNorm}
      people={people ?? []}
      formationClients={allFormationClients}
      isAdmin={isAdmin}
      canEnterStats={canEnterStats}
      suivis={seulementSesVentes ? (suivis ?? []).filter(x => mesDeals.has(x.deal_id)) : (suivis ?? [])}
      notes={seulementSesVentes ? (notes ?? []).filter(x => mesDeals.has(x.deal_id)) : (notes ?? [])}
      userId={user.id}
      seulementSesVentes={seulementSesVentes}
    />
  )
}
