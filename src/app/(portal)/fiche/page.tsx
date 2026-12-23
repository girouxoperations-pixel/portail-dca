// Fiche cliente 360 : tout ce qu'on sait d'une cliente, au même endroit (gestion seulement).
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import FicheCliente, { type Fiche } from '@/components/fiche/FicheCliente'

export const dynamic = 'force-dynamic'

export default async function FichePage({ searchParams }: { searchParams: Promise<{ nom?: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: moi } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [moi?.role, ...((moi?.roles ?? []) as string[])]
  if (!roles.some(r => ['admin', 'csm', 'head_csm'].includes(r))) redirect('/dashboard')

  const { nom } = await searchParams
  if (!nom) redirect('/dashboard')
  const { data } = await createAdminClient().rpc('fiche_cliente', { n: nom })
  return <FicheCliente nom={nom} fiche={data as Fiche} aujourdhui={todayQC()} />
}
