'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export interface ResultatRecherche {
  clientes: { nom: string; email: string | null; sources: string[]; derniere: string | null }[]
  membres: { id: string; nom: string; role: string }[]
}

/** Recherche universelle (gestion seulement) : clientes de toutes les sources + membres de l'équipe. */
export async function rechercher(q: string): Promise<ResultatRecherche> {
  const texte = q.trim()
  if (texte.length < 2) return { clientes: [], membres: [] }
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { clientes: [], membres: [] }
  const { data: moi } = await supabase.from('profiles').select('role, roles').eq('id', user.id).single()
  const roles = [moi?.role, ...((moi?.roles ?? []) as string[])]
  if (!roles.some(r => ['admin', 'csm', 'head_csm'].includes(r))) return { clientes: [], membres: [] }

  const db = createAdminClient()
  const [{ data: clientes }, { data: membres }] = await Promise.all([
    db.rpc('recherche_clientes', { q: texte, nb: 8 }),
    db.from('profiles').select('id, full_name, role').eq('active', true).ilike('full_name', `%${texte.replace(/[%_]/g, '')}%`).limit(5),
  ])
  return {
    clientes: (clientes ?? []) as ResultatRecherche['clientes'],
    membres: (membres ?? []).map(m => ({ id: m.id, nom: m.full_name ?? '', role: m.role ?? '' })),
  }
}
