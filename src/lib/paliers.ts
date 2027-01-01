// Paliers de carrière (Recrue → Confirmée → Senior → Leader) et Club du cash généré (100 k → 5 M).
// Le cash compté est le cash collecté (hors taxes, ventes non remboursées) des ventes où la fille est
// closer (closers) ou setter (setters), récurrents compris, depuis son arrivée.

import { allRows } from '@/lib/supabase/fetchAll'
import type { createAdminClient } from '@/lib/supabase/admin'
import { fenetre, cibleDe, type ObjectifRow, type RoleVente } from '@/lib/objectifs'

type DB = ReturnType<typeof createAdminClient>

import { CLUB, type NiveauConfig, type Critere, type PalierClub, type ProgresMembre } from '@/lib/paliersCommun'
export { CLUB, nomPalier, type NiveauConfig, type Critere, type PalierClub, type ProgresMembre } from '@/lib/paliersCommun'

const d = (s: string) => new Date(s + 'T00:00:00Z')
const moisEntre = (a: string, b: string) => {
  const x = d(a), y = d(b)
  let m = (y.getUTCFullYear() - x.getUTCFullYear()) * 12 + y.getUTCMonth() - x.getUTCMonth()
  if (y.getUTCDate() < x.getUTCDate()) m--
  return Math.max(0, m)
}

export async function chargerNiveaux(db: DB): Promise<NiveauConfig[]> {
  const { data } = await db.from('niveaux_vente').select('*').order('role').order('niveau')
  return ((data ?? []) as any[]).map(r => ({ ...r, cash_cumule: +r.cash_cumule, cash_moyen_3m: +r.cash_moyen_3m })) as NiveauConfig[]
}

export async function chargerPaliers(db: DB, membres: { id: string; nom: string; role: RoleVente }[], aujourdhui: string): Promise<{ progres: ProgresMembre[]; niveaux: NiveauConfig[] }> {
  const ids = membres.map(m => m.id)
  if (!ids.length) return { progres: [], niveaux: await chargerNiveaux(db) }

  const [niveaux, cashC, cashS, prem1, prem2, { data: obj }, { data: nom }, { data: rem }, { data: avant }] = await Promise.all([
    chargerNiveaux(db),
    allRows(db.from('cash_entries').select('entry_date, collected, closed_by').eq('is_refunded', false).in('closed_by', ids)),
    allRows(db.from('cash_entries').select('entry_date, collected, set_by').eq('is_refunded', false).in('set_by', ids)),
    allRows(db.from('closer_entries').select('user_id, entry_date').in('user_id', ids).order('entry_date').limit(5000)),
    allRows(db.from('setter_entries').select('user_id, entry_date').in('user_id', ids).order('entry_date').limit(5000)),
    db.from('objectifs_vente').select('user_id, periode, debut, cash, ventes, rdv, paie, confirmations').in('user_id', ids).in('periode', ['mois', 'annee']),
    db.from('niveaux_membres').select('user_id, nomme_leader').in('user_id', ids),
    db.from('club_remises').select('user_id, palier, remis_le, cadeau').in('user_id', ids),
    // Cash d'avant la plateforme (janvier à avril 2026), repris du fichier Cash Collect : un total par mois
    db.from('cash_avant_plateforme').select('user_id, role, fin_mois, cash').in('user_id', ids),
  ])

  const progres = membres.map((m): ProgresMembre => {
    const closer = m.role === 'closer'
    const ventes = ((closer ? cashC.data : cashS.data) ?? [] as any[])
      .filter((e: any) => (closer ? e.closed_by : e.set_by) === m.id)
      .map((e: any) => ({ date: e.entry_date as string, cash: Number(e.collected ?? 0) }))
      .concat((avant ?? []).filter(a => a.user_id === m.id && a.role === m.role).map(a => ({ date: a.fin_mois as string, cash: Number(a.cash) })))
      .sort((a, b) => a.date.localeCompare(b.date))
    const stats = ((closer ? prem1.data : prem2.data) ?? [] as any[]).filter((e: any) => e.user_id === m.id).map((e: any) => e.entry_date as string)
    const debut = [ventes[0]?.date, stats.sort()[0]].filter(Boolean).sort()[0] ?? null
    const anciennete = debut ? moisEntre(debut, aujourdhui) : 0

    // Cumul et dates des paliers du Club
    let cumul = 0
    const atteintLe = new Map<number, string>()
    for (const v of ventes) {
      cumul += v.cash
      for (const p of CLUB) if (cumul >= p && !atteintLe.has(p)) atteintLe.set(p, v.date)
    }

    // ── Niveau de l'année : tout se compte sur l'année civile, et se regagne chaque année ──
    const rows = ((obj ?? []) as ObjectifRow[]).filter(r => r.user_id === m.id)
    const parMois = new Map<string, number>()
    for (const v of ventes) parMois.set(v.date.slice(0, 7), (parMois.get(v.date.slice(0, 7)) ?? 0) + v.cash)
    const nommeLeader = !!(nom ?? []).find(n => n.user_id === m.id)?.nomme_leader
    const cfg = niveaux.filter(n => n.role === m.role).sort((a, b) => a.niveau - b.niveau)

    const evaluer = (an: number, ref: string) => {
      const debutAn = `${an}-01-01`
      const depart = debut && debut > debutAn ? debut : debutAn
      const cashAn = ventes.filter(v => v.date >= debutAn && v.date <= ref).reduce((t, v) => t + v.cash, 0)
      const mois = Math.max(1, (Date.parse(ref) - Date.parse(depart)) / 86_400_000 / 30.44)
      const moyenne = cashAn / mois
      let atteints = 0, evalues = 0
      for (let mo = 1; mo <= 12; mo++) {
        const ym = `${an}-${String(mo).padStart(2, '0')}`
        if (ym > ref.slice(0, 7) || (debut && ym < debut.slice(0, 7))) continue
        const c = cibleDe(fenetre('mois', `${ym}-01`, ref), rows).cible.cash
        if (c <= 0) continue
        const reussi = (parMois.get(ym) ?? 0) >= c
        if (ym === ref.slice(0, 7) && !reussi) continue      // le mois en cours compte seulement s'il est déjà atteint
        evalues++; if (reussi) atteints++
      }
      const criteres = (n: NiveauConfig): Critere[] => {
        const c: Critere[] = []
        if (n.cash_cumule) c.push({ label: `Cash généré en ${an}`, actuel: Math.round(cashAn), requis: n.cash_cumule, format: 'argent', ok: cashAn >= n.cash_cumule })
        if (n.cash_moyen_3m) c.push({ label: `Moyenne par mois en ${an}`, actuel: Math.round(moyenne), requis: n.cash_moyen_3m, format: 'argent', ok: moyenne >= n.cash_moyen_3m })
        if (n.mois_atteints) {
          const requis = Math.min(n.mois_atteints, evalues)
          c.push({
            label: `Mois où l'objectif est atteint en ${an}`, actuel: atteints, requis: n.mois_atteints, format: 'nombre',
            ok: atteints >= requis, note: evalues < n.mois_atteints ? (evalues ? `${evalues} mois avec un objectif fixé jusqu'ici` : 'aucun objectif fixé : ne compte pas encore') : undefined,
          })
        }
        return c
      }
      let actuel = cfg[0] ?? { niveau: 1, nom: 'Recrue' } as NiveauConfig
      for (const n of cfg) {
        if (n.nomination) { if (nommeLeader) actuel = n; continue }
        if (criteres(n).every(c => c.ok)) actuel = n; else break
      }
      if (nommeLeader) actuel = cfg.find(n => n.nomination) ?? actuel
      return { actuel, criteres, cashAn, moyenne, atteints, evalues, mois }
    }

    const an = Number(aujourdhui.slice(0, 4))
    const cetteAnnee = evaluer(an, aujourdhui)
    const anPasse = debut && debut < `${an}-01-01` ? evaluer(an - 1, `${an - 1}-12-31`).actuel : null
    const actuel = cetteAnnee.actuel
    const suivant = cfg.find(n => n.niveau > actuel.niveau)
    const prochain = suivant ? {
      niveau: suivant.niveau, nom: suivant.nom, criteres: cetteAnnee.criteres(suivant), nomination: suivant.nomination,
      eligible: cetteAnnee.criteres(suivant).every(c => c.ok),
    } : null
    const moyenne3m = cetteAnnee.moyenne
    const comptes = { length: Math.round(cetteAnnee.mois) }
    const atteints = cetteAnnee.atteints, evalues = cetteAnnee.evalues

    const remises = (rem ?? []).filter(r => r.user_id === m.id)
    const club: PalierClub[] = CLUB.map(p => {
      const r = remises.find(x => Number(x.palier) === p)
      return { palier: p, atteintLe: atteintLe.get(p) ?? null, remis: r ? { remis_le: r.remis_le, cadeau: r.cadeau } : null }
    })
    const suivantP = CLUB.find(p => cumul < p)
    const base = [...CLUB].reverse().find(p => cumul >= p) ?? 0
    return {
      membre: m, debut, anciennete, cumul: Math.round(cumul), moyenne3m: Math.round(moyenne3m), moisCompte: comptes.length,
      atteints: { atteints, evalues }, niveau: { niveau: actuel.niveau, nom: actuel.nom }, prochain, nommeLeader, club,
      annee: an, cashAnnee: Math.round(cetteAnnee.cashAn), niveauAnPasse: anPasse ? { niveau: anPasse.niveau, nom: anPasse.nom } : null,
      prochainPalier: suivantP ? { palier: suivantP, reste: Math.round(suivantP - cumul), progres: (cumul - base) / (suivantP - base), base } : null,
      aRemettre: club.filter(c => c.atteintLe && !c.remis).map(c => c.palier),
    }
  })
  return { progres, niveaux }
}

