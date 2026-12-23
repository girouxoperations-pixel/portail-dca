// Revue hebdomadaire de l'entreprise (gestion) : chaque lundi, la même page sur la semaine qui vient de finir.
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import { chargerRevue, lundi } from '@/lib/revue'
import RevueView from '@/components/revue/RevueView'

export const dynamic = 'force-dynamic'

const plus = (s: string, n: number) => { const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }

export default async function RevuePage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: moi } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [moi?.role, ...((moi?.roles ?? []) as string[])]
  if (!roles.some(r => ['admin', 'csm', 'head_csm'].includes(r))) redirect('/dashboard')

  const aujourdhui = todayQC()
  const params = await searchParams
  const courante = lundi(aujourdhui)
  // Par défaut : la dernière semaine complète
  const choisie = params.s && /^\d{4}-\d{2}-\d{2}$/.test(params.s) ? lundi(params.s) : plus(courante, -7)
  const semaine = choisie > courante ? courante : choisie
  const revue = await chargerRevue(createAdminClient(), semaine, aujourdhui)
  return <RevueView key={semaine} r={revue} courante={courante} />
}
