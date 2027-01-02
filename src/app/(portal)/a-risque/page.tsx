// Clientes à risque : élèves dans leurs 92 jours qui décrochent (Circle, rencontres, paiements, certification).
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { chargerRisques } from '@/lib/risque'
import RisqueView from '@/components/risque/RisqueView'

export const dynamic = 'force-dynamic'

export default async function ARisquePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: p } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [p?.role, ...((p?.roles ?? []) as string[])]
  if (!roles.some(r => ['admin', 'csm', 'head_csm'].includes(r))) redirect('/dashboard')
  const { clientes, synchro } = await chargerRisques(createAdminClient())
  return <RisqueView clientes={clientes} synchro={synchro} moi={user.id} />
}
