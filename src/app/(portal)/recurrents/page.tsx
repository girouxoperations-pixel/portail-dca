import { redirect }        from 'next/navigation'
import { createClient }    from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import RecurrentsView      from '@/components/recurrents/RecurrentsView'
import { allRows } from '@/lib/supabase/fetchAll'
import { chargerPerdus } from '@/lib/perdus'

export default async function RecurrentsPage({
  searchParams,
}: {
  searchParams: Promise<{ filtre?: string }>
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profil } = await supabase
    .from('profiles').select('role').eq('id', user.id).single()

  const role = profil?.role ?? ''
  if (!['admin', 'csm', 'head_csm'].includes(role)) redirect('/dashboard')

  const { filtre } = await searchParams
  const db = createAdminClient()

  const [{ data: deals }, { data: profiles }] = await Promise.all([
    allRows(db.from('recurring_deals')
      .select('*, recurring_occurrences(*)')
      .order('client_name', { ascending: true })),
    db.from('profiles').select('id, full_name, role, roles').eq('active', true),
  ])

  const dealsNorm = (deals ?? []).map(d => ({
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

  // Les autres onglets doivent s'afficher même si ces chiffres sont indisponibles
  const suiviPerdus = await chargerPerdus(db, (deals ?? []).filter(d => !d.actif && d.raison_annulation === '__PERDU__'))
    .catch(e => { console.error('chargerPerdus', e); return {} })

  return (
    <RecurrentsView
      deals={dealsNorm}
      suiviPerdus={suiviPerdus}
      profiles={profiles ?? []}
      isAdmin={role === 'admin' || role === 'csm' || role === 'head_csm'}
      initialFiltre={filtre ?? 'retard'}
    />
  )
}
