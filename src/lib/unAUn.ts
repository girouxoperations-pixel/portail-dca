// 1:1 hebdomadaire : les chiffres de la semaine revue (la semaine qui précède le 1:1), comparés à l'objectif et à l'équipe,
// la tendance sur 4 semaines, le levier, et les engagements pris au 1:1 précédent.

import { allRows } from '@/lib/supabase/fetchAll'
import type { createAdminClient } from '@/lib/supabase/admin'
import { fenetre, cibleDe, chargerDonnees, reelDe, joursKPI, resumeKPI, type ObjectifRow, type RoleVente } from '@/lib/objectifs'

type DB = ReturnType<typeof createAdminClient>
const d = (s: string) => new Date(s + 'T00:00:00Z')
const plus = (s: string, n: number) => { const x = d(s); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
export const lundiDe = (s: string) => plus(s, -((d(s).getUTCDay() + 6) % 7))
const recurrent = (e: { close_type: string | null; notes: string | null }) =>
  e.close_type === 'recurring' || !!e.notes?.startsWith('Récurrent') || !!e.notes?.startsWith('Versement récurrent')
const div = (a: number, b: number) => (b > 0 ? a / b : null)

export interface Engagement { texte: string; fait: boolean }
export interface UnAUnRow { id: string; semaine: string; notes: string | null; engagements: Engagement[]; points_forts: string | null; a_travailler: string | null; maj: string }
export interface Taux { label: string; moi: number | null; equipe: number | null; format: 'pct' | 'nombre' }

export interface DonneesUnAUn {
  membre: { id: string; nom: string; role: RoleVente }
  semaine: string                 // lundi du 1:1
  revue: { debut: string; fin: string }
  cash: number; objectif: number; ventes: number; objectifVentes: number
  joursAtteints: { atteints: number; total: number }
  rang: { position: number; sur: number }
  tendance: { debut: string; valeur: number }[]   // 4 semaines (cash closers, RDV setters)
  taux: Taux[]
  levier: string | null
  courant: UnAUnRow | null
  precedent: UnAUnRow | null
  historique: UnAUnRow[]
}

export async function chargerUnAUn(db: DB, membre: { id: string; nom: string; role: RoleVente }, semaine: string, aujourdhui: string): Promise<DonneesUnAUn> {
  const closer = membre.role === 'closer'
  const revueDebut = plus(semaine, -7), revueFin = plus(semaine, -1)
  const f = { ...fenetre('semaine', revueDebut, aujourdhui) }
  const debut4 = plus(semaine, -28)
  const col = closer ? 'closed_by' : 'set_by'

  const { data: profils } = await db.from('profiles').select('id, full_name, role, roles, active').eq('active', true)
  const equipe = (profils ?? []).filter(p => { const r = [p.role, ...((p.roles ?? []) as string[])]; return !r.includes('admin') && r.includes(membre.role) && (closer ? !r.includes('setter') : true) }).map(p => p.id as string)
  const ids = Array.from(new Set([...equipe, membre.id]))

  const [donnees, { data: objRows }, { data: act }, { data: ventes }, { data: lignes }] = await Promise.all([
    chargerDonnees(db, revueDebut, revueFin, ids),
    db.from('objectifs_vente').select('user_id, periode, debut, cash, ventes, rdv, paie, confirmations').in('user_id', ids).lte('debut', revueFin),
    closer
      ? allRows(db.from('closer_entries').select('user_id, entry_date, scheduled_calls, show_calls, pitch_calls').gte('entry_date', debut4).lte('entry_date', revueFin).in('user_id', ids))
      : allRows(db.from('setter_entries').select('user_id, entry_date, attempts, contacts, rdv_booked, rdv_agenda, showed, confirmations').gte('entry_date', debut4).lte('entry_date', revueFin).in('user_id', ids)),
    allRows(db.from('cash_entries').select(`entry_date, collected, close_type, notes, ${col}`).gte('entry_date', debut4).lte('entry_date', revueFin).eq('is_refunded', false)),
    db.from('un_a_un').select('id, semaine, notes, engagements, points_forts, a_travailler, maj').eq('user_id', membre.id).order('semaine', { ascending: false }).limit(12),
  ])
  const rows = (objRows ?? []) as ObjectifRow[]
  const mesRows = rows.filter(r => r.user_id === membre.id)
  const { cible } = cibleDe(f, mesRows)
  const reel = reelDe(donnees, f, membre, aujourdhui)

  // Rang dans l'équipe (cash de la semaine revue)
  const cashDe = (id: string, de: string, a: string) => ((ventes ?? []) as any[]).filter(e => e[col] === id && e.entry_date >= de && e.entry_date <= a).reduce((t, e) => t + (e.collected ?? 0), 0)
  const classement = ids.map(id => ({ id, c: cashDe(id, revueDebut, revueFin) })).sort((a, b) => b.c - a.c)

  // Taux de la semaine revue : elle vs l'équipe
  const somme = (id: string | null) => {
    const s = { a: 0, b: 0, c: 0, dd: 0, e: 0, conf: 0, v: 0 }
    for (const x of (act ?? []) as any[]) {
      if (x.entry_date < revueDebut || (id && x.user_id !== id)) continue
      if (closer) { s.a += x.scheduled_calls ?? 0; s.b += x.show_calls ?? 0; s.c += x.pitch_calls ?? 0 }
      else { s.a += x.attempts ?? 0; s.b += x.contacts ?? 0; s.c += x.rdv_booked ?? 0; s.dd += x.rdv_agenda ?? 0; s.e += x.showed ?? 0; s.conf += x.confirmations ?? 0 }
    }
    s.v = ((ventes ?? []) as any[]).filter(e => e.entry_date >= revueDebut && !recurrent(e) && (id ? e[col] === id : ids.includes(e[col]))).length
    return s
  }
  const m = somme(membre.id), eq = somme(null), n = ids.length || 1
  const taux: Taux[] = closer
    ? [
        { label: 'RDV prévus', moi: m.a, equipe: eq.a / n, format: 'nombre' },
        { label: 'Taux de show', moi: div(m.b, m.a), equipe: div(eq.b, eq.a), format: 'pct' },
        { label: 'Taux de pitch', moi: div(m.c, m.b), equipe: div(eq.c, eq.b), format: 'pct' },
        { label: 'Taux de closing', moi: div(m.v, m.b), equipe: div(eq.v, eq.b), format: 'pct' },
      ]
    : [
        { label: 'Appels', moi: m.a, equipe: eq.a / n, format: 'nombre' },
        { label: 'Taux de contact', moi: div(m.b, m.a), equipe: div(eq.b, eq.a), format: 'pct' },
        { label: 'Taux de booking', moi: div(m.c, m.b), equipe: div(eq.c, eq.b), format: 'pct' },
        { label: 'Show de ses RDV', moi: div(m.e, m.dd), equipe: div(eq.e, eq.dd), format: 'pct' },
        { label: 'Confirmations webi', moi: m.conf, equipe: eq.conf / n, format: 'nombre' },
      ]

  // Levier : le taux le plus loin sous l'équipe
  const pct = (x: number) => `${Math.round(x * 100)} %`
  const candidats = taux.filter(t => t.format === 'pct' && t.moi !== null && t.equipe !== null && t.equipe > 0 && t.moi < t.equipe * 0.85)
    .sort((a, b) => a.moi! / a.equipe! - b.moi! / b.equipe!)
  const volume = taux[0]
  const levier = candidats.length
    ? `${candidats[0].label} à ${pct(candidats[0].moi!)}, contre ${pct(candidats[0].equipe!)} pour l'équipe : c'est le sujet prioritaire de la semaine.`
    : volume.moi !== null && volume.equipe !== null && volume.moi < volume.equipe * 0.8
      ? `Ses taux sont bons, mais son volume (${Math.round(volume.moi)} ${volume.label.toLowerCase()}) est sous la moyenne de l'équipe (${Math.round(volume.equipe)}) : c'est le levier.`
      : null

  // Tendance 4 semaines
  const tendance = [3, 2, 1, 0].map(k => {
    const de = plus(revueDebut, -7 * k), a = plus(de, 6)
    const valeur = closer ? cashDe(membre.id, de, a)
      : ((act ?? []) as any[]).filter(x => x.user_id === membre.id && x.entry_date >= de && x.entry_date <= a).reduce((t, x) => t + (x.rdv_booked ?? 0), 0)
    return { debut: de, valeur: Math.round(valeur) }
  })

  const kpi = resumeKPI(joursKPI(donnees, membre, rows, revueDebut, revueFin, aujourdhui), revueDebut, revueFin)
  const toutes = ((lignes ?? []) as any[]).map(l => ({ ...l, engagements: Array.isArray(l.engagements) ? l.engagements : [] })) as UnAUnRow[]

  return {
    membre, semaine, revue: { debut: revueDebut, fin: revueFin },
    cash: Math.round(reel.cash), objectif: Math.round(cible.cash), ventes: reel.ventes, objectifVentes: Math.round(cible.ventes * 10) / 10,
    joursAtteints: { atteints: kpi.atteints, total: kpi.total },
    rang: { position: classement.findIndex(c => c.id === membre.id) + 1, sur: classement.length },
    tendance, taux, levier,
    courant: toutes.find(l => l.semaine === semaine) ?? null,
    precedent: toutes.find(l => l.semaine < semaine) ?? null,
    historique: toutes.filter(l => l.semaine !== semaine),
  }
}
