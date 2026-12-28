// Plan du jour (admins) : le plan de toute l'équipe pour une journée.
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import { chargerPlanEquipe } from '@/lib/planEquipe'
import PlanEquipeView from '@/components/plan/PlanEquipeView'

export const dynamic = 'force-dynamic'

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: moi } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [moi?.role, ...((moi?.roles ?? []) as string[])]
  if (!roles.includes('admin')) redirect('/dashboard')
  const aujourdhui = todayQC()
  const { d } = await searchParams
  const jour = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : aujourdhui
  const plan = await chargerPlanEquipe(createAdminClient(), jour, aujourdhui)
  return <PlanEquipeView key={jour} p={plan} />
}
