// Voyage d'équipe, paliers de carrière et Club She Closes (admins) : où en est chaque fille, et les trophées à remettre.
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import { chargerPaliers } from '@/lib/paliers'
import { chargerVoyage } from '@/lib/voyage'
import type { RoleVente } from '@/lib/objectifs'
import PaliersView from '@/components/paliers/PaliersView'

export const dynamic = 'force-dynamic'

export default async function PaliersPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: moi } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [moi?.role, ...((moi?.roles ?? []) as string[])]
  if (!roles.some(r => ['admin', 'csm', 'head_csm'].includes(r))) redirect('/dashboard')

  const db = createAdminClient()
  const { data: profils } = await db.from('profiles').select('id, full_name, role, roles, active').eq('active', true).order('full_name')
  const membres = (profils ?? [])
    .filter(p => { const r = [p.role, ...((p.roles ?? []) as string[])]; return !r.includes('admin') && (r.includes('closer') || r.includes('setter')) })
    .map(p => { const r = [p.role, ...((p.roles ?? []) as string[])]; return { id: p.id as string, nom: (p.full_name ?? '?') as string, role: (r.includes('setter') ? 'setter' : 'closer') as RoleVente } })
  const auj = todayQC()
  const [{ progres, niveaux }, voyage] = await Promise.all([chargerPaliers(db, membres, auj), chargerVoyage(db, membres, auj)])
  return <PaliersView voyage={voyage} progres={progres} niveaux={niveaux} peutModifier={roles.includes('admin')} />
}
