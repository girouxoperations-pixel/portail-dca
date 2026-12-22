import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { chargerVueObjectifs } from '@/lib/vueObjectifs'
import ObjectifsView from '@/components/objectifs/ObjectifsView'

export const dynamic = 'force-dynamic'

export default async function ObjectifsPage({
  searchParams,
}: {
  searchParams: Promise<{ u?: string; d?: string }>
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: moi } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const mesRoles = [moi?.role, ...((moi?.roles ?? []) as string[])]
  const isAdmin = mesRoles.includes('admin')
  // L'équipe de vente retrouve ses objectifs dans Mon suivi
  if (!isAdmin) redirect(mesRoles.includes('setter') ? '/setter' : '/closer')

  const params = await searchParams
  const vue = await chargerVueObjectifs({ userId: user.id, isAdmin, u: params.u, d: params.d })
  if (!vue) redirect('/dashboard')
  return <ObjectifsView {...vue} />
}
