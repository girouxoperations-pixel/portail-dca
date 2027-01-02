'use server'

import { createClient } from '@/lib/supabase/server'
import { risqueDe, normNom, type Niveau } from '@/lib/risque'
import { createAdminClient } from '@/lib/supabase/admin'

export interface ResultatRecherche {
  clientes: { nom: string; email: string | null; sources: string[]; derniere: string | null; rembourse?: number | null; risque?: { niveau: Niveau; raison: string | null } | null }[]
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
  // Remboursements de ces clientes (montant avant taxes : la table garde le montant taxes incluses)
  const liste = (clientes ?? []) as ResultatRecherche['clientes']
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[-\s]+/g, ' ').trim()
  const prenoms = [...new Set(liste.map(c => norm(c.nom).split(' ')[0]).filter(p => p && p.length >= 2))].map(p => p.replace(/[%,()]/g, ''))
  if (prenoms.length) {
    const { data: rembs } = await db.from('remboursements').select('client_name, montant_rembourse').or(prenoms.map(p => `client_name.ilike.%${p}%`).join(','))
    const parNom = new Map<string, number>()
    for (const r of rembs ?? []) parNom.set(norm(r.client_name ?? ''), (parNom.get(norm(r.client_name ?? '')) ?? 0) + Number(r.montant_rembourse ?? 0) / 1.14975)
    for (const c of liste) { const m = parNom.get(norm(c.nom)); c.rembourse = m != null ? Math.round(m * 100) / 100 : null }
  }
  // Niveau de risque (clientes actives dans leurs 92 jours)
  const risques = await risqueDe(db, liste.map(c => c.nom)).catch(() => new Map())
  for (const c of liste) { const r = risques.get(normNom(c.nom)); c.risque = r ? { niveau: r.niveau, raison: r.raisons[0]?.texte ?? null } : null }
  return {
    clientes: liste,
    membres: (membres ?? []).map(m => ({ id: m.id, nom: m.full_name ?? '', role: m.role ?? '' })),
  }
}
