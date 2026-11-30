import { redirect }        from 'next/navigation'
import { createClient }    from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import BackendView         from '@/components/backend/BackendView'

export default async function BackendPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profil } = await supabase
    .from('profiles').select('role, roles').eq('id', user.id).single()

  const userRoles = (profil?.roles ?? []) as string[]
  const hasAccess = profil && (
    ['admin', 'head_csm', 'csm'].includes(profil.role as string) ||
    userRoles.some(r => ['admin', 'head_csm', 'csm'].includes(r))
  )
  if (!hasAccess) redirect('/dashboard')

  const isAdmin = profil.role === 'admin' || userRoles.includes('admin') ||
    profil.role === 'head_csm' || userRoles.includes('head_csm')

  const db = createAdminClient()

  const { data: deals } = await db
    .from('recurring_deals')
    .select('*, recurring_occurrences(*)')
    .eq('is_backend', true)
    .order('date_debut', { ascending: false })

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

  return <BackendView deals={dealsNorm} isAdmin={isAdmin} />
}
