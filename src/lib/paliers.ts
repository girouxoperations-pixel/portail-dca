// Club du cash généré (100 k → 5 M).
// Le cash compté est le cash collecté (hors taxes, ventes non remboursées) des ventes où la fille est
// closer (closers) ou setter (setters), récurrents compris. Le Club compte à partir du 1er janvier 2027.

import { allRows } from '@/lib/supabase/fetchAll'
import type { createAdminClient } from '@/lib/supabase/admin'
import type { RoleVente } from '@/lib/objectifs'

type DB = ReturnType<typeof createAdminClient>

import { CLUB, CLUB_DEPUIS, type PalierClub, type ProgresMembre } from '@/lib/paliersCommun'
export { CLUB, nomPalier, type PalierClub, type ProgresMembre } from '@/lib/paliersCommun'

const d = (s: string) => new Date(s + 'T00:00:00Z')
const moisEntre = (a: string, b: string) => {
  const x = d(a), y = d(b)
  let m = (y.getUTCFullYear() - x.getUTCFullYear()) * 12 + y.getUTCMonth() - x.getUTCMonth()
  if (y.getUTCDate() < x.getUTCDate()) m--
  return Math.max(0, m)
}

export async function chargerPaliers(db: DB, membres: { id: string; nom: string; role: RoleVente }[], aujourdhui: string): Promise<{ progres: ProgresMembre[] }> {
  const ids = membres.map(m => m.id)
  if (!ids.length) return { progres: [] }

  const [cashC, cashS, prem1, prem2, { data: rem }] = await Promise.all([
    allRows(db.from('cash_entries').select('entry_date, collected, closed_by').eq('is_refunded', false).in('closed_by', ids)),
    allRows(db.from('cash_entries').select('entry_date, collected, set_by').eq('is_refunded', false).in('set_by', ids)),
    allRows(db.from('closer_entries').select('user_id, entry_date').in('user_id', ids).order('entry_date').limit(5000)),
    allRows(db.from('setter_entries').select('user_id, entry_date').in('user_id', ids).order('entry_date').limit(5000)),
    db.from('club_remises').select('user_id, palier, remis_le, cadeau').in('user_id', ids),
  ])

  const progres = membres.map((m): ProgresMembre => {
    const closer = m.role === 'closer'
    const ventes = ((closer ? cashC.data : cashS.data) ?? [] as any[])
      .filter((e: any) => (closer ? e.closed_by : e.set_by) === m.id)
      .map((e: any) => ({ date: e.entry_date as string, cash: Number(e.collected ?? 0) }))
      .sort((a, b) => a.date.localeCompare(b.date))
    const stats = ((closer ? prem1.data : prem2.data) ?? [] as any[]).filter((e: any) => e.user_id === m.id).map((e: any) => e.entry_date as string)
    const debut = [ventes[0]?.date, stats.sort()[0]].filter(Boolean).sort()[0] ?? null
    const anciennete = debut ? moisEntre(debut, aujourdhui) : 0

    // Cumul et dates des paliers du Club
    let cumul = 0
    const atteintLe = new Map<number, string>()
    for (const v of ventes) {
      if (v.date < CLUB_DEPUIS) continue
      cumul += v.cash
      for (const p of CLUB) if (cumul >= p && !atteintLe.has(p)) atteintLe.set(p, v.date)
    }

    const remises = (rem ?? []).filter(r => r.user_id === m.id)
    const club: PalierClub[] = CLUB.map(p => {
      const r = remises.find(x => Number(x.palier) === p)
      return { palier: p, atteintLe: atteintLe.get(p) ?? null, remis: r ? { remis_le: r.remis_le, cadeau: r.cadeau } : null }
    })
    const suivantP = CLUB.find(p => cumul < p)
    const base = [...CLUB].reverse().find(p => cumul >= p) ?? 0
    return {
      membre: m, debut, anciennete, cumul: Math.round(cumul), club,
      prochainPalier: suivantP ? { palier: suivantP, reste: Math.round(suivantP - cumul), progres: (cumul - base) / (suivantP - base), base } : null,
      aRemettre: club.filter(c => c.atteintLe && !c.remis).map(c => c.palier),
    }
  })
  return { progres }
}

