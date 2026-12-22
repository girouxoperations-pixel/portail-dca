'use client'

import React, { useState, useTransition, useMemo } from 'react'
import {
  Plus, Trash2, Pencil, Phone, TrendingUp, Target, CheckCircle2,
  ArrowUp, ArrowDown, Minus,
} from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer,
} from 'recharts'
import { cn } from '@/lib/utils'
import { ajouterEntree, modifierEntree, supprimerEntree } from '@/app/(portal)/closer/actions'
import { batchAddFollowups } from '@/app/(portal)/todo/actions'
import { MOIS_COURT, dollar, formatDate } from '@/lib/constants'
import MetricCard   from '@/components/ui/MetricCard'
import PeriodFilter, { usePeriodFilter, computePrevRange } from '@/components/ui/PeriodFilter'
import Modal        from '@/components/ui/Modal'
import PageHeader   from '@/components/layout/PageHeader'

// ── Types ─────────────────────────────────────────────────────────────

interface CloserEntry {
  id:              string
  user_id:         string
  entry_date:      string
  scheduled_calls: number
  show_calls:      number
  pitch_calls:     number
  closes:          number
  cash_collected:  number
  revenue:         number
  notes:           string | null
}

interface Profil {
  id: string
  full_name: string | null
}

interface CashEntry {
  id:             string
  entry_date:     string
  closed_by:      string | null
  montant_courant: number
  collected:      number
  close_type:     string | null
  notes:          string | null
}

// ── Helpers ───────────────────────────────────────────────────────────

const INPUT_CLS =
  'w-full px-3 py-2.5 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-violet-500'

function pct(a: number, b: number) {
  return b > 0 ? Math.round((a / b) * 100) : 0
}

function PctBadge({ value, bold = false }: { value: number; bold?: boolean }) {
  const cls =
    value >= 40 ? 'bg-green-50 text-green-700 ring-1 ring-green-200' :
    value >= 20 ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200' :
                  'bg-red-50 text-red-600 ring-1 ring-red-200'
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums', cls, bold && 'font-bold')}>
      {value} %
    </span>
  )
}

function DeltaBadge({ current, prev }: { current: number; prev: number }) {
  if (prev === 0 && current === 0) return <span className="text-xs text-gray-300">—</span>
  if (prev === 0) return <span className="text-xs text-green-600 font-medium flex items-center gap-0.5"><ArrowUp size={10} />Nouveau</span>
  const delta = Math.round(((current - prev) / prev) * 100)
  if (Math.abs(delta) < 1) return (
    <span className="text-xs text-gray-400 flex items-center gap-0.5"><Minus size={10} />Stable</span>
  )
  const up = delta > 0
  return (
    <span className={cn('text-xs font-medium flex items-center gap-0.5', up ? 'text-green-600' : 'text-red-500')}>
      {up ? <ArrowUp size={10} /> : <ArrowDown size={10} />}
      {Math.abs(delta)} %
    </span>
  )
}

function computeKpis(rows: CloserEntry[]) {
  const scheduled      = rows.reduce((s, e) => s + e.scheduled_calls, 0)
  const shows          = rows.reduce((s, e) => s + e.show_calls,      0)
  const pitches        = rows.reduce((s, e) => s + e.pitch_calls,     0)
  const closes         = rows.reduce((s, e) => s + e.closes,          0)
  const cash_collected = rows.reduce((s, e) => s + e.cash_collected,  0)
  const revenue        = rows.reduce((s, e) => s + e.revenue,         0)
  return {
    scheduled, shows, pitches, closes, cash_collected, revenue,
    showRate:  pct(shows, scheduled),
    pitchRate: pct(pitches, shows),
    closeRate: pct(closes, pitches),
  }
}

// ── Modal ajout ───────────────────────────────────────────────────────

type PendingFu = { id: string; name: string; date: string }

function fmtFuDate(d: string) {
  return new Date(d + 'T00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

function ModalAjout({ closers, onClose }: { closers: Profil[]; onClose: () => void }) {
  const [pending, startTransition] = useTransition()
  const [pendingFus, setPendingFus] = useState<PendingFu[]>([])
  const [newFuName, setNewFuName]   = useState('')
  const [newFuDate, setNewFuDate]   = useState('')
  const today = new Date().toISOString().slice(0, 10)

  function handleAddFu() {
    if (!newFuName.trim() || !newFuDate) return
    setPendingFus(prev => [...prev, { id: Math.random().toString(36), name: newFuName.trim(), date: newFuDate }])
    setNewFuName('')
    setNewFuDate('')
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const closerId = fd.get('user_id') as string
    startTransition(async () => {
      await ajouterEntree(fd)
      if (pendingFus.length > 0 && closerId) {
        await batchAddFollowups(pendingFus.map(f => ({ closer_id: closerId, prospect_name: f.name, followup_date: f.date })))
      }
      onClose()
    })
  }

  return (
    <Modal titre="Nouvelle entrée closer" onClose={onClose} maxWidth="max-w-lg" scrollable>
      <form onSubmit={handleSubmit} className="p-6 space-y-5">
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Closer</label>
          <select name="user_id" className={INPUT_CLS}>
            {closers.map(c => (
              <option key={c.id} value={c.id}>{c.full_name ?? c.id}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Date</label>
          <input name="entry_date" type="date" required defaultValue={today} className={INPUT_CLS} />
        </div>
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Appels</p>
          <div className="grid grid-cols-2 gap-3">
            {[
              { name: 'scheduled_calls', label: 'Schedulés' },
              { name: 'show_calls',      label: 'Shows'     },
              { name: 'pitch_calls',     label: 'Pitches'   },
              { name: 'closes',          label: 'Closes'    },
            ].map(f => (
              <div key={f.name} className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-gray-700">{f.label}</label>
                <input name={f.name} type="number" min="0" defaultValue="0" className={INPUT_CLS} />
              </div>
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Financier</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-gray-700">Cash collecté ($)</label>
              <input name="cash_collected" type="number" min="0" step="0.01" defaultValue="0" className={INPUT_CLS} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-gray-700">Revenue ($)</label>
              <input name="revenue" type="number" min="0" step="0.01" defaultValue="0" className={INPUT_CLS} />
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Notes (optionnel)</label>
          <textarea name="notes" rows={2} placeholder="Remarques..." className={`${INPUT_CLS} resize-none`} />
        </div>

        {/* Follow ups */}
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Follow ups</p>
          {pendingFus.length > 0 && (
            <div className="mb-2 space-y-1.5">
              {pendingFus.map(f => (
                <div key={f.id} className="flex items-center gap-2 px-3 py-2 bg-violet-50 rounded-lg text-xs">
                  <span className="flex-1 font-medium text-violet-800 truncate">{f.name}</span>
                  <span className="text-violet-500 shrink-0">{fmtFuDate(f.date)}</span>
                  <button
                    type="button"
                    onClick={() => setPendingFus(prev => prev.filter(x => x.id !== f.id))}
                    className="text-violet-300 hover:text-red-400 transition-colors shrink-0"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <input
              value={newFuName}
              onChange={e => setNewFuName(e.target.value)}
              placeholder="Nom du prospect"
              className="flex-1 min-w-0 px-3 py-2.5 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-violet-500"
            />
            <input
              type="date"
              value={newFuDate}
              onChange={e => setNewFuDate(e.target.value)}
              className="w-32 shrink-0 px-2 py-2.5 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-violet-500"
            />
            <button
              type="button"
              onClick={handleAddFu}
              disabled={!newFuName.trim() || !newFuDate}
              className="shrink-0 px-3 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50"
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors">
            Annuler
          </button>
          <button type="submit" disabled={pending}
            className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
          >
            {pending ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ── Modal modifier entrée closer ──────────────────────────────────────

function ModalModifier({ entry, closerName, onClose }: {
  entry:      CloserEntry
  closerName: string
  onClose:    () => void
}) {
  const [pending, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await modifierEntree(entry.id, fd)
      onClose()
    })
  }

  return (
    <Modal titre="Modifier l'entrée" onClose={onClose} maxWidth="max-w-lg" scrollable>
      <form onSubmit={handleSubmit} className="p-6 space-y-5">
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Closer</label>
          <p className="text-sm text-gray-800 px-3 py-2.5 bg-gray-50 rounded-lg border border-gray-200">{closerName}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Date</label>
          <input name="entry_date" type="date" required defaultValue={entry.entry_date} className={INPUT_CLS} />
        </div>
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Appels</p>
          <div className="grid grid-cols-2 gap-3">
            {([
              { name: 'scheduled_calls', label: 'Schedulés',  value: entry.scheduled_calls },
              { name: 'show_calls',      label: 'Shows',      value: entry.show_calls      },
              { name: 'pitch_calls',     label: 'Pitches',    value: entry.pitch_calls     },
              { name: 'closes',          label: 'Closes',     value: entry.closes          },
            ] as const).map(f => (
              <div key={f.name} className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-gray-700">{f.label}</label>
                <input name={f.name} type="number" min="0" defaultValue={f.value} className={INPUT_CLS} />
              </div>
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Financier</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-gray-700">Cash collecté ($)</label>
              <input name="cash_collected" type="number" min="0" step="0.01" defaultValue={entry.cash_collected} className={INPUT_CLS} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-gray-700">Revenue ($)</label>
              <input name="revenue" type="number" min="0" step="0.01" defaultValue={entry.revenue} className={INPUT_CLS} />
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Notes (optionnel)</label>
          <textarea name="notes" rows={2} placeholder="Remarques..." defaultValue={entry.notes ?? ''} className={`${INPUT_CLS} resize-none`} />
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors">
            Annuler
          </button>
          <button type="submit" disabled={pending}
            className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
          >
            {pending ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ── Composant principal ───────────────────────────────────────────────

// ── GoalProgressCard ──────────────────────────────────────────────

function GoalProgressCard({
  cashCollected, prevCashCollected, targetCash, closes, targetCloses, label,
}: {
  cashCollected: number; prevCashCollected: number; targetCash: number
  closes: number; targetCloses: number; label?: string
}) {
  const hasGoal   = targetCash > 0
  const pctGoal   = hasGoal ? Math.min(Math.round((cashCollected / targetCash) * 100), 100) : 0
  const remaining = hasGoal ? Math.max(targetCash - cashCollected, 0) : 0
  const achieved  = hasGoal && cashCollected >= targetCash

  const barColor = achieved        ? 'bg-green-500'
    : pctGoal >= 75                ? 'bg-violet-600'
    : pctGoal >= 50                ? 'bg-amber-500'
    :                                'bg-red-500'

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">
            {label ?? 'Cash collecté'}
          </p>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-gray-900 tabular-nums">{dollar(cashCollected)}</span>
            <DeltaBadge current={cashCollected} prev={prevCashCollected} />
          </div>
        </div>
        {hasGoal && (
          <div className="text-right">
            <p className="text-[10px] text-gray-400 uppercase tracking-wide">Objectif</p>
            <p className="text-sm font-semibold text-gray-700 tabular-nums">{dollar(targetCash)}</p>
          </div>
        )}
      </div>

      {hasGoal && (
        <>
          <div className="flex items-center gap-2 mb-1.5">
            <div className="flex-1 h-2.5 rounded-full bg-gray-100 overflow-hidden">
              <div
                className={cn('h-full rounded-full transition-all', barColor)}
                style={{ width: `${pctGoal}%` }}
              />
            </div>
            <span className={cn('text-xs font-bold tabular-nums', achieved ? 'text-green-600' : 'text-gray-500')}>
              {pctGoal} %
            </span>
          </div>
          <p className="text-xs text-gray-400">
            {achieved
              ? '✓ Objectif atteint'
              : `${dollar(remaining)} restant`}
          </p>
        </>
      )}

      <div className="mt-3 pt-3 border-t border-gray-50 flex items-center justify-between text-xs text-gray-500">
        <span><span className="font-semibold text-gray-700">{closes}</span> close{closes !== 1 ? 's' : ''}</span>
        {targetCloses > 0 && (
          <span className={cn('font-medium', closes >= targetCloses ? 'text-green-600' : 'text-gray-400')}>
            / {targetCloses} objectif
          </span>
        )}
      </div>
    </div>
  )
}

export default function AdminView({ entrees, closers, cashEntries, isAdmin, teamTargetCash, teamTargetCloses, userGoals , ensemble}: {
  entrees:          CloserEntry[]
  closers:          Profil[]
  cashEntries:      CashEntry[]
  isAdmin:          boolean
  teamTargetCash:   number
  teamTargetCloses: number
  userGoals:        { user_id: string; target_cash: number; target_closes: number }[]
  ensemble?: React.ReactNode
}) {
  const { periode, offset, range, onChange: onPeriodChange, onCustomRange, customStart, customEnd } = usePeriodFilter()
  const [closerFilter, setCloserFilter] = useState<string>('tout')
  const [contentTab, setContentTab]     = useState<'ensemble' | 'activite' | 'semaine'>(ensemble ? 'ensemble' : 'activite')
  const [modalOuverte, setModalOuverte] = useState(false)
  const [entreeEnEdit, setEntreeEnEdit] = useState<CloserEntry | null>(null)
  const [pending, startTransition]      = useTransition()

  const profileMap = useMemo(
    () => new Map(closers.map(c => [c.id, c.full_name ?? 'Inconnu'])),
    [closers],
  )

  const prevRange = useMemo(() => computePrevRange(periode, offset, range), [periode, offset, range])

  // Period filter only (for per-closer breakdown table)
  const filtreePeriode = useMemo(
    () => !range.start ? [] : entrees.filter(e => e.entry_date >= range.start && e.entry_date <= range.end),
    [entrees, range],
  )

  // Period + closer (for KPIs + detail table)
  const filtrees = useMemo(() => {
    if (closerFilter === 'tout') return filtreePeriode
    return filtreePeriode.filter(e => e.user_id === closerFilter)
  }, [filtreePeriode, closerFilter])

  // Previous period (same closer filter)
  const filtreesPrev = useMemo(() => {
    const base = entrees.filter(e => e.entry_date >= prevRange.start && e.entry_date <= prevRange.end)
    if (closerFilter === 'tout') return base
    return base.filter(e => e.user_id === closerFilter)
  }, [entrees, prevRange, closerFilter])

  const kpis     = useMemo(() => computeKpis(filtrees),     [filtrees])
  const kpisPrev = useMemo(() => computeKpis(filtreesPrev), [filtreesPrev])

  const statsParCloser = useMemo(() => {
    const agg = new Map<string, {
      scheduled: number; shows: number; pitches: number; closes: number;
      cash_collected: number; revenue: number
    }>()
    for (const e of filtreePeriode) {
      const cur = agg.get(e.user_id) ?? { scheduled: 0, shows: 0, pitches: 0, closes: 0, cash_collected: 0, revenue: 0 }
      agg.set(e.user_id, {
        scheduled:      cur.scheduled      + e.scheduled_calls,
        shows:          cur.shows          + e.show_calls,
        pitches:        cur.pitches        + e.pitch_calls,
        closes:         cur.closes         + e.closes,
        cash_collected: cur.cash_collected + e.cash_collected,
        revenue:        cur.revenue        + e.revenue,
      })
    }
    return Array.from(agg.entries())
      .map(([uid, s]) => ({ uid, nom: profileMap.get(uid) ?? 'Inconnu', ...s }))
      .sort((a, b) => b.closes - a.closes)
  }, [filtreePeriode, profileMap])

  const chartData = useMemo(() => [
    { name: 'Schedulés', current: kpis.scheduled,    prev: kpisPrev.scheduled    },
    { name: 'Shows',     current: kpis.shows,         prev: kpisPrev.shows         },
    { name: 'Pitches',   current: kpis.pitches,       prev: kpisPrev.pitches       },
    { name: 'Closes',    current: kpis.closes,        prev: kpisPrev.closes        },
  ], [kpis, kpisPrev])

  function handleDelete(id: string) {
    if (!confirm('Supprimer cette entrée ?')) return
    startTransition(async () => { await supprimerEntree(id) })
  }

  const nomCloser = closerFilter === 'tout' ? null : (profileMap.get(closerFilter) ?? null)

  // ── Semaine ISO ────────────────────────────────────────────────
  function isoWeekInfo(dateStr: string) {
    const d = new Date(dateStr + 'T00:00')
    const day = d.getDay() || 7
    const thu = new Date(d); thu.setDate(d.getDate() + 4 - day)
    const isoYear = thu.getFullYear()
    const jan4 = new Date(isoYear, 0, 4)
    const week = Math.round(((thu.getTime() - jan4.getTime()) / 86400000 + (jan4.getDay() || 7) - 1) / 7) + 1
    const mon = new Date(d); mon.setDate(d.getDate() - day + 1)
    const sun = new Date(mon); sun.setDate(mon.getDate() + 6)
    return { isoYear, week, weekStart: mon.toISOString().slice(0, 10), weekEnd: sun.toISOString().slice(0, 10) }
  }

  const filteredCashEntries = useMemo(() => {
    if (!range.start) return []
    const inPeriod = cashEntries.filter(e => e.entry_date >= range.start && e.entry_date <= range.end)
    if (closerFilter === 'tout') return inPeriod
    return inPeriod.filter(e => e.closed_by === closerFilter)
  }, [cashEntries, range, closerFilter])

  const weeklyStats = useMemo(() => {
    type WeekRow = {
      isoYear: number; week: number; weekStart: string; weekEnd: string
      scheduled: number; shows: number; pitches: number
      closes: number; cashDeals: number; cashRecurrents: number
    }
    const map = new Map<string, WeekRow>()

    // Activity (scheduled/shows/pitches) from closer_entries
    for (const e of filtrees) {
      const { isoYear, week, weekStart, weekEnd } = isoWeekInfo(e.entry_date)
      const key = `${isoYear}-${String(week).padStart(2, '0')}`
      const cur = map.get(key) ?? { isoYear, week, weekStart, weekEnd, scheduled: 0, shows: 0, pitches: 0, closes: 0, cashDeals: 0, cashRecurrents: 0 }
      cur.scheduled += e.scheduled_calls
      cur.shows     += e.show_calls
      cur.pitches   += e.pitch_calls
      map.set(key, cur)
    }

    // Closes + cash from actual cash_entries
    for (const e of filteredCashEntries) {
      const { isoYear, week, weekStart, weekEnd } = isoWeekInfo(e.entry_date)
      const key = `${isoYear}-${String(week).padStart(2, '0')}`
      const cur = map.get(key) ?? { isoYear, week, weekStart, weekEnd, scheduled: 0, shows: 0, pitches: 0, closes: 0, cashDeals: 0, cashRecurrents: 0 }
      const isRecurring = e.close_type === 'recurring' || (e.notes?.startsWith('Récurrent') ?? false)
      if (isRecurring) {
        cur.cashRecurrents += e.collected ?? 0
      } else {
        cur.closes    += 1
        cur.cashDeals += e.collected ?? 0
      }
      map.set(key, cur)
    }

    return Array.from(map.entries()).sort(([a], [b]) => b.localeCompare(a)).map(([, v]) => v)
  }, [filtrees, filteredCashEntries])

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">

      <PageHeader
        titre="Suivi Closers"
        subtitle="Performance et activité de l'équipe"
        action={
          <button
            onClick={() => setModalOuverte(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-lg transition-colors"
          >
            <Plus size={15} />
            Ajouter
          </button>
        }
      />

      {/* Content tabs */}
      <div className="flex items-center gap-1 bg-gray-100 rounded-xl p-1 w-fit">
        {ensemble && (
          <button
            onClick={() => setContentTab('ensemble')}
            className={cn('px-4 py-2 text-sm font-medium rounded-lg transition-colors',
              contentTab === 'ensemble' ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500 hover:text-gray-700')}
          >
            Vue d&apos;ensemble
          </button>
        )}
        <button
          onClick={() => setContentTab('activite')}
          className={cn('px-4 py-2 text-sm font-medium rounded-lg transition-colors',
            contentTab === 'activite' ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500 hover:text-gray-700')}
        >
          Activité
        </button>
        <button
          onClick={() => setContentTab('semaine')}
          className={cn('px-4 py-2 text-sm font-medium rounded-lg transition-colors',
            contentTab === 'semaine' ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500 hover:text-gray-700')}
        >
          Par semaine
        </button>
      </div>

      {contentTab === 'ensemble' ? ensemble : <>
      {/* Filters row */}
      <div className="flex items-center gap-4 flex-wrap">
        <PeriodFilter
          periode={periode} offset={offset} onChange={onPeriodChange}
          customStart={customStart} customEnd={customEnd} onCustomRange={onCustomRange}
        />
        <select
          value={closerFilter}
          onChange={e => setCloserFilter(e.target.value)}
          className="px-3 py-1.5 rounded-lg border border-gray-200 text-sm text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-violet-500"
        >
          <option value="tout">Tous les closers</option>
          {closers.map(c => (
            <option key={c.id} value={c.id}>{c.full_name ?? c.id}</option>
          ))}
        </select>
      </div>

      {nomCloser && (
        <div className="flex items-center gap-2 px-3 py-2 bg-violet-50 rounded-lg border border-violet-100 w-fit">
          <span className="w-2 h-2 rounded-full bg-violet-500" />
          <span className="text-sm font-medium text-violet-800">{nomCloser}</span>
          <button onClick={() => setCloserFilter('tout')} className="text-violet-400 hover:text-violet-700 ml-1 text-xs">✕</button>
        </div>
      )}

      {contentTab === 'activite' && (<>

      {/* KPIs activité */}
      <div>
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">
          Activité{nomCloser ? ` — ${nomCloser}` : ' équipe'}
        </p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-1">
            <MetricCard label="Schedulés"  value={kpis.scheduled}          icon={Phone}        color="violet" sub={`${kpis.shows} shows réalisés`} />
            <DeltaBadge current={kpis.scheduled} prev={kpisPrev.scheduled} />
          </div>
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-1">
            <MetricCard label="Show rate"  value={`${kpis.showRate} %`}    icon={TrendingUp}   color="blue"   sub={`${kpis.shows} / ${kpis.scheduled}`} />
            <DeltaBadge current={kpis.showRate} prev={kpisPrev.showRate} />
          </div>
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-1">
            <MetricCard label="Pitch rate" value={`${kpis.pitchRate} %`}   icon={Target}       color="amber"  sub={`${kpis.pitches} / ${kpis.shows}`} />
            <DeltaBadge current={kpis.pitchRate} prev={kpisPrev.pitchRate} />
          </div>
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-1">
            <MetricCard label="Close rate" value={`${kpis.closeRate} %`}   icon={CheckCircle2} color="green"  sub={`${kpis.closes} / ${kpis.pitches} pitches`} />
            <DeltaBadge current={kpis.closeRate} prev={kpisPrev.closeRate} />
          </div>
        </div>
      </div>

      {/* KPIs financier */}
      <div>
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Financier</p>
        {(() => {
          const activeUserGoal = closerFilter !== 'tout'
            ? userGoals.find(g => g.user_id === closerFilter)
            : null
          const targetCash   = activeUserGoal ? activeUserGoal.target_cash   : teamTargetCash
          const targetCloses = activeUserGoal ? activeUserGoal.target_closes  : teamTargetCloses
          return (
            <GoalProgressCard
              cashCollected={kpis.cash_collected}
              prevCashCollected={kpisPrev.cash_collected}
              targetCash={targetCash}
              closes={kpis.closes}
              targetCloses={targetCloses}
              label={closerFilter !== 'tout' ? 'Cash collecté' : 'Cash collecté équipe'}
            />
          )
        })()}
      </div>

      {/* Graphique comparatif */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-50 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-gray-900">Comparatif période précédente</h3>
            <p className="text-xs text-gray-400 mt-0.5">{range.label} vs {prevRange.label}</p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="flex items-center gap-1.5"><span className="w-3 h-2 rounded-sm inline-block bg-violet-600" />{range.label}</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-2 rounded-sm inline-block bg-gray-200" />{prevRange.label}</span>
          </div>
        </div>
        <div className="p-5">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={chartData} barGap={4} barCategoryGap="30%">
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{ borderRadius: 8, border: '1px solid #f3f4f6', fontSize: 12 }}
                cursor={{ fill: '#f9fafb' }}
              />
              <Bar dataKey="current" name={range.label}    fill="#831e3e" radius={[4, 4, 0, 0]} />
              <Bar dataKey="prev"    name={prevRange.label} fill="#e5e7eb" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Stats par closer — toujours toute l'équipe pour la période */}
      {closerFilter === 'tout' && statsParCloser.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-50">
            <h3 className="text-sm font-semibold text-gray-900">Performance par closer</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-50 text-xs font-medium text-gray-400 uppercase tracking-wide">
                  <th className="px-4 py-2.5 text-left">Closer</th>
                  <th className="px-4 py-2.5 text-right">Sched.</th>
                  <th className="px-4 py-2.5 text-right">Shows</th>
                  <th className="px-4 py-2.5 text-right">Show %</th>
                  <th className="px-4 py-2.5 text-right">Pitches</th>
                  <th className="px-4 py-2.5 text-right">Pitch %</th>
                  <th className="px-4 py-2.5 text-right">Closes</th>
                  <th className="px-4 py-2.5 text-right">Close %</th>
                  <th className="px-4 py-2.5 text-right">Cash</th>
                  <th className="px-4 py-2.5 text-right min-w-[140px]">Progression</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {statsParCloser.map(s => {
                  const ug = userGoals.find(g => g.user_id === s.uid)
                  const tgt = ug?.target_cash ?? 0
                  const goalPct = tgt > 0 ? Math.min(Math.round((s.cash_collected / tgt) * 100), 100) : 0
                  const barCol = goalPct >= 100 ? 'bg-green-500' : goalPct >= 75 ? 'bg-violet-600' : goalPct >= 50 ? 'bg-amber-500' : 'bg-red-400'
                  return (
                    <tr
                      key={s.uid}
                      className="hover:bg-violet-50/30 transition-colors cursor-pointer"
                      onClick={() => setCloserFilter(s.uid)}
                    >
                      <td className="px-4 py-3 font-medium text-gray-800">{s.nom}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-600">{s.scheduled}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-600">{s.shows}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={pct(s.shows, s.scheduled)} /></td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-600">{s.pitches}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={pct(s.pitches, s.shows)} /></td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-800">{s.closes}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={pct(s.closes, s.pitches)} bold /></td>
                      <td className="px-4 py-3 text-right tabular-nums text-blue-700 font-medium">{dollar(s.cash_collected)}</td>
                      <td className="px-4 py-3">
                        {tgt > 0 ? (
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full bg-gray-100 overflow-hidden min-w-[60px]">
                              <div className={cn('h-full rounded-full', barCol)} style={{ width: `${goalPct}%` }} />
                            </div>
                            <span className="text-xs tabular-nums text-gray-500 shrink-0">{goalPct}%</span>
                          </div>
                        ) : (
                          <span className="text-gray-300 text-xs">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-gray-100 bg-gray-50/50 font-semibold text-gray-700 text-xs">
                  <td className="px-4 py-3 text-gray-500 uppercase tracking-wide">Totaux</td>
                  <td className="px-4 py-3 text-right tabular-nums">{kpis.scheduled}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{kpis.shows}</td>
                  <td className="px-4 py-3 text-right"><PctBadge value={kpis.showRate} /></td>
                  <td className="px-4 py-3 text-right tabular-nums">{kpis.pitches}</td>
                  <td className="px-4 py-3 text-right"><PctBadge value={kpis.pitchRate} /></td>
                  <td className="px-4 py-3 text-right tabular-nums">{kpis.closes}</td>
                  <td className="px-4 py-3 text-right"><PctBadge value={kpis.closeRate} bold /></td>
                  <td className="px-4 py-3 text-right tabular-nums text-blue-700">{dollar(kpis.cash_collected)}</td>
                  <td className="px-4 py-3" />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      </>)}

      {/* Stats par semaine */}
      {contentTab === 'semaine' && weeklyStats.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-50">
            <h3 className="text-sm font-semibold text-gray-900">Par semaine{nomCloser ? ` — ${nomCloser}` : ''}</h3>
            <p className="text-xs text-gray-400 mt-0.5">Agrégé par semaine ISO (lundi–dimanche)</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-50 text-xs font-medium text-gray-400 uppercase tracking-wide bg-gray-50">
                  <th className="px-4 py-2.5 text-left">Semaine</th>
                  <th className="px-4 py-2.5 text-right">Sched.</th>
                  <th className="px-4 py-2.5 text-right">Shows</th>
                  <th className="px-4 py-2.5 text-right">Show %</th>
                  <th className="px-4 py-2.5 text-right">Pitches</th>
                  <th className="px-4 py-2.5 text-right">Closes</th>
                  <th className="px-4 py-2.5 text-right">Close %</th>
                  <th className="px-4 py-2.5 text-right">Cash Deals</th>
                  <th className="px-4 py-2.5 text-right">Cash Récurrents</th>
                  <th className="px-4 py-2.5 text-right">Total Cash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {weeklyStats.map(w => {
                  const fmtD = (s: string) => new Date(s + 'T00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
                  return (
                    <tr key={`${w.isoYear}-${w.week}`} className="hover:bg-violet-50/20 transition-colors">
                      <td className="px-4 py-3">
                        <span className="font-semibold text-gray-800">S{w.week}</span>
                        <span className="ml-2 text-xs text-gray-400">{fmtD(w.weekStart)} – {fmtD(w.weekEnd)}</span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-600">{w.scheduled}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-600">{w.shows}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={pct(w.shows, w.scheduled)} /></td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-600">{w.pitches}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold text-gray-900">{w.closes}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={pct(w.closes, w.pitches)} bold /></td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-blue-700">{w.cashDeals > 0 ? dollar(w.cashDeals) : <span className="text-gray-300">—</span>}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-violet-600">{w.cashRecurrents > 0 ? dollar(w.cashRecurrents) : <span className="text-gray-300">—</span>}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold text-gray-900">{(w.cashDeals + w.cashRecurrents) > 0 ? dollar(w.cashDeals + w.cashRecurrents) : <span className="text-gray-300">—</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                {(() => {
                  const totCloses = weeklyStats.reduce((s, w) => s + w.closes, 0)
                  const totDeals  = weeklyStats.reduce((s, w) => s + w.cashDeals, 0)
                  const totRecur  = weeklyStats.reduce((s, w) => s + w.cashRecurrents, 0)
                  const totSched  = weeklyStats.reduce((s, w) => s + w.scheduled, 0)
                  const totShows  = weeklyStats.reduce((s, w) => s + w.shows, 0)
                  const totPitch  = weeklyStats.reduce((s, w) => s + w.pitches, 0)
                  return (
                    <tr className="border-t-2 border-gray-200 bg-gray-50 text-xs font-bold text-gray-700">
                      <td className="px-4 py-3 text-gray-400 uppercase tracking-wide">Total</td>
                      <td className="px-4 py-3 text-right tabular-nums">{totSched}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{totShows}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={pct(totShows, totSched)} /></td>
                      <td className="px-4 py-3 text-right tabular-nums">{totPitch}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{totCloses}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={pct(totCloses, totPitch)} bold /></td>
                      <td className="px-4 py-3 text-right tabular-nums text-blue-700">{dollar(totDeals)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-violet-600">{dollar(totRecur)}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold text-gray-900">{dollar(totDeals + totRecur)}</td>
                    </tr>
                  )
                })()}
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {contentTab === 'activite' && (<>

      {/* Entrées détaillées */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-50 flex items-center gap-3">
          <h3 className="text-sm font-semibold text-gray-900">Entrées détaillées</h3>
          <span className="text-xs text-gray-400 bg-gray-50 px-2 py-0.5 rounded-full">
            {filtrees.length} entrée{filtrees.length !== 1 ? 's' : ''}
          </span>
        </div>

        {filtrees.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm text-gray-400">Aucune entrée pour cette sélection</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-50 text-xs font-medium text-gray-400 uppercase tracking-wide">
                  <th className="px-4 py-2.5 text-left">Date</th>
                  <th className="px-4 py-2.5 text-left">Closer</th>
                  <th className="px-4 py-2.5 text-right">Sched.</th>
                  <th className="px-4 py-2.5 text-right">Shows</th>
                  <th className="px-4 py-2.5 text-right">Show %</th>
                  <th className="px-4 py-2.5 text-right">Pitches</th>
                  <th className="px-4 py-2.5 text-right">Pitch %</th>
                  <th className="px-4 py-2.5 text-right">Closes</th>
                  <th className="px-4 py-2.5 text-right">Close %</th>
                  <th className="px-4 py-2.5 text-right">Cash</th>
                  <th className="px-4 py-2.5 text-right">Revenue</th>
                  <th className="px-4 py-2.5 text-left">Notes</th>
                  {isAdmin && <th className="px-4 py-2.5" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtrees.map(e => (
                  <tr key={e.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">
                      {formatDate(e.entry_date, MOIS_COURT)}
                    </td>
                    <td className="px-4 py-3 font-medium text-gray-800">{profileMap.get(e.user_id) ?? '—'}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-600">{e.scheduled_calls}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-600">{e.show_calls}</td>
                    <td className="px-4 py-3 text-right"><PctBadge value={pct(e.show_calls, e.scheduled_calls)} /></td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-600">{e.pitch_calls}</td>
                    <td className="px-4 py-3 text-right"><PctBadge value={pct(e.pitch_calls, e.show_calls)} /></td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-800">{e.closes}</td>
                    <td className="px-4 py-3 text-right"><PctBadge value={pct(e.closes, e.show_calls)} bold /></td>
                    <td className="px-4 py-3 text-right tabular-nums text-blue-700 font-medium">
                      {e.cash_collected > 0 ? dollar(e.cash_collected) : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-600">
                      {e.revenue > 0 ? dollar(e.revenue) : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-400 max-w-[120px] truncate">{e.notes ?? '—'}</td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => setEntreeEnEdit(e)}
                            title="Modifier"
                            className="p-1.5 text-gray-200 hover:text-violet-500 hover:bg-violet-50 rounded transition-colors"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            onClick={() => handleDelete(e.id)}
                            disabled={pending}
                            title="Supprimer"
                            className="p-1.5 text-gray-200 hover:text-red-500 hover:bg-red-50 rounded transition-colors disabled:opacity-40"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      </>)}

      </>}

      {modalOuverte && (
        <ModalAjout closers={closers} onClose={() => setModalOuverte(false)} />
      )}
      {entreeEnEdit && (
        <ModalModifier
          entry={entreeEnEdit}
          closerName={profileMap.get(entreeEnEdit.user_id) ?? 'Inconnu'}
          onClose={() => setEntreeEnEdit(null)}
        />
      )}
    </div>
  )
}
