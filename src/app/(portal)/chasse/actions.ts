'use server'

import { revalidatePath }    from 'next/cache'
import { createClient }      from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { calculerDuel, calculerCerf, classerJoueuses, cashEffectif, type PlayerScore } from '@/lib/chasse/engine'
import type { ChassConfig, Player, WeekConfig, Duel } from '@/lib/chasse/types'
import { allRows } from '@/lib/supabase/fetchAll'

async function requireAdmin() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifié')
  const { data: p } = await supabase.from('profiles').select('roles,role').eq('id', user.id).single()
  const roles = (p?.roles ?? [p?.role ?? '']) as string[]
  if (!roles.some(r => ['admin','csm','head_csm'].includes(r))) throw new Error('Non autorisé')
  return user.id
}

// ── Lecture config ────────────────────────────────────────────────────

export async function getChassData() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifié')

  const { data: profil } = await supabase.from('profiles').select('roles,role,full_name').eq('id', user.id).single()
  const roles = (profil?.roles ?? [profil?.role ?? '']) as string[]
  const isAdmin = roles.some(r => ['admin','csm','head_csm'].includes(r))

  const db = createAdminClient()

  const [
    { data: config },
    { data: players },
    { data: weeks },
    { data: duels },
    { data: monthlyResults },
    { data: setterResults },
  ] = await Promise.all([
    db.from('chasse_config').select('*').single(),
    db.from('chasse_players').select('*, profiles(full_name, role)').order('created_at'),
    db.from('chasse_weeks').select('*').order('week_number'),
    db.from('chasse_duels').select('*').order('created_at'),
    db.from('chasse_monthly_results').select('*').order('month').order('rank'),
    db.from('chasse_setter_results').select('*').order('rank'),
  ])

  return { config, players, weeks, duels, monthlyResults, setterResults, isAdmin, userId: user.id }
}

// ── Cash depuis cash_entries pour une semaine ─────────────────────────

// Étend weekEnd au samedi inclus (les ventes du samedi comptent)
function weekEndSat(weekEnd: string): string {
  const d = new Date(weekEnd + 'T12:00:00')
  d.setDate(d.getDate() + 1)
  return d.toISOString().split('T')[0]
}

// Un versement récurrent (type « recurring » ou note « Récurrent… » / « Versement récurrent… ») ne compte jamais.
function estRecurrent(e: { close_type: string | null; notes: string | null }): boolean {
  return e.close_type === 'recurring' || !!e.notes?.startsWith('Récurrent') || !!e.notes?.startsWith('Versement récurrent')
}

// TWIST de la semaine : closer dont les deals ne comptent pas pour les setters (null = pas de twist)
async function closerExcluTwist(db: ReturnType<typeof createAdminClient>, weekStart: string): Promise<string | null> {
  const { data } = await db.from('chasse_weeks').select('twist_exclure_closer').eq('week_start', weekStart).maybeSingle()
  return (data?.twist_exclure_closer as string | null) ?? null
}

export async function getCashJoueuses(weekStart: string, weekEnd: string): Promise<{
  closerCash: Record<string, number>
  setterCash: Record<string, number>
}> {
  const db = createAdminClient()
  const exclu = await closerExcluTwist(db, weekStart)

  const { data: entries } = await allRows(db
    .from('cash_entries')
    .select('closed_by, set_by, collected, close_type, notes')
    .gte('entry_date', weekStart)
    .lte('entry_date', weekEndSat(weekEnd))
    .eq('is_refunded', false))

  const closerCash: Record<string, number> = {}
  const setterCash: Record<string, number> = {}

  for (const e of entries ?? []) {
    // Hunting Season : seulement le nouveau cash collect. Aucun versement récurrent ne compte,
    // même si le plan a commencé cette semaine.
    if (estRecurrent(e)) continue

    if (e.closed_by) closerCash[e.closed_by] = (closerCash[e.closed_by] ?? 0) + (e.collected ?? 0)
    // TWIST : le cash d'un deal de la closer exclue ne compte pas pour la setter
    if (e.set_by && !(exclu && e.closed_by === exclu)) setterCash[e.set_by] = (setterCash[e.set_by] ?? 0) + (e.collected ?? 0)
  }

  return { closerCash, setterCash }
}

// ── Breakdown détaillé du cash d'une joueuse pour une semaine ─────────

export interface CashBreakdownEntry {
  id:          string
  client_name: string | null
  entry_date:  string
  collected:   number
  close_type:  string | null
  notes:       string | null
}

export async function getCashBreakdown(
  profileId: string,
  groupe:    'closer' | 'setter',
  weekStart: string,
  weekEnd:   string,
): Promise<CashBreakdownEntry[]> {
  const db = createAdminClient()

  const col = groupe === 'closer' ? 'closed_by' : 'set_by'
  const exclu = groupe === 'setter' ? await closerExcluTwist(db, weekStart) : null

  const { data: entries } = await allRows(db
    .from('cash_entries')
    .select('id, client_name, entry_date, collected, close_type, notes, closed_by')
    .eq(col, profileId)
    .gte('entry_date', weekStart)
    .lte('entry_date', weekEndSat(weekEnd))
    .eq('is_refunded', false)
    .order('entry_date', { ascending: true }))

  return (entries ?? []).filter(e => !estRecurrent(e) && !(exclu && e.closed_by === exclu)).map(e => ({
    id:          e.id,
    client_name: e.client_name,
    entry_date:  e.entry_date,
    collected:   e.collected ?? 0,
    close_type:  e.close_type,
    notes:       e.notes,
  }))
}

// ── Sauvegarder override de cash ──────────────────────────────────────

export async function sauvegarderOverride(
  duelId:       string,
  player:       '1' | '2',
  cash:         number,
  reason:       string,
) {
  const adminId = await requireAdmin()
  const db = createAdminClient()

  const { data: duel } = await db.from('chasse_duels').select('player1_cash_override,player2_cash_override,player1_id,player2_id').eq('id', duelId).single()
  if (!duel) throw new Error('Duel introuvable')

  const field = player === '1' ? 'player1_cash_override' : 'player2_cash_override'
  const playerId = player === '1' ? duel.player1_id : duel.player2_id

  await db.from('chasse_overrides_log').insert({
    duel_id:       duelId,
    player_id:     playerId,
    original_cash: player === '1' ? duel.player1_cash_override : duel.player2_cash_override,
    new_cash:      cash,
    reason:        reason.trim() || null,
    changed_by:    adminId,
  })

  await db.from('chasse_duels').update({ [field]: cash, override_note: reason.trim() || null }).eq('id', duelId)
  revalidatePath('/chasse')
}

// ── Confirmer la semaine ──────────────────────────────────────────────

// ── TWIST ─────────────────────────────────────────────────────────────
// Le nouveau cash collect des setters venant des deals d'une closer ne compte pas pour la semaine.

export async function activerTwist(weekId: string, closerProfileId: string) {
  await requireAdmin()
  const db = createAdminClient()
  const { data: w } = await db.from('chasse_weeks').select('status').eq('id', weekId).single()
  if (w?.status === 'confirmed') throw new Error('Semaine déjà confirmée : le twist ne peut plus changer le résultat')
  const { error } = await db.from('chasse_weeks')
    .update({ twist_exclure_closer: closerProfileId, twist_active_le: new Date().toISOString() }).eq('id', weekId)
  if (error) throw new Error(error.message)
  revalidatePath('/chasse')
}

export async function annulerTwist(weekId: string) {
  await requireAdmin()
  const db = createAdminClient()
  const { data: w } = await db.from('chasse_weeks').select('status').eq('id', weekId).single()
  if (w?.status === 'confirmed') throw new Error('Semaine déjà confirmée')
  const { error } = await db.from('chasse_weeks').update({ twist_exclure_closer: null, twist_active_le: null }).eq('id', weekId)
  if (error) throw new Error(error.message)
  revalidatePath('/chasse')
}

export async function confirmerSemaine(weekId: string, weekStart: string, weekEnd: string) {
  const adminId = await requireAdmin()
  const db = createAdminClient()

  const { closerCash, setterCash } = await getCashJoueuses(weekStart, weekEnd)
  const { data: players } = await db.from('chasse_players').select('id, profile_id, groupe, status')
  const { data: weekData } = await db.from('chasse_weeks').select('month').eq('id', weekId).single()
  const weekMonth = weekData?.month ?? 10

  if (weekMonth >= 11) {
    // ── Format combiné Nov/Dec : tous ensemble, 2/1/0.5/0/0 pts ────────
    const COMBINED_POINTS = [2, 1, 0.5, 0, 0]
    const activePlayers = (players ?? []).filter(p => p.status === 'active')
    const ranked = activePlayers
      .map(p => ({
        playerId: p.id,
        cash: p.groupe === 'closer' ? (closerCash[p.profile_id] ?? 0) : (setterCash[p.profile_id] ?? 0),
      }))
      .sort((a, b) => b.cash - a.cash)

    for (let i = 0; i < ranked.length; i++) {
      await db.from('chasse_setter_results').upsert({
        week_id:      weekId,
        player_id:    ranked[i].playerId,
        cash:         ranked[i].cash,
        points:       COMBINED_POINTS[i] ?? 0,
        rank:         i + 1,
        is_confirmed: true,
      }, { onConflict: 'week_id,player_id' })
    }
  } else {
    // ── Format Octobre : duels closers + groupe setters ──────────────────
    const { data: allDuels } = await db.from('chasse_duels').select('*').eq('week_id', weekId)
    const closerDuels = (allDuels ?? []).filter(d => d.groupe === 'closer')

    for (const duel of closerDuels) {
      const p1Profile = players?.find(p => p.id === duel.player1_id)?.profile_id
      const p2Profile = players?.find(p => p.id === duel.player2_id)?.profile_id

      const cash1 = cashEffectif(p1Profile ? (closerCash[p1Profile] ?? 0) : 0, duel.player1_cash_override)
      const cash2 = duel.is_cerf
        ? 0
        : cashEffectif(p2Profile ? (closerCash[p2Profile] ?? 0) : 0, duel.player2_cash_override)

      let result
      if (duel.is_cerf) {
        result = calculerCerf(cash1, duel.cerf_target ?? 0)
      } else {
        result = calculerDuel(cash1, cash2)
      }

      const winnerId = result.winnerId === 'p1' ? duel.player1_id
                     : result.winnerId === 'p2' ? duel.player2_id
                     : null

      await db.from('chasse_duels').update({
        player1_cash_override: duel.player1_cash_override ?? cash1,
        player2_cash_override: duel.is_cerf ? null : (duel.player2_cash_override ?? cash2),
        winner_id:   winnerId,
        points_p1:   result.pointsP1,
        points_p2:   result.pointsP2,
        is_confirmed: true,
      }).eq('id', duel.id)
    }

    const activeSetters = (players ?? []).filter(p => p.groupe === 'setter' && p.status === 'active')
    if (activeSetters.length > 0) {
      const ranked = activeSetters
        .map(p => ({ playerId: p.id, cash: setterCash[p.profile_id] ?? 0 }))
        .sort((a, b) => b.cash - a.cash)

      for (let i = 0; i < ranked.length; i++) {
        const points = i === 0 ? 1 : i === 1 ? 0.5 : 0
        await db.from('chasse_setter_results').upsert({
          week_id:      weekId,
          player_id:    ranked[i].playerId,
          cash:         ranked[i].cash,
          points,
          rank:         i + 1,
          is_confirmed: true,
        }, { onConflict: 'week_id,player_id' })
      }
    }
  }

  await db.from('chasse_weeks').update({
    status:       'confirmed',
    confirmed_by: adminId,
    confirmed_at: new Date().toISOString(),
  }).eq('id', weekId)

  revalidatePath('/chasse')
}

// ── Confirmer l'élimination mensuelle ────────────────────────────────

export async function confirmerElimination(month: number) {
  const adminId = await requireAdmin()
  const db = createAdminClient()

  const { data: players } = await db.from('chasse_players').select('*, profiles(full_name)').eq('status', 'active')
  if (!players) throw new Error('Aucune joueuse active')

  const { data: monthWeeks } = await db.from('chasse_weeks').select('id').eq('month', month)
  const monthWeekIds = (monthWeeks ?? []).map(w => w.id)
  const { data: setterResultsData } = await db
    .from('chasse_setter_results')
    .select('player_id, points, cash')
    .eq('is_confirmed', true)
    .in('week_id', monthWeekIds.length > 0 ? monthWeekIds : ['00000000-0000-0000-0000-000000000000'])

  if (month >= 11) {
    // ── Format combiné Nov/Dec : tout le monde ensemble ─────────────────
    const scores = (players ?? []).map(p => ({
      playerId:    p.id,
      groupe:      p.groupe as 'closer' | 'setter',
      nom:         (p.profiles as { full_name: string | null } | null)?.full_name ?? '?',
      totalPoints: (setterResultsData ?? []).filter(r => r.player_id === p.id).reduce((s, r) => s + (r.points ?? 0), 0),
      totalCash:   (setterResultsData ?? []).filter(r => r.player_id === p.id).reduce((s, r) => s + (r.cash ?? 0), 0),
    }))

    const sorted = [...scores].sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints
      return b.totalCash - a.totalCash
    })

    for (let i = 0; i < sorted.length; i++) {
      await db.from('chasse_monthly_results').upsert({
        month, groupe: sorted[i].groupe, player_id: sorted[i].playerId,
        total_points: sorted[i].totalPoints, total_cash: sorted[i].totalCash,
        rank: i + 1, eliminated: i === sorted.length - 1,
      }, { onConflict: 'month,groupe,player_id' })
    }

    if (sorted.length > 0) {
      const elimineeId = sorted[sorted.length - 1].playerId
      await db.from('chasse_players').update({ status: 'eliminated', eliminated_month: month }).eq('id', elimineeId)
    }
  } else {
    // ── Format Octobre : par groupe ──────────────────────────────────────
    const { data: duels } = await db
      .from('chasse_duels')
      .select('*, chasse_weeks!inner(month)')
      .eq('chasse_weeks.month', month)
      .eq('is_confirmed', true)

    for (const groupe of ['closer', 'setter'] as const) {
      const groupePlayers = players.filter(p => p.groupe === groupe)

      let scores: PlayerScore[]
      if (groupe === 'setter') {
        scores = groupePlayers.map(p => {
          const myResults = (setterResultsData ?? []).filter(r => r.player_id === p.id)
          return {
            playerId:    p.id,
            nom:         (p.profiles as { full_name: string | null } | null)?.full_name ?? '?',
            totalPoints: myResults.reduce((s, r) => s + (r.points ?? 0), 0),
            totalCash:   myResults.reduce((s, r) => s + (r.cash ?? 0), 0),
          }
        })
      } else {
        const groupeDuels = (duels ?? []).filter(d => d.groupe === groupe)
        scores = groupePlayers.map(p => {
          const myDuels = groupeDuels.filter(d => d.player1_id === p.id || d.player2_id === p.id)
          const totalPoints = myDuels.reduce((s, d) => {
            if (d.player1_id === p.id) return s + (d.points_p1 ?? 0)
            return s + (d.points_p2 ?? 0)
          }, 0)
          return {
            playerId:    p.id,
            nom:         (p.profiles as { full_name: string | null } | null)?.full_name ?? '?',
            totalPoints, totalCash: 0,
          }
        })
      }

      const sorted = [...scores].sort((a, b) => {
        if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints
        return b.totalCash - a.totalCash
      })

      for (let i = 0; i < sorted.length; i++) {
        await db.from('chasse_monthly_results').upsert({
          month, groupe,
          player_id:    sorted[i].playerId,
          total_points: sorted[i].totalPoints,
          total_cash:   sorted[i].totalCash,
          rank:         i + 1,
          eliminated:   i === sorted.length - 1,
        }, { onConflict: 'month,groupe,player_id' })
      }

      if (sorted.length > 0) {
        const elimineeId = sorted[sorted.length - 1].playerId
        await db.from('chasse_players').update({ status: 'eliminated', eliminated_month: month }).eq('id', elimineeId)
      }
    }
  }

  revalidatePath('/chasse')
}

// ── Activer une semaine et créer ses duels ────────────────────────────

export async function activerSemaine(weekId: string) {
  await requireAdmin()
  const db = createAdminClient()

  const { data: week } = await db.from('chasse_weeks').select('*').eq('id', weekId).single()
  if (!week) throw new Error('Semaine introuvable')

  await db.from('chasse_weeks').update({ status: 'active' }).eq('id', weekId)

  // Nov/Dec : format groupe combiné — pas de duels 1v1 à créer
  if (week.month >= 11) {
    revalidatePath('/chasse')
    return
  }

  // Calendrier statique octobre (closers seulement — setters utilisent chasse_setter_results)
  const SCHEDULE: Record<number, Array<[string, string | null, boolean]>> = {
    1:  [['A','B',false], ['C','E',false], ['D',null,true]],
    2:  [['A','C',false], ['D','E',false], ['B',null,true]],
    3:  [['A','D',false], ['B','C',false], ['E',null,true]],
    // semaine 4 : dynamique selon classement
  }

  const specs = SCHEDULE[week.week_number as keyof typeof SCHEDULE]
  if (!specs) { revalidatePath('/chasse'); return }

  const { data: players } = await db
    .from('chasse_players')
    .select('id, position, groupe, status')
  const activeClosers = (players ?? []).filter(p => p.groupe === 'closer' && p.status === 'active')

  // Pour les semaines avec #1/#2/… on résout depuis chasse_monthly_results
  const needsRank = specs.some(([p1]) => p1.startsWith('#'))
  let byRank: Record<string, string> = {}
  if (needsRank) {
    const { data: monthResults } = await db
      .from('chasse_monthly_results')
      .select('player_id, rank')
      .eq('month', week.month - 1)
      .eq('groupe', 'closer')
    for (const r of monthResults ?? []) byRank[`#${r.rank}`] = r.player_id
  }

  const inserts = specs.flatMap(([pos1, pos2, isCerf]) => {
    const id1 = pos1.startsWith('#') ? byRank[pos1] : activeClosers.find(p => p.position === pos1)?.id
    const id2 = pos2
      ? pos2.startsWith('#') ? byRank[pos2] : activeClosers.find(p => p.position === pos2)?.id
      : null
    if (!id1) return []
    return [{ week_id: weekId, groupe: 'closer', player1_id: id1, player2_id: id2 ?? null, is_cerf: isCerf, cerf_target: null }]
  })

  await db.from('chasse_duels').delete().eq('week_id', weekId)
  if (inserts.length > 0) await db.from('chasse_duels').insert(inserts)

  revalidatePath('/chasse')
}

// ── Mettre à jour la configuration ───────────────────────────────────

export async function mettreAJourConfig(data: Partial<ChassConfig>) {
  await requireAdmin()
  const db = createAdminClient()

  const { data: existing } = await db.from('chasse_config').select('id').single()
  if (existing) {
    await db.from('chasse_config').update(data).eq('id', existing.id)
  } else {
    await db.from('chasse_config').insert(data)
  }
  revalidatePath('/chasse')
}

// ── Réassigner les positions ──────────────────────────────────────────

export async function reassignerPosition(playerId: string, position: string) {
  await requireAdmin()
  const db = createAdminClient()
  await db.from('chasse_players').update({ position }).eq('id', playerId)
  revalidatePath('/chasse')
}

// ── Compétition CSM ───────────────────────────────────────────────────

export interface CSMCompetitionRow {
  csmId:           string
  nom:             string
  certSetterCount: number
  placementCount:  number
  certCloserCount: number
  certSetterPts:   number
  placementPts:    number
  certCloserPts:   number
  totalPts:        number
}

export async function getCSMCompetition(): Promise<CSMCompetitionRow[]> {
  const db = createAdminClient()
  const CUTOFF = '2026-10-01'

  // Chercher les clients éligibles + leur CSM directement depuis csm_clients
  const { data: clients } = await allRows(db
    .from('csm_clients')
    .select('id, csm_id')
    .gte('enrollment_date', CUTOFF)
    .not('csm_id', 'is', null))

  const clientIds = (clients ?? []).map(c => c.id)
  const csmIds    = [...new Set((clients ?? []).map(c => c.csm_id as string))]

  if (csmIds.length === 0) return []

  const [{ data: profiles }, { data: commissions }] = await Promise.all([
    db.from('profiles').select('id, full_name').in('id', csmIds).order('full_name'),
    clientIds.length > 0
      ? allRows(db.from('csm_commissions').select('csm_id, type')
          .in('type', ['cert_setter', 'placement', 'cert_closer'])
          .in('client_id', clientIds))
      : Promise.resolve({ data: [] as { csm_id: string; type: string }[] }),
  ])

  return (profiles ?? []).map(csm => {
    const myComms         = (commissions ?? []).filter(c => c.csm_id === csm.id)
    const certSetterCount = myComms.filter(c => c.type === 'cert_setter').length
    const placementCount  = myComms.filter(c => c.type === 'placement').length
    const certCloserCount = myComms.filter(c => c.type === 'cert_closer').length
    return {
      csmId:           csm.id,
      nom:             csm.full_name?.split(' ')[0] ?? '?',
      certSetterCount,
      placementCount,
      certCloserCount,
      certSetterPts:   certSetterCount * 1,
      placementPts:    placementCount  * 1.5,
      certCloserPts:   certCloserCount * 2,
      totalPts:        certSetterCount + placementCount * 1.5 + certCloserCount * 2,
    }
  }).sort((a, b) => b.totalPts - a.totalPts)
}

// ── Créer les duels d'une semaine ────────────────────────────────────

export async function creerDuelsSemaine(
  weekId:  string,
  duels:   Array<{
    groupe:    'closer' | 'setter'
    player1Id: string
    player2Id: string | null
    isCerf:    boolean
    cerfTarget?: number
  }>
) {
  await requireAdmin()
  const db = createAdminClient()

  await db.from('chasse_duels').delete().eq('week_id', weekId)

  if (duels.length > 0) {
    await db.from('chasse_duels').insert(duels.map(d => ({
      week_id:    weekId,
      groupe:     d.groupe,
      player1_id: d.player1Id,
      player2_id: d.player2Id,
      is_cerf:    d.isCerf,
      cerf_target: d.cerfTarget ?? null,
    })))
  }

  revalidatePath('/chasse')
}
