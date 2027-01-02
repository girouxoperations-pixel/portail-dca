// Clientes à risque : calcul dans la base (fonction clientes_a_risque) + dernières relances des CSM.
import type { createAdminClient } from '@/lib/supabase/admin'

type DB = ReturnType<typeof createAdminClient>
export type Niveau = 'rouge' | 'orange' | 'jaune' | 'ok'

export interface ClienteRisque {
  id: string; nom: string; csmId: string | null; csmNom: string | null; jour: number; email: string | null
  derniereConnexion: string | null; joursSansConnexion: number | null; participation: number
  niveau: Niveau; score: number; raisons: { niveau: Niveau; texte: string }[]
  relance: { le: string; par: string | null; note: string | null } | null
}

export async function chargerRisques(db: DB): Promise<{ clientes: ClienteRisque[]; synchro: string | null }> {
  const [{ data, error }, { data: contacts }, { data: synchro }] = await Promise.all([
    db.rpc('clientes_a_risque'),
    db.from('risque_contacts').select('csm_client_id, le, note, par, profiles:par(full_name)').gte('le', new Date(Date.now() - 30 * 86_400_000).toISOString()).order('le', { ascending: false }),
    db.from('circle_membres').select('synchro_le').order('synchro_le', { ascending: false }).limit(1).maybeSingle(),
  ])
  if (error) throw new Error(error.message)
  const dernier = new Map<string, ClienteRisque['relance']>()
  for (const c of (contacts ?? []) as any[]) {
    if (dernier.has(c.csm_client_id)) continue
    const p = Array.isArray(c.profiles) ? c.profiles[0] : c.profiles
    dernier.set(c.csm_client_id, { le: c.le, par: p?.full_name ?? null, note: c.note ?? null })
  }
  const clientes = ((data ?? []) as any[]).map(r => ({
    id: r.id, nom: r.nom, csmId: r.csm_id, csmNom: r.csm_nom, jour: r.jour, email: r.email,
    derniereConnexion: r.derniere_connexion, joursSansConnexion: r.jours_sans_connexion, participation: r.participation ?? 0,
    niveau: r.niveau as Niveau, score: r.score, raisons: r.raisons ?? [], relance: dernier.get(r.id) ?? null,
  }))
  return { clientes, synchro: synchro?.synchro_le ?? null }
}

/** Relancée dans les 3 derniers jours : on la garde dans la liste, mais en bas. */
export const relanceeRecemment = (c: ClienteRisque) => !!c.relance && Date.now() - new Date(c.relance.le).getTime() < 3 * 86_400_000

export const NOM_NIVEAU: Record<Niveau, string> = { rouge: 'À appeler', orange: 'À surveiller', jaune: 'Léger', ok: 'Tout va bien' }
export const PASTILLE_NIVEAU: Record<Niveau, string> = { rouge: 'bg-[#ff3b30]', orange: 'bg-[#ff9500]', jaune: 'bg-[#ffcc00]', ok: 'bg-[#34c759]' }
export const normNom = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[-\s]+/g, ' ').trim()

export interface RisqueCliente { id: string; niveau: Niveau; jour: number; raisons: { niveau: Niveau; texte: string }[]; derniereConnexion: string | null }

/** Niveau de risque de quelques clientes (par nom). Seules les clientes actives dans leurs 92 jours en ont un. */
export async function risqueDe(db: DB, noms: string[]): Promise<Map<string, RisqueCliente>> {
  const m = new Map<string, RisqueCliente>()
  const liste = [...new Set(noms.filter(Boolean))]
  if (!liste.length) return m
  const { data } = await db.rpc('clientes_a_risque', { p_noms: liste })
  for (const r of (data ?? []) as any[]) {
    const k = normNom(r.nom ?? '')
    const avant = m.get(k)
    if (avant && avant.jour <= r.jour) continue // deux fiches au même nom : on garde l'inscription la plus récente
    m.set(k, { id: r.id, niveau: r.niveau, jour: r.jour, raisons: r.raisons ?? [], derniereConnexion: r.derniere_connexion })
  }
  return m
}
