import { createClient } from '@/lib/supabase/server'

// Qui peut confirmer un dépôt (et voir la page « À déposer »)
const ROLES_DEPOT = ['admin', 'head_csm', 'csm']

export async function profilDepot() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: profil } = await supabase
    .from('profiles').select('id, full_name, role, roles').eq('id', user.id).single()
  if (!profil) return null
  const roles = [profil.role as string, ...((profil.roles ?? []) as string[])]
  if (!roles.some(r => ROLES_DEPOT.includes(r))) return null
  return { id: profil.id as string, nom: (profil.full_name as string) || 'quelqu’un' }
}

