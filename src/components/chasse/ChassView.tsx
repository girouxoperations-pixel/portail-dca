'use client'

import { useMemo, useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { Crown, Skull, Clock, RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'
import DuelCard            from './DuelCard'
import Standings           from './Standings'
import AdminPanel          from './AdminPanel'
import CashBreakdownModal  from './CashBreakdownModal'
import TwistBox            from './TwistBox'
import type { WEEKS } from '@/lib/chasse/types'
import { classerJoueuses, cashEffectif, type PlayerScore } from '@/lib/chasse/engine'

// ── Types ─────────────────────────────────────────────────────────────

interface Player {
  id: string; profile_id: string; groupe: string; position: string
  status: string; eliminated_month: number | null
  profiles: { full_name: string | null } | null
}

interface Week {
  id: string; week_number: number; week_start: string; week_end: string
  month: number; status: string
  twist_exclure_closer?: string | null
}

interface Duel {
  id: string; week_id: string; groupe: string
  player1_id: string; player2_id: string | null
  is_cerf: boolean; cerf_target: number | null
  player1_cash_override: number | null
  player2_cash_override: number | null
  winner_id: string | null
  points_p1: number; points_p2: number
  is_confirmed: boolean; override_note: string | null
}

interface MonthlyResult {
  month: number; groupe: string; player_id: string
  total_points: number; total_cash: number; rank: number; eliminated: boolean
}

interface SetterResult {
  id: string; week_id: string; player_id: string
  cash: number; cash_override: number | null
  points: number; rank: number; is_confirmed: boolean
}

interface CSMCompetitionRow {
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

interface Props {
  config:         { show_cash: boolean; cerf_oct_closer: number; cerf_oct_setter: number; cerf_nov_closer: number; cerf_nov_setter: number; cerf_dec_closer: number; cerf_dec_setter: number } | null
  players:        Player[]
  weeks:          Week[]
  duels:          Duel[]
  monthlyResults: MonthlyResult[]
  setterResults:  SetterResult[]
  csmCompetition: CSMCompetitionRow[]
  isAdmin:        boolean
  userId:         string
  semaineCouranteId?: string | null
  closerCashMap:  Record<string, number>
  setterCashMap:  Record<string, number>
  cashFinale?:    { closerCash: Record<string, number>; setterCash: Record<string, number> } | null
}

const MONTH_LABELS: Record<number, string> = { 10: 'Octobre', 11: 'Novembre', 12: 'Décembre' }
const dollar = (n: number) =>
  new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + ' $'

// ── Composant principal ────────────────────────────────────────────────

export default function ChassView({ config, players, weeks, duels, monthlyResults, setterResults, csmCompetition, isAdmin, userId, semaineCouranteId, closerCashMap, setterCashMap, cashFinale }: Props) {
  const showCash   = config?.show_cash ?? false
  const [tab, setTab] = useState<'duels' | 'classement' | 'bracket' | 'historique'>('duels')
  const [viewMonth, setViewMonth] = useState<number | null>(null)

  const [breakdown, setBreakdown] = useState<{
    profileId: string; nom: string; groupe: 'closer' | 'setter'
  } | null>(null)

  const router = useRouter()
  const [lastRefresh, setLastRefresh] = useState(new Date())
  const [refreshing, setRefreshing]   = useState(false)

  const refresh = useCallback(() => {
    setRefreshing(true)
    router.refresh()
    setLastRefresh(new Date())
    setTimeout(() => setRefreshing(false), 1000)
  }, [router])

  // Auto-refresh toutes les 60 secondes quand sur l'onglet duels
  useEffect(() => {
    if (tab !== 'duels') return
    const interval = setInterval(refresh, 60_000)
    return () => clearInterval(interval)
  }, [tab, refresh])

  // Semaine courante / prochaine
  const now    = new Date()
  // Date du jour à Montréal (pas en UTC : le soir, l'UTC est déjà le lendemain)
  const todayS = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date())

  const currentWeek = useMemo(() => {
    // La page serveur a choisi la semaine dont elle a chargé le cash : on affiche exactement celle-là
    const choisie = semaineCouranteId ? weeks.find(w => w.id === semaineCouranteId) : undefined
    if (choisie) return choisie
    // Si plusieurs semaines sont 'active', prendre la plus récente
    const actives = weeks.filter(w => w.status === 'active').sort((a, b) => b.week_number - a.week_number)
    if (actives.length > 0) return actives[0]
    return weeks.find(w => w.week_start <= todayS && w.week_end >= todayS) ??
           weeks.find(w => w.status === 'pending')
  }, [weeks, todayS, semaineCouranteId])

  const currentMonth = currentWeek?.month ?? 10

  // Compte à rebours
  const countdownLabel = useMemo(() => {
    const elim = weeks.find(w => w.month === currentMonth)
    if (!elim) return null
    const lastWeekOfMonth = weeks.filter(w => w.month === currentMonth).sort((a, b) => b.week_number - a.week_number)[0]
    if (!lastWeekOfMonth) return null
    const diffMs = new Date(lastWeekOfMonth.week_end + 'T23:59:59').getTime() - now.getTime()
    if (diffMs < 0) return 'Mois terminé'
    const days = Math.floor(diffMs / 86400000)
    return `Élimination dans ${days}j`
  }, [weeks, currentMonth, now])

  // Players map
  const playerMap = useMemo(() =>
    new Map(players.map(p => [p.id, p])),
  [players])

  // Cash d'un joueur pour la semaine courante
  function getCash(playerId: string, groupe: string): number {
    const player = playerMap.get(playerId)
    if (!player) return 0
    const cashMap = groupe === 'closer' ? closerCashMap : setterCashMap
    return cashMap[player.profile_id] ?? 0
  }

  // Duels de la semaine courante
  const currentDuels = useMemo(() =>
    currentWeek ? duels.filter(d => d.week_id === currentWeek.id) : [],
  [duels, currentWeek])

  // Mois affiché dans l'onglet Classement (peut être overridé via viewMonth)
  const displayMonth = viewMonth ?? currentMonth

  // IDs des semaines du mois courant
  const currentMonthWeekIds = useMemo(
    () => new Set(weeks.filter(w => w.month === displayMonth).map(w => w.id)),
    [weeks, displayMonth]
  )

  const isNovDec = displayMonth >= 11
  // Grande Finale : semaines 10 et 11 (7 au 18 décembre), les 2 finalistes encore actives
  const isFinale = (currentWeek?.week_number ?? 0) >= 10

  // Calcul des scores pour les closers (format duel — Octobre)
  function computeCloserScores(): PlayerScore[] {
    const groupePlayers = players.filter(p => p.groupe === 'closer' && p.status === 'active')
    const monthDuels = duels.filter(d => {
      const week = weeks.find(w => w.id === d.week_id)
      return week?.month === currentMonth && d.groupe === 'closer' && d.is_confirmed
    })
    return groupePlayers.map(p => {
      const myDuels = monthDuels.filter(d => d.player1_id === p.id || d.player2_id === p.id)
      const totalPoints = myDuels.reduce((s, d) => {
        if (d.player1_id === p.id) return s + (d.points_p1 ?? 0)
        return s + (d.points_p2 ?? 0)
      }, 0)
      return { playerId: p.id, nom: p.profiles?.full_name?.split(' ')[0] ?? '?', totalPoints, totalCash: getCash(p.id, 'closer') }
    })
  }

  // Calcul des scores pour les setters (format groupe — Octobre)
  function computeSetterScores(): PlayerScore[] {
    const groupePlayers = players.filter(p => p.groupe === 'setter' && p.status === 'active')
    return groupePlayers.map(p => {
      const myResults = setterResults.filter(r => r.player_id === p.id && currentMonthWeekIds.has(r.week_id) && r.is_confirmed)
      const totalPoints = myResults.reduce((s, r) => s + (r.points ?? 0), 0)
      return { playerId: p.id, nom: p.profiles?.full_name?.split(' ')[0] ?? '?', totalPoints, totalCash: getCash(p.id, 'setter') }
    })
  }

  // Calcul des scores combinés (Nov/Dec — tout le monde ensemble)
  function computeCombinedScores(): PlayerScore[] {
    const activePlayers = players.filter(p => p.status === 'active')
    return activePlayers.map(p => {
      const myResults = setterResults.filter(r => r.player_id === p.id && currentMonthWeekIds.has(r.week_id) && r.is_confirmed)
      const totalPoints = myResults.reduce((s, r) => s + (r.points ?? 0), 0)
      return { playerId: p.id, nom: p.profiles?.full_name?.split(' ')[0] ?? '?', totalPoints, totalCash: getCash(p.id, p.groupe) }
    })
  }

  const closerScores    = computeCloserScores()
  const setterScores    = computeSetterScores()
  const closerStandings = classerJoueuses(closerScores)
  const setterStandings = classerJoueuses(setterScores)
  const combinedStandings = classerJoueuses(computeCombinedScores()).map(s => ({
    ...s,
    isEliminated: playerMap.get(s.playerId)?.status === 'eliminated',
    groupe: playerMap.get(s.playerId)?.groupe ?? 'closer',
  }))

  // Tombées au combat
  const tombees = players.filter(p => p.status === 'eliminated')

  // ── Render ─────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen" style={{ background: 'linear-gradient(135deg, #1a1209 0%, #2d1e0f 50%, #1a1209 100%)' }}>
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">

      {/* Bannière */}
      <div className="rounded-2xl overflow-hidden shadow-xl" style={{ background: 'linear-gradient(135deg, #3d2b0f, #5c3d14)' }}>
        <div className="px-6 py-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xl">🏹</span>
                <h1 className="text-[21px] font-semibold text-amber-100 tracking-tight">Hunting Season</h1>
                <span className="text-xl">🦌</span>
              </div>
              <p className="text-sm text-amber-300">
                {MONTH_LABELS[currentMonth]} · Semaine {currentWeek?.week_number ?? '—'}
              </p>
            </div>
            <div className="shrink-0 text-right flex flex-col items-end gap-2">
              {countdownLabel && (
                <div className="flex items-center gap-1.5 text-amber-200">
                  <Clock size={13} />
                  <span className="text-xs font-semibold">{countdownLabel}</span>
                </div>
              )}
              <button
                onClick={refresh}
                disabled={refreshing}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-700/50 hover:bg-amber-600/60 text-amber-200 text-xs font-semibold rounded-full transition-colors disabled:opacity-50"
              >
                <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
                {refreshing ? 'Mise à jour…' : `Actualiser`}
              </button>
              <span className="text-[10px] text-amber-500">
                {lastRefresh.toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            </div>
          </div>

          {/* Période */}
          {currentWeek && (
            <div className="mt-4 grid grid-cols-3 gap-3">
              {(isNovDec ? [
                { label: 'Joueuses actives', value: players.filter(p => p.status === 'active').length },
                { label: 'Closers restantes', value: players.filter(p => p.groupe === 'closer' && p.status === 'active').length },
                { label: 'Setters restantes', value: players.filter(p => p.groupe === 'setter' && p.status === 'active').length },
              ] : [
                { label: 'Closers actives', value: players.filter(p => p.groupe === 'closer' && p.status === 'active').length },
                { label: 'Setters actives', value: players.filter(p => p.groupe === 'setter' && p.status === 'active').length },
                { label: 'Duels cette semaine', value: currentDuels.filter(d => !d.is_cerf).length },
              ]).map(kpi => (
                <div key={kpi.label} className="bg-black/20 rounded-xl px-3 py-3 text-center">
                  <p className="text-[26px] font-semibold text-amber-100 tracking-tight">{kpi.value}</p>
                  <p className="text-[10px] text-amber-400 mt-0.5 uppercase tracking-wide">{kpi.label}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* TWIST */}
      {currentWeek && (() => {
        const twistId = currentWeek.twist_exclure_closer ?? null
        const nomDe = (pid: string | null) => {
          const p = players.find(x => x.profile_id === pid)
          return p?.profiles?.full_name?.split(' ')[0] ?? null
        }
        return (
          <TwistBox
            weekId={currentWeek.id}
            weekNumber={currentWeek.week_number}
            weekConfirmed={currentWeek.status === 'confirmed'}
            isAdmin={isAdmin}
            closers={players.filter(p => p.groupe === 'closer' && p.status === 'active')
              .map(p => ({ profile_id: p.profile_id, nom: p.profiles?.full_name ?? '?' }))}
            twistCloserId={twistId}
            twistCloserNom={nomDe(twistId)}
          />
        )
      })()}

      {/* Onglets */}
      <div className="flex gap-1 bg-stone-900/50 p-1 rounded-xl">
        {([
          { key: 'duels',      label: '⚔️ Duels'      },
          { key: 'classement', label: '🏆 Classement' },
          { key: 'bracket',    label: '📋 Bracket'    },
          { key: 'historique', label: '📖 Historique' },
        ] as const).map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-all',
              tab === t.key
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-stone-400 hover:text-stone-200',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ── Duels ─────────────────────────────────────────────────── */}
      {tab === 'duels' && (
        <div className="space-y-6">
          {currentWeek ? (
            <>
              {/* ── Grande Finale : 1 contre 1 sur 2 semaines ────────── */}
              {isFinale && (() => {
                const finalistes = players.filter(p => p.status === 'active' || p.status === 'champion')
                const voirCash = showCash || isAdmin
                const rows = finalistes.map(p => {
                  const map = p.groupe === 'closer' ? cashFinale?.closerCash : cashFinale?.setterCash
                  return {
                    id: p.id,
                    profile_id: p.profile_id,
                    nom: p.profiles?.full_name?.split(' ')[0] ?? '?',
                    groupe: p.groupe as 'closer' | 'setter',
                    total: map?.[p.profile_id] ?? 0,
                    semaine: getCash(p.id, p.groupe),
                    champion: p.status === 'champion',
                  }
                }).sort((a, b) => b.total - a.total)
                const enTete = rows.length === 2 && rows[0].total > rows[1].total ? rows[0].id : null
                return (
                  <div className="rounded-2xl border border-amber-600/60 overflow-hidden" style={{ background: 'linear-gradient(135deg, #2a1d08, #4a3210)' }}>
                    <div className="px-5 py-4 text-center border-b border-amber-700/40">
                      <p className="text-lg font-bold text-amber-200">👑 Grande Finale</p>
                      <p className="text-xs text-amber-400 mt-0.5">7 au 18 décembre · cash collecté cumulé sur les 2 semaines</p>
                    </div>
                    <div className="grid grid-cols-2 divide-x divide-amber-800/40">
                      {rows.map(r => (
                        <button
                          key={r.id}
                          onClick={() => setBreakdown({ profileId: r.profile_id, nom: r.nom, groupe: r.groupe })}
                          className="px-4 py-6 text-center hover:bg-amber-900/20 transition-colors"
                        >
                          <p className="text-3xl">{r.groupe === 'closer' ? '🏹' : '📞'}</p>
                          <p className="text-[21px] font-semibold text-amber-100 mt-2 tracking-tight">{r.nom}</p>
                          <p className="text-[10px] uppercase tracking-wider text-amber-500">{r.groupe === 'closer' ? 'Closer' : 'Setter'}</p>
                          {voirCash && (
                            <>
                              <p className="text-[26px] font-mono font-semibold text-amber-200 mt-3 tracking-tight">{dollar(r.total)}</p>
                              <p className="text-[11px] text-stone-400">cette semaine : {dollar(r.semaine)}</p>
                            </>
                          )}
                          {r.champion && <p className="mt-2 text-xs font-bold text-amber-300">👑 Queen of She Closes</p>}
                          {!r.champion && voirCash && enTete === r.id && <p className="mt-2 text-[11px] font-semibold text-emerald-400">En tête</p>}
                        </button>
                      ))}
                    </div>
                    {rows.length === 2 && (
                      <p className="text-center text-xs font-bold text-amber-500 pb-3 -mt-1">VS</p>
                    )}
                  </div>
                )
              })()}

              {/* ── Nov/Dec : groupe combiné ──────────────────────────── */}
              {isNovDec && !isFinale && (() => {
                const activeAll = players.filter(p => p.status === 'active')
                const weekCombined = setterResults.filter(r => r.week_id === currentWeek.id && r.is_confirmed)
                const isCombinedConfirmed = weekCombined.length > 0
                const COMBINED_POINTS = [2, 1, 0.5, 0, 0]

                const ranked = activeAll
                  .map(p => {
                    const saved    = weekCombined.find(r => r.player_id === p.id)
                    const liveCash = getCash(p.id, p.groupe)
                    return {
                      id:         p.id,
                      profile_id: p.profile_id,
                      nom:        p.profiles?.full_name?.split(' ')[0] ?? '?',
                      groupe:     p.groupe,
                      cash:       isCombinedConfirmed ? (saved?.cash ?? 0) : liveCash,
                      points:     isCombinedConfirmed ? (saved?.points ?? null) : null as number | null,
                    }
                  })
                  .sort((a, b) => b.cash - a.cash)

                if (!isCombinedConfirmed) {
                  ranked.forEach((s, i) => { s.points = COMBINED_POINTS[i] ?? 0 })
                }

                const medalEmojis = ['🥇','🥈','🥉','4️⃣','5️⃣']
                return (
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <span className="text-sm">🏆</span>
                      <h3 className="text-xs font-bold text-amber-200 uppercase tracking-wider">Classement Semaine</h3>
                      {isCombinedConfirmed
                        ? <span className="text-[10px] text-emerald-400 font-semibold ml-1">✓ Confirmé</span>
                        : <span className="text-[10px] text-amber-400 ml-1">Live · pts projetés</span>}
                    </div>
                    <div className="bg-stone-800/60 rounded-xl border border-stone-700/50 overflow-hidden">
                      {ranked.map((s, i) => (
                        <div key={s.id} className="flex items-center gap-3 px-4 py-3 border-b border-stone-700/40 last:border-0">
                          <span className="text-base w-6 text-center shrink-0">{medalEmojis[i] ?? `#${i + 1}`}</span>
                          <span className="text-sm shrink-0">{s.groupe === 'closer' ? '🏹' : '📞'}</span>
                          <button
                            onClick={() => setBreakdown({ profileId: s.profile_id, nom: s.nom, groupe: s.groupe as 'closer' | 'setter' })}
                            className="flex-1 text-sm font-semibold text-amber-100 hover:text-amber-300 text-left transition-colors"
                          >
                            {s.nom}
                          </button>
                          {(showCash || isAdmin) && (
                            <span className="text-sm font-mono text-amber-200">{dollar(s.cash)}</span>
                          )}
                          <span className={cn(
                            'text-xs font-bold px-2.5 py-0.5 rounded-full min-w-[52px] text-center',
                            s.points === 2   ? 'bg-amber-500/35 text-amber-200'
                            : s.points === 1   ? 'bg-amber-500/25 text-amber-300'
                            : s.points === 0.5 ? 'bg-stone-600/50 text-stone-300'
                            : 'bg-stone-800/80 text-stone-500',
                          )}>
                            {s.points === 2 ? '2 pts' : s.points === 1 ? '1 pt' : s.points === 0.5 ? '½ pt' : '0 pt'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })()}

              {/* ── Closers : duels 1v1 (Octobre seulement) ──────────── */}
              {!isNovDec && (() => {
                const closerDuels = currentDuels.filter(d => d.groupe === 'closer')
                if (closerDuels.length === 0) return null
                return (
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <span className="text-sm">🏹</span>
                      <h3 className="text-xs font-bold text-amber-200 uppercase tracking-wider">Closers</h3>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {closerDuels.map(duel => {
                        const p1 = playerMap.get(duel.player1_id)
                        const p2 = duel.player2_id ? playerMap.get(duel.player2_id) : null
                        const cash1 = cashEffectif(getCash(duel.player1_id, 'closer'), duel.player1_cash_override)
                        const cash2 = p2 ? cashEffectif(getCash(duel.player2_id!, 'closer'), duel.player2_cash_override) : 0
                        return (
                          <DuelCard
                            key={duel.id}
                            duel={duel}
                            player1={{ id: p1?.id ?? '', nom: p1?.profiles?.full_name?.split(' ')[0] ?? '?', position: p1?.position ?? '' }}
                            player2={p2 ? { id: p2.id, nom: p2.profiles?.full_name?.split(' ')[0] ?? '?', position: p2.position } : null}
                            cash1={cash1}
                            cash2={cash2}
                            showCash={showCash || isAdmin}
                            isAdmin={isAdmin}
                            onPlayerClick={playerId => {
                              const player = playerMap.get(playerId)
                              if (!player) return
                              setBreakdown({
                                profileId: player.profile_id,
                                nom:       player.profiles?.full_name?.split(' ')[0] ?? '?',
                                groupe: 'closer',
                              })
                            }}
                          />
                        )
                      })}
                    </div>
                  </div>
                )
              })()} {/* end closer IIFE */}

              {/* ── Setters : format groupe (Octobre seulement) ─────── */}
              {!isNovDec && (() => {
                const activeSetters = players.filter(p => p.groupe === 'setter' && p.status === 'active')
                if (activeSetters.length === 0) return null
                const weekSetterResults = currentWeek
                  ? setterResults.filter(r => r.week_id === currentWeek.id && r.is_confirmed)
                  : []
                const isSetterConfirmed = weekSetterResults.length > 0

                const ranked = activeSetters
                  .map(p => {
                    const saved = weekSetterResults.find(r => r.player_id === p.id)
                    const liveCash = cashEffectif(setterCashMap[p.profile_id] ?? 0, null)
                    return {
                      id:         p.id,
                      profile_id: p.profile_id,
                      nom:        p.profiles?.full_name?.split(' ')[0] ?? '?',
                      cash:       isSetterConfirmed ? (saved?.cash ?? 0) : liveCash,
                      points:     isSetterConfirmed ? (saved?.points ?? null) : null as number | null,
                    }
                  })
                  .sort((a, b) => b.cash - a.cash)

                if (!isSetterConfirmed) {
                  ranked.forEach((s, i) => { s.points = i === 0 ? 1 : i === 1 ? 0.5 : 0 })
                }

                const medalEmojis = ['🥇','🥈','🥉']
                return (
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <span className="text-sm">📞</span>
                      <h3 className="text-xs font-bold text-amber-200 uppercase tracking-wider">Setters</h3>
                      {isSetterConfirmed
                        ? <span className="text-[10px] text-emerald-400 font-semibold ml-1">✓ Confirmé</span>
                        : <span className="text-[10px] text-amber-400 ml-1">Live · pts projetés</span>}
                    </div>
                    <div className="bg-stone-800/60 rounded-xl border border-stone-700/50 overflow-hidden">
                      {ranked.map((s, i) => (
                        <div key={s.id} className="flex items-center gap-3 px-4 py-3 border-b border-stone-700/40 last:border-0">
                          <span className="text-base w-6 text-center">{medalEmojis[i]}</span>
                          <button
                            onClick={() => setBreakdown({ profileId: s.profile_id, nom: s.nom, groupe: 'setter' })}
                            className="flex-1 text-sm font-semibold text-amber-100 hover:text-amber-300 text-left transition-colors"
                          >
                            {s.nom}
                          </button>
                          {(showCash || isAdmin) && (
                            <span className="text-sm font-mono text-amber-200">{dollar(s.cash)}</span>
                          )}
                          <span className={cn(
                            'text-xs font-bold px-2.5 py-0.5 rounded-full min-w-[50px] text-center',
                            s.points === 1   ? 'bg-amber-500/25 text-amber-300'
                            : s.points === 0.5 ? 'bg-stone-600/50 text-stone-300'
                            : 'bg-stone-800/80 text-stone-500',
                          )}>
                            {s.points === 1 ? '1 pt' : s.points === 0.5 ? '½ pt' : '0 pt'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })()}

              {!isNovDec && currentDuels.filter(d => d.groupe === 'closer').length === 0 && (
                <div className="bg-stone-800/50 rounded-xl p-8 text-center">
                  <p className="text-stone-400 text-sm">Les duels closers de cette semaine n&apos;ont pas encore été générés.</p>
                  {isAdmin && <p className="text-stone-500 text-xs mt-1">Utilise le panneau admin pour les créer.</p>}
                </div>
              )}

              {/* ── CSM : compétition mensuelle ─────────────────────── */}
              {csmCompetition.length > 0 && (() => {
                const medalEmojis = ['🥇','🥈']
                return (
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <span className="text-sm">🎓</span>
                      <h3 className="text-xs font-bold text-amber-200 uppercase tracking-wider">CSM</h3>
                      <span className="text-[10px] text-amber-400 ml-1">Clients oct. 2026+</span>
                    </div>
                    <div className="space-y-2">
                      {csmCompetition.map((csm, i) => (
                        <div key={csm.csmId} className={cn(
                          'rounded-xl border overflow-hidden',
                          i === 0 ? 'border-amber-600/50' : 'border-stone-700/50',
                        )}>
                          <div className={cn(
                            'px-4 py-3 flex items-center gap-3',
                            i === 0 ? 'bg-amber-950/40' : 'bg-stone-800/40',
                          )}>
                            <span className="text-base">{medalEmojis[i] ?? '🎓'}</span>
                            <span className={cn('flex-1 text-sm font-bold', i === 0 ? 'text-amber-100' : 'text-stone-200')}>
                              {csm.nom}
                            </span>
                            <span className={cn('text-sm font-black tabular-nums', i === 0 ? 'text-amber-300' : 'text-stone-300')}>
                              {csm.totalPts % 1 === 0 ? csm.totalPts : csm.totalPts.toFixed(1)} pts
                            </span>
                          </div>
                          <div className="px-4 py-2 bg-black/20 flex gap-4 flex-wrap">
                            {[
                              { label: 'Cert. setter',  count: csm.certSetterCount,  pts: csm.certSetterPts  },
                              { label: 'Placements',    count: csm.placementCount,   pts: csm.placementPts   },
                              { label: 'Cert. closing', count: csm.certCloserCount,  pts: csm.certCloserPts  },
                            ].map(row => (
                              <div key={row.label} className="flex items-center gap-1.5">
                                <span className="text-[10px] text-stone-500">{row.label}</span>
                                <span className="text-[10px] font-bold text-stone-300">{row.count}</span>
                                <span className="text-[10px] text-stone-500">→</span>
                                <span className={cn('text-[10px] font-bold', row.pts > 0 ? 'text-amber-400' : 'text-stone-600')}>
                                  {row.pts % 1 === 0 ? row.pts : row.pts.toFixed(1)} pt{row.pts !== 1 ? 's' : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })()}
            </>
          ) : (
            <div className="bg-stone-800/50 rounded-xl p-8 text-center">
              <p className="text-amber-200 font-semibold text-sm">La saison débute le 5 octobre 2026 🏹</p>
            </div>
          )}
        </div>
      )}

      {/* ── Classement ────────────────────────────────────────────── */}
      {tab === 'classement' && (() => {
        const availableMonths = [...new Set(weeks.map(w => w.month))].sort()
        return (
        <div className="space-y-4">
          {availableMonths.length > 1 && (
            <div className="flex gap-2 justify-center">
              {availableMonths.map(m => (
                <button
                  key={m}
                  onClick={() => setViewMonth(m === displayMonth && viewMonth !== null ? null : m)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                    displayMonth === m
                      ? 'bg-amber-500 text-white'
                      : 'bg-stone-700 text-stone-300 hover:bg-stone-600'
                  }`}
                >
                  {MONTH_LABELS[m]}
                </button>
              ))}
            </div>
          )}
        {isNovDec ? (
          <div className="max-w-md mx-auto">
            <Standings
              groupe="combined"
              month={MONTH_LABELS[displayMonth]}
              showCash={showCash || isAdmin}
              rows={combinedStandings.map(s => ({
                playerId:     s.playerId,
                nom:          s.nom,
                position:     playerMap.get(s.playerId)?.position ?? '',
                groupe:       s.groupe,
                points:       s.totalPoints,
                cash:         s.totalCash,
                rank:         s.rank,
                isEliminated: s.isEliminated,
              }))}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Standings
              groupe="closer"
              month={MONTH_LABELS[displayMonth]}
              showCash={showCash || isAdmin}
              rows={closerStandings.map(s => ({
                playerId:     s.playerId,
                nom:          s.nom,
                position:     playerMap.get(s.playerId)?.position ?? '',
                points:       s.totalPoints,
                cash:         s.totalCash,
                rank:         s.rank,
                isEliminated: playerMap.get(s.playerId)?.status === 'eliminated',
              }))}
            />
            <Standings
              groupe="setter"
              month={MONTH_LABELS[displayMonth]}
              showCash={showCash || isAdmin}
              rows={setterStandings.map(s => ({
                playerId:     s.playerId,
                nom:          s.nom,
                position:     playerMap.get(s.playerId)?.position ?? '',
                points:       s.totalPoints,
                cash:         s.totalCash,
                rank:         s.rank,
                isEliminated: playerMap.get(s.playerId)?.status === 'eliminated',
              }))}
            />
          </div>
        )}
        </div>
        )
      })()}

      {/* ── Bracket ───────────────────────────────────────────────── */}
      {tab === 'bracket' && (
        <div className="bg-stone-800/50 rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-bold text-amber-200">Calendrier de la saison</h3>
          {[10, 11, 12].map(month => {
            const monthWeeks = weeks.filter(w => w.month === month)
            return (
              <div key={month}>
                <p className="text-xs font-semibold text-amber-400 uppercase tracking-wide mb-2">
                  {MONTH_LABELS[month]}
                </p>
                <div className="space-y-1.5">
                  {monthWeeks.map(w => {
                    const isFuture = w.status === 'pending'
                    const isHidden = isFuture && !isAdmin
                    return (
                      <div key={w.id} className={cn(
                        'flex items-center gap-3 px-3 py-2 rounded-lg',
                        w.status === 'confirmed' ? 'bg-emerald-900/30 border border-emerald-800' :
                        w.status === 'active'    ? 'bg-amber-900/30 border border-amber-700' :
                        'bg-stone-800/30 border border-stone-700',
                      )}>
                        <span className="text-xs font-bold text-stone-400 w-6">S{w.week_number}</span>
                        <span className="text-xs text-stone-300 flex-1">
                          {isHidden ? '??? → ???' : `${w.week_start} → ${w.week_end}`}
                        </span>
                        <span className={cn(
                          'text-[10px] font-semibold px-2 py-0.5 rounded-full',
                          w.status === 'confirmed' ? 'bg-emerald-900 text-emerald-400' :
                          w.status === 'active'    ? 'bg-amber-900 text-amber-400' :
                          'bg-stone-700 text-stone-400',
                        )}>
                          {w.status === 'confirmed' ? '✓ Confirmée' : w.status === 'active' ? '● En cours' : '🔒 À venir'}
                        </span>
                      </div>
                    )
                  })}
                </div>
                {month < 12 && (
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-px flex-1 bg-red-900/50" />
                    <span className="text-[10px] text-red-400 font-semibold uppercase tracking-wide">☠️ Élimination</span>
                    <div className="h-px flex-1 bg-red-900/50" />
                  </div>
                )}
              </div>
            )
          })}
          <div className="border-t border-amber-800 pt-4 text-center">
            <p className="text-sm text-amber-300 font-bold">👑 Grande Finale · 7–18 déc.</p>
            <p className="text-xs text-stone-400 mt-1">Shanny (closer) vs Mélika (setter) · cash cumulé sur 2 semaines</p>
          </div>
        </div>
      )}

      {/* ── Historique ────────────────────────────────────────────── */}
      {tab === 'historique' && (
        <div className="space-y-4">
          {weeks.filter(w => w.status === 'confirmed').length === 0 ? (
            <div className="bg-stone-800/50 rounded-xl p-8 text-center">
              <p className="text-stone-400 text-sm">Aucune semaine confirmée pour l&apos;instant.</p>
            </div>
          ) : (
            weeks.filter(w => w.status === 'confirmed').map(week => {
              const weekDuels        = duels.filter(d => d.week_id === week.id && d.groupe === 'closer')
              const weekSetterResults = setterResults
                .filter(r => r.week_id === week.id && r.is_confirmed)
                .sort((a, b) => a.rank - b.rank)
              const isNovDecWeek = week.month >= 11
              const medalEmojis  = ['🥇','🥈','🥉','4️⃣','5️⃣']
              return (
                <div key={week.id} className="bg-stone-800/50 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-stone-700 flex items-center gap-3">
                    <span className="text-xs font-bold text-emerald-400">S{week.week_number}</span>
                    <span className="text-xs text-stone-300">{week.week_start} → {week.week_end}</span>
                    <span className="ml-auto text-[10px] text-emerald-400 font-semibold">✓ Confirmée</span>
                  </div>
                  <div className="p-3 space-y-3">
                    {/* Closers */}
                    {weekDuels.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {weekDuels.map(duel => {
                          const p1 = playerMap.get(duel.player1_id)
                          const p2 = duel.player2_id ? playerMap.get(duel.player2_id) : null
                          return (
                            <DuelCard
                              key={duel.id}
                              duel={duel}
                              player1={{ id: p1?.id ?? '', nom: p1?.profiles?.full_name?.split(' ')[0] ?? '?', position: p1?.position ?? '' }}
                              player2={p2 ? { id: p2.id, nom: p2.profiles?.full_name?.split(' ')[0] ?? '?', position: p2.position } : null}
                              cash1={duel.player1_cash_override ?? 0}
                              cash2={duel.player2_cash_override ?? 0}
                              showCash={showCash || isAdmin}
                              isAdmin={false}
                            />
                          )
                        })}
                      </div>
                    )}
                    {/* Setters groupe (Oct) / Groupe combiné (Nov/Déc) */}
                    {weekSetterResults.length > 0 && (
                      <div className="bg-stone-700/30 rounded-xl border border-stone-600/40 overflow-hidden">
                        <div className="px-3 py-2 border-b border-stone-600/40 flex items-center gap-2">
                          <span className="text-xs">{isNovDecWeek ? '🏆' : '📞'}</span>
                          <span className="text-[10px] font-bold text-amber-200 uppercase tracking-wider">
                            {isNovDecWeek ? 'Classement Semaine' : 'Setters'}
                          </span>
                        </div>
                        {weekSetterResults.map((r, i) => {
                          const p = playerMap.get(r.player_id)
                          return (
                            <div key={r.player_id} className="flex items-center gap-3 px-3 py-2.5 border-b border-stone-700/30 last:border-0">
                              <span className="text-sm w-5 text-center">{medalEmojis[i] ?? `#${i+1}`}</span>
                              {isNovDecWeek && (
                                <span className="text-xs shrink-0">{p?.groupe === 'closer' ? '🏹' : '📞'}</span>
                              )}
                              <span className="flex-1 text-sm font-semibold text-stone-200">
                                {p?.profiles?.full_name?.split(' ')[0] ?? '?'}
                              </span>
                              {(showCash || isAdmin) && (
                                <span className="text-xs text-stone-400 tabular-nums">{dollar(r.cash)}</span>
                              )}
                              <span className={cn(
                                'text-xs font-bold px-2 py-0.5 rounded-full',
                                r.points === 2   ? 'bg-amber-500/35 text-amber-200'
                                : r.points === 1   ? 'bg-amber-500/20 text-amber-300'
                                : r.points === 0.5 ? 'bg-stone-600/50 text-stone-300'
                                : 'bg-stone-800 text-stone-500',
                              )}>
                                {r.points === 2 ? '2 pts' : r.points === 1 ? '1 pt' : r.points === 0.5 ? '½ pt' : '0 pt'}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {/* Tombées au combat */}
      {tombees.length > 0 && (
        <div className="bg-stone-900/50 border border-stone-700 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-stone-700 flex items-center gap-2">
            <Skull size={13} className="text-stone-400" />
            <span className="text-xs font-bold text-stone-400 uppercase tracking-wide">Tombées au combat</span>
          </div>
          <div className="divide-y divide-stone-800">
            {tombees.map(p => (
              <div key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                <div className="w-7 h-7 rounded-full bg-stone-700 flex items-center justify-center text-[11px] font-bold text-stone-400">
                  {p.position}
                </div>
                <span className="flex-1 text-sm text-stone-400 line-through">
                  {p.profiles?.full_name?.split(' ')[0] ?? '?'}
                </span>
                <span className="text-[10px] text-stone-500">
                  {p.eliminated_month ? MONTH_LABELS[p.eliminated_month] : ''}
                </span>
                <span className="text-[10px] text-stone-500 capitalize">{p.groupe}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Panneau admin */}
      {isAdmin && (
        <AdminPanel
          config={config}
          players={players}
          currentWeek={currentWeek ?? null}
          duelsCurrentWeek={currentDuels}
          cashCloser={closerCashMap}
          cashSetter={setterCashMap}
        />
      )}

    </div>

    {/* Modal breakdown cash */}
    {breakdown && currentWeek && (
      <CashBreakdownModal
        profileId={breakdown.profileId}
        nom={breakdown.nom}
        groupe={breakdown.groupe}
        weekStart={currentWeek.week_start}
        weekEnd={currentWeek.week_end}
        onClose={() => setBreakdown(null)}
      />
    )}

    </div>
  )
}
