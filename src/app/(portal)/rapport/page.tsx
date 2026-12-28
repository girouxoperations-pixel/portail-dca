// Rapport du jour (head CSM, admins) : ce qui est à régler, puis tout ce qui s'est passé côté cash et paie.
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import { chargerRapport, plus } from '@/lib/rapport'
import RapportView from '@/components/rapport/RapportView'

export const dynamic = 'force-dynamic'
const valide = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s)

export default async function RapportPage({ searchParams }: { searchParams: Promise<{ d?: string; f?: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: moi } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [moi?.role, ...((moi?.roles ?? []) as string[])]
  if (!roles.some(r => ['admin', 'head_csm'].includes(r))) redirect('/dashboard')

  const aujourdhui = todayQC()
  const { d, f } = await searchParams
  // Fenêtre de 7 jours qui finit à « f » (par défaut aujourd'hui) ; « d » est la journée ouverte.
  let fin = valide(f) && f! < aujourdhui ? f! : aujourdhui
  const jour = valide(d) && d! <= aujourdhui ? d! : fin
  if (jour > fin || jour < plus(fin, -6)) fin = jour > plus(aujourdhui, -6) ? aujourdhui : plus(jour, 3) > aujourdhui ? aujourdhui : plus(jour, 3)
  const rapport = await chargerRapport(createAdminClient(), plus(fin, -6), fin, aujourdhui)
  return <RapportView key={`${fin}-${jour}`} r={rapport} jour={jour} />
}
