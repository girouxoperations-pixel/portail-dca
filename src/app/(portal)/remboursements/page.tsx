// Remboursements (gestion) : combien, combien d'argent, après combien de temps, à quelle étape, pourquoi et chez qui.
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import { chargerRemboursements, type Periode } from '@/lib/remboursements'
import RemboursementsView from '@/components/remboursements/RemboursementsView'

export const dynamic = 'force-dynamic'

export default async function RemboursementsPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: moi } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [moi?.role, ...((moi?.roles ?? []) as string[])]
  if (!roles.some(r => ['admin', 'csm', 'head_csm'].includes(r))) redirect('/dashboard')
  const { p } = await searchParams
  const periode: Periode = p === '30' || p === 'annee' || p === 'tout' ? p : '90'
  const d = await chargerRemboursements(createAdminClient(), periode, todayQC())
  return <RemboursementsView key={periode} d={d} />
}
