// Plan de la semaine d'une membre : combien de nouvelles ventes il lui faut cette semaine pour atteindre
// son objectif de cash, une fois comptés le cash déjà encaissé et les versements récurrents attendus.

import { allRows } from '@/lib/supabase/fetchAll'
import type { createAdminClient } from '@/lib/supabase/admin'
import type { BlocObjectif, RoleVente } from '@/lib/objectifs'

type DB = ReturnType<typeof createAdminClient>

export interface Versement { client: string; date: string; montant: number; recu: boolean }

export interface PlanSemaine {
  debut:            string
  fin:              string
  objectif:         number     // objectif de cash de la semaine
  encaisse:         number     // cash déjà encaissé cette semaine (ventes + versements reçus)
  aRecevoir:        number     // versements attendus cette semaine, pas encore reçus
  versements:       Versement[]
  reste:            number     // cash à aller chercher en nouvelles ventes
  cashParDeal:      number     // cash moyen encaissé le jour d'une nouvelle vente (90 derniers jours)
  dealsNecessaires: number | null
  dealsFaits:       number     // nouvelles ventes déjà faites cette semaine
}

type Occ = { date_attendue: string; montant_attendu: number; montant_recu: number | null; recu: boolean; closer_id: string | null; setter_id: string | null; client: string }

/** Versements récurrents attendus entre deux dates (deals non annulés, non remboursés). */
export async function chargerVersements(db: DB, debut: string, fin: string): Promise<Occ[]> {
  const { data } = await allRows(db.from('recurring_occurrences')
    .select('date_attendue, montant_attendu, montant_recu, recu, recurring_deals!inner(closer_id, setter_id, client_name, annule_le, rembourse_le)')
    .gte('date_attendue', debut).lte('date_attendue', fin))
  return ((data ?? []) as any[]).flatMap(o => {
    const rd = Array.isArray(o.recurring_deals) ? o.recurring_deals[0] : o.recurring_deals
    if (!rd || rd.annule_le || rd.rembourse_le) return []
    return [{ date_attendue: o.date_attendue, montant_attendu: Number(o.montant_attendu ?? 0), montant_recu: o.montant_recu, recu: !!o.recu, closer_id: rd.closer_id, setter_id: rd.setter_id, client: rd.client_name ?? '' }]
  })
}

/** Cash moyen encaissé à la vente par membre (nouvelles ventes des 90 derniers jours). Repli : moyenne de l'équipe. */
export async function chargerCashParDeal(db: DB, depuis: string): Promise<{ closer: Map<string, number>; setter: Map<string, number>; equipe: number }> {
  const { data } = await allRows(db.from('cash_entries')
    .select('collected, close_type, notes, closed_by, set_by')
    .gte('entry_date', depuis).eq('is_refunded', false))
  const nouvelles = ((data ?? []) as any[]).filter(e =>
    e.close_type !== 'recurring' && !e.notes?.startsWith('Récurrent') && !e.notes?.startsWith('Versement récurrent') && (e.collected ?? 0) > 0)
  const moyenne = (col: 'closed_by' | 'set_by') => {
    const s = new Map<string, { t: number; n: number }>()
    for (const e of nouvelles) { if (!e[col]) continue; const x = s.get(e[col]) ?? { t: 0, n: 0 }; x.t += e.collected; x.n++; s.set(e[col], x) }
    return new Map([...s].filter(([, x]) => x.n >= 3).map(([k, x]) => [k, x.t / x.n]))
  }
  const equipe = nouvelles.length ? nouvelles.reduce((t, e) => t + e.collected, 0) / nouvelles.length : 0
  return { closer: moyenne('closed_by'), setter: moyenne('set_by'), equipe }
}

export function planSemaine(
  semaine: BlocObjectif, membre: { id: string; role: RoleVente }, versements: Occ[], cashParDeal: number,
): PlanSemaine {
  const col = membre.role === 'closer' ? 'closer_id' : 'setter_id'
  const miens = versements.filter(o => o[col] === membre.id && o.date_attendue >= semaine.fenetre.debut && o.date_attendue <= semaine.fenetre.fin)
  const aRecevoir = miens.filter(o => !o.recu).reduce((t, o) => t + o.montant_attendu, 0)
  const objectif = semaine.cible.cash
  const encaisse = semaine.reel.cash
  const reste = Math.max(0, objectif - encaisse - aRecevoir)
  return {
    debut: semaine.fenetre.debut, fin: semaine.fenetre.fin,
    objectif, encaisse, aRecevoir, reste, cashParDeal: Math.round(cashParDeal),
    versements: miens.map(o => ({ client: o.client, date: o.date_attendue, montant: o.recu ? (o.montant_recu ?? o.montant_attendu) : o.montant_attendu, recu: o.recu }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    dealsNecessaires: objectif > 0 && cashParDeal > 0 ? Math.ceil(reste / cashParDeal) : null,
    dealsFaits: semaine.reel.ventes,
  }
}
