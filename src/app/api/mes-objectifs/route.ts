// Chiffres de la barre d'objectifs : toujours ceux de la personne connectée, jamais ceux d'une autre.
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import { chargerMesObjectifs } from '@/lib/mesObjectifs'

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ erreur: 'Non authentifiée' }, { status: 401 })
  const db = createAdminClient()
  const { data: p } = await db.from('profiles').select('full_name, role, roles, active').eq('id', user.id).single()
  const roles = [p?.role, ...((p?.roles ?? []) as string[])]
  if (!p?.active || !(roles.includes('closer') || roles.includes('setter'))) return Response.json({ erreur: 'Réservé à l’équipe de vente' }, { status: 403 })
  try {
    const mesures = await chargerMesObjectifs(db, { id: user.id, nom: p.full_name ?? '', role: roles.includes('setter') ? 'setter' : 'closer' }, todayQC())
    return Response.json({ mesures }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (e) {
    console.error('mes-objectifs', e)
    return Response.json({ erreur: 'Chiffres indisponibles' }, { status: 500 })
  }
}
