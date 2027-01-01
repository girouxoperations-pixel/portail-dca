// Voyage d'équipe : cash collecté de chacune pendant la période, comparé à son objectif.
// Même règle que les paliers : ventes de la closer ou RDV de la setter, récurrents compris, sans les ventes remboursées.
import { allRows } from '@/lib/supabase/fetchAll'
import type { createAdminClient } from '@/lib/supabase/admin'
import type { RoleVente } from '@/lib/objectifs'
import { VOYAGE_DEFAUT, calculerVoyage, type EtatVoyage, type VoyageConfig } from '@/lib/voyageCommun'

type DB = ReturnType<typeof createAdminClient>

/** seulement : lit le cash d'une seule personne (cashEquipe ne vaut alors que pour elle). */
export async function chargerVoyage(db: DB, membres: { id: string; nom: string; role: RoleVente }[], aujourdhui: string, seulement?: string): Promise<EtatVoyage> {
  const [{ data: cfg, error }, { data: pers }] = await Promise.all([
    db.from('voyages_equipe').select('*').eq('id', '2027').maybeSingle(),
    db.from('voyage_objectifs').select('user_id, objectif').eq('voyage_id', '2027'),
  ])
  const config: VoyageConfig = cfg ? {
    nom: cfg.nom, quand: cfg.quand, recompense: cfg.recompense, debut: cfg.debut, fin: cfg.fin,
    objectif_closer: Number(cfg.objectif_closer), objectif_setter: Number(cfg.objectif_setter),
    objectif_equipe: cfg.objectif_equipe == null ? null : Number(cfg.objectif_equipe),
  } : VOYAGE_DEFAUT
  const persos = (pers ?? []).map(p => ({ user_id: p.user_id as string, objectif: p.objectif == null ? null : Number(p.objectif) }))

  const base = db.from('cash_entries').select('collected, closed_by, set_by')
    .eq('is_refunded', false).gte('entry_date', config.debut).lte('entry_date', config.fin)
  const { data: cash, error: errCash } = await allRows(seulement ? base.or(`closed_by.eq.${seulement},set_by.eq.${seulement}`) : base)
  if (errCash) throw new Error('Impossible de lire le cash du voyage')
  const par = new Map<string, number>()
  let cashEquipe = 0
  for (const e of (cash ?? []) as { collected: number | null; closed_by: string | null; set_by: string | null }[]) {
    const v = Number(e.collected ?? 0)
    cashEquipe += v
    if (e.closed_by) par.set(`closer:${e.closed_by}`, (par.get(`closer:${e.closed_by}`) ?? 0) + v)
    if (e.set_by) par.set(`setter:${e.set_by}`, (par.get(`setter:${e.set_by}`) ?? 0) + v)
  }
  const calc = calculerVoyage(config, persos, membres.map(m => ({ ...m, cash: par.get(`${m.role}:${m.id}`) ?? 0 })), aujourdhui)
  return { config, persos, ...calc, cashEquipe: Math.round(cashEquipe), pret: !error && !!cfg }
}
