// Fiche cliente 360 : tout ce qu'on sait d'une cliente, au même endroit (gestion seulement).
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import FicheCliente, { type Fiche } from '@/components/fiche/FicheCliente'
import { remboursementsDe } from '@/lib/remboursementsProfil'
import { risqueDe, normNom } from '@/lib/risque'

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
  const db = createAdminClient()
  const [{ data }, remboursements, risques] = await Promise.all([db.rpc('fiche_cliente', { n: nom }), remboursementsDe(db, { nom }), risqueDe(db, [nom]).catch(() => new Map())])
  return <FicheCliente nom={nom} fiche={data as Fiche} aujourdhui={todayQC()} remboursements={remboursements} risque={risques.get(normNom(nom)) ?? null} />
}
