// Rapport quotidien (head CSM, admins) : tout ce qui s'est passé côté cash et paie dans une journée.
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import { chargerRapport } from '@/lib/rapport'
import RapportView from '@/components/rapport/RapportView'

export const dynamic = 'force-dynamic'

export default async function RapportPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: moi } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [moi?.role, ...((moi?.roles ?? []) as string[])]
  if (!roles.some(r => ['admin', 'head_csm'].includes(r))) redirect('/dashboard')

  const aujourdhui = todayQC()
  const { d } = await searchParams
  const jour = d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= aujourdhui ? d : aujourdhui
  const rapport = await chargerRapport(createAdminClient(), jour)
  return <RapportView key={jour} r={rapport} aujourdhui={aujourdhui} />
}
