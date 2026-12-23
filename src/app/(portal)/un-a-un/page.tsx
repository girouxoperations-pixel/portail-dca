// 1:1 hebdomadaire (gestion) : la page se prépare toute seule chaque semaine pour chaque fille.
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import { chargerUnAUn, lundiDe } from '@/lib/unAUn'
import type { RoleVente } from '@/lib/objectifs'
import UnAUnView from '@/components/un-a-un/UnAUnView'

export const dynamic = 'force-dynamic'

export default async function UnAUnPage({ searchParams }: { searchParams: Promise<{ u?: string; s?: string }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: moi } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [moi?.role, ...((moi?.roles ?? []) as string[])]
  if (!roles.some(r => ['admin', 'csm', 'head_csm'].includes(r))) redirect('/dashboard')

  const db = createAdminClient()
  const aujourdhui = todayQC()
  const { data: profils } = await db.from('profiles').select('id, full_name, role, roles, active').eq('active', true).order('full_name')
  const membres = (profils ?? [])
    .filter(p => { const r = [p.role, ...((p.roles ?? []) as string[])]; return !r.includes('admin') && (r.includes('closer') || r.includes('setter')) })
    .map(p => { const r = [p.role, ...((p.roles ?? []) as string[])]; return { id: p.id as string, nom: (p.full_name ?? '?') as string, role: (r.includes('setter') ? 'setter' : 'closer') as RoleVente } })
    .sort((a, b) => a.role.localeCompare(b.role) || a.nom.localeCompare(b.nom))

  const params = await searchParams
  const choisie = membres.find(m => m.id === params.u) ?? membres[0]
  const semaine = lundiDe(params.s && /^\d{4}-\d{2}-\d{2}$/.test(params.s) ? params.s : aujourdhui)
  if (!choisie) return <p className="p-10 text-center text-gray-500">Aucune membre dans l&apos;équipe de vente.</p>

  // Qui a déjà son 1:1 cette semaine
  const { data: faits } = await db.from('un_a_un').select('user_id').eq('semaine', semaine)
  const donnees = await chargerUnAUn(db, choisie, semaine, aujourdhui)
  return <UnAUnView key={`${choisie.id}-${semaine}`} membres={membres} faits={(faits ?? []).map(f => f.user_id)} d={donnees} semaineCourante={lundiDe(aujourdhui)} />
}
