// Une journée normale : moyennes du même jour de la semaine sur les 12 dernières semaines, et le rythme des RDV selon l'heure.
import { allRows } from '@/lib/supabase/fetchAll'
import type { createAdminClient } from '@/lib/supabase/admin'
import { enConge } from '@/lib/conges'

type DB = ReturnType<typeof createAdminClient>
const SEMAINES = 12
const MIN_JOURS = 4                    // en dessous, pas assez d'historique pour parler d'habitude
const plus = (s: string, n: number) => { const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const dowDe = (j: string) => new Date(j + 'T00:00:00Z').getUTCDay()
const heureQC = (iso: string) => Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'America/Toronto' }).format(new Date(iso)))
/** Jours au même rythme : lundi à jeudi, vendredi (commence plus tôt), samedi, dimanche. */
const groupe = (dow: number) => (dow >= 1 && dow <= 4 ? 1 : dow)

export interface Habitudes {
  rdv: number | null                   // RDV bookés par l'équipe, moyenne du jour
  deals: number | null                 // deals closés, moyenne du jour
  courbe: number[] | null              // part des RDV déjà bookés à la fin de chaque heure (0 à 23)
}

/** Part des RDV normalement bookés à une heure décimale (13,5 = 13 h 30). */
export function partBookee(courbe: number[], h: number): number {
  const i = Math.min(23, Math.max(0, Math.floor(h))), avant = i ? courbe[i - 1] : 0
  return avant + (courbe[i] - avant) * Math.min(1, h - i)
}

/** Parts cumulées par heure. Les annulations comptent en moins, sans jamais faire reculer la courbe. */
export function courbeDe(lignes: { heure: number; n: number }[]): number[] | null {
  const total = lignes.reduce((t, l) => t + l.n, 0)
  if (total < 30) return null
  let cumul = 0, max = 0
  return Array.from({ length: 24 }, (_, h) => {
    cumul += lignes.filter(l => l.heure === h).reduce((t, l) => t + l.n, 0)
    max = Math.max(max, Math.min(1, cumul / total))
    return max
  })
}

export async function chargerHabitudes(db: DB, jour: string, estDeal: (e: { client_name: string | null; close_type: string | null; notes: string | null }) => boolean): Promise<Habitudes> {
  const memes = Array.from({ length: SEMAINES }, (_, i) => plus(jour, -7 * (i + 1)))
  const rythme = Array.from({ length: SEMAINES * 7 }, (_, i) => plus(jour, -(i + 1))).filter(j => groupe(dowDe(j)) === groupe(dowDe(jour)))
  const joursDeals = memes.filter(j => !enConge('closer', j))
  const [rdvR, dealsR, heuresR] = await Promise.all([
    allRows(db.from('setter_entries').select('entry_date, rdv_booked').in('entry_date', memes)),
    allRows(db.from('cash_entries').select('entry_date, client_name, close_type, notes').in('entry_date', joursDeals).eq('is_refunded', false)),
    allRows(db.from('rdv_bookes_heures').select('booke_le, n').in('jour', rythme)),
  ])
  const erreur = [rdvR, dealsR, heuresR].map(r => r.error).find(Boolean)
  if (erreur) throw new Error(erreur.message)

  // Une journée sans aucun RDV pour toute l'équipe est un jour de congé des setters : elle ne compte pas
  const parJour = new Map<string, number>()
  for (const e of rdvR.data ?? []) parJour.set(e.entry_date, (parJour.get(e.entry_date) ?? 0) + (Number(e.rdv_booked) || 0))
  const totaux = [...parJour.values()].filter(n => n > 0)
  const nbDeals = (dealsR.data ?? []).filter(estDeal).length
  const moyenneDeals = joursDeals.length >= MIN_JOURS ? nbDeals / joursDeals.length : 0
  return {
    rdv: totaux.length >= MIN_JOURS ? totaux.reduce((t, n) => t + n, 0) / totaux.length : null,
    deals: moyenneDeals >= 1 ? moyenneDeals : null,
    courbe: courbeDe((heuresR.data ?? []).map(l => ({ heure: heureQC(l.booke_le), n: Number(l.n) }))),
  }
}
