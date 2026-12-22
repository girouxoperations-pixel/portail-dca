'use client'

import React, { useState, useTransition, useMemo } from 'react'
import {
  Plus, Trash2, Pencil, Phone, TrendingUp, CalendarCheck, XCircle, UserX, Ban,
  ArrowUp, ArrowDown, Minus,
} from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer,
} from 'recharts'
import { cn } from '@/lib/utils'
import { ajouterEntreeSetter, modifierEntreeSetter, supprimerEntreeSetter } from '@/app/(portal)/setter/actions'
import { MOIS_COURT, dollar, formatDate } from '@/lib/constants'
import MetricCard   from '@/components/ui/MetricCard'
import PeriodFilter, { usePeriodFilter, computePrevRange } from '@/components/ui/PeriodFilter'
import Modal        from '@/components/ui/Modal'
import PageHeader   from '@/components/layout/PageHeader'

// ── Types ─────────────────────────────────────────────────────────────

interface SetterEntry {
  id:           string
  user_id:      string
  entry_date:   string
  attempts:     number
  contacts:     number
  rdv_booked:   number
  confirmations?: number
  rdv_agenda:   number
  showed:       number
  no_show:      number
  rebook:       number
  disqualified: number
  cancelled:    number
  deals:        number
  notes:        string | null
}

interface Profil {
  id:        string
  full_name: string | null
}

interface CashEntry {
  id:              string
  entry_date:      string
  set_by:          string | null
  montant_courant: number
  collected:       number
  close_type:      string | null
  notes:           string | null
}

// ── Helpers ───────────────────────────────────────────────────────────

const INPUT_CLS =
  'w-full px-3 py-2.5 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-violet-500'

function pct(a: number, b: number) {
  return b > 0 ? Math.round((a / b) * 100) : 0
}

function PctBadge({ value, bold = false }: { value: number; bold?: boolean }) {
  const cls =
    value >= 50 ? 'bg-green-50 text-green-700 ring-1 ring-green-200' :
    value >= 30 ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200' :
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

function computeKpis(rows: SetterEntry[]) {
  const attempts     = rows.reduce((s, e) => s + e.attempts,     0)
  const contacts     = rows.reduce((s, e) => s + e.contacts,     0)
  const rdv          = rows.reduce((s, e) => s + e.rdv_booked,   0)
  const rdv_agenda   = rows.reduce((s, e) => s + e.rdv_agenda,   0)
  const showed       = rows.reduce((s, e) => s + e.showed,       0)
  const no_show      = rows.reduce((s, e) => s + e.no_show,      0)
  const rebook       = rows.reduce((s, e) => s + (e.rebook ?? 0), 0)
  const disqualified = rows.reduce((s, e) => s + e.disqualified, 0)
  const cancelled    = rows.reduce((s, e) => s + e.cancelled,    0)
  const deals        = rows.reduce((s, e) => s + e.deals,        0)
  return {
    attempts, contacts, rdv, rdv_agenda, showed, no_show, rebook, disqualified, cancelled, deals,
    contactRate: pct(contacts, attempts),
    bookRate:    pct(rdv, contacts),
    showRate:    pct(showed, rdv_agenda),
    dealRate:    pct(deals, showed),
  }
}

// ── Modal ajout ───────────────────────────────────────────────────────

function ModalAjout({ setters, onClose }: { setters: Profil[]; onClose: () => void }) {
  const [pending, startTransition] = useTransition()
  const today = new Date().toISOString().slice(0, 10)

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await ajouterEntreeSetter(fd)
      onClose()
    })
  }

  return (
    <Modal titre="Nouvelle entrée setter" onClose={onClose} maxWidth="max-w-lg" scrollable>
      <form onSubmit={handleSubmit} className="p-6 space-y-5">
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Setter</label>
          <select name="user_id" className={INPUT_CLS}>
            {setters.map(s => (
              <option key={s.id} value={s.id}>{s.full_name ?? s.id}</option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Date</label>
          <input name="entry_date" type="date" required defaultValue={today} className={INPUT_CLS} />
        </div>
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Activité</p>
          <div className="grid grid-cols-2 gap-3">
            {[
              { name: 'attempts',   label: 'Tentatives'           },
              { name: 'contacts',   label: 'Contacts'              },
              { name: 'rdv_booked', label: 'RDV Bookés'           },
              { name: 'confirmations', label: 'Confirmations webi' },
              { name: 'rdv_agenda', label: "RDV/DAY à l'agenda"   },
              { name: 'showed',     label: 'Présentés'             },
              { name: 'deals',      label: 'Deals'                 },
            ].map(f => (
              <div key={f.name} className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-gray-700">{f.label}</label>
                <input name={f.name} type="number" min="0" defaultValue="0" className={INPUT_CLS} />
              </div>
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Pertes</p>
          <div className="grid grid-cols-3 gap-3">
            {[
              { name: 'no_show',      label: 'No Show'      },
              { name: 'rebook',       label: 'Rebook'       },
              { name: 'disqualified', label: 'Disqualifiés' },
              { name: 'cancelled',    label: 'Annulés'      },
            ].map(f => (
              <div key={f.name} className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-gray-700">{f.label}</label>
                <input name={f.name} type="number" min="0" defaultValue="0" className={INPUT_CLS} />
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Notes (optionnel)</label>
          <textarea name="notes" rows={2} placeholder="Remarques…" className={`${INPUT_CLS} resize-none`} />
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

// ── Modal modifier entrée setter ──────────────────────────────────────

function ModalModifier({ entry, setterName, onClose }: {
  entry:      SetterEntry
  setterName: string
  onClose:    () => void
}) {
  const [pending, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await modifierEntreeSetter(entry.id, fd)
      onClose()
    })
  }

  return (
    <Modal titre="Modifier l'entrée" onClose={onClose} maxWidth="max-w-lg" scrollable>
      <form onSubmit={handleSubmit} className="p-6 space-y-5">
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Setter</label>
          <p className="text-sm text-gray-800 px-3 py-2.5 bg-gray-50 rounded-lg border border-gray-200">{setterName}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Date</label>
          <input name="entry_date" type="date" required defaultValue={entry.entry_date} className={INPUT_CLS} />
        </div>
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Activité</p>
          <div className="grid grid-cols-2 gap-3">
            {([
              { name: 'attempts',   label: 'Tentatives',         value: entry.attempts   },
              { name: 'contacts',   label: 'Contacts',            value: entry.contacts   },
              { name: 'rdv_booked', label: 'RDV Bookés',         value: entry.rdv_booked },
              { name: 'confirmations', label: 'Confirmations webi', value: entry.confirmations ?? 0 },
              { name: 'rdv_agenda', label: "RDV/DAY à l'agenda", value: entry.rdv_agenda },
              { name: 'showed',     label: 'Présentés',           value: entry.showed     },
              { name: 'deals',      label: 'Deals',               value: entry.deals      },
            ] as const).map(f => (
              <div key={f.name} className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-gray-700">{f.label}</label>
                <input name={f.name} type="number" min="0" defaultValue={f.value} className={INPUT_CLS} />
              </div>
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Pertes</p>
          <div className="grid grid-cols-3 gap-3">
            {([
              { name: 'no_show',      label: 'No Show',      value: entry.no_show         },
              { name: 'rebook',       label: 'Rebook',       value: entry.rebook ?? 0     },
              { name: 'disqualified', label: 'Disqualifiés', value: entry.disqualified    },
              { name: 'cancelled',    label: 'Annulés',      value: entry.cancelled       },
            ] as const).map(f => (
              <div key={f.name} className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-gray-700">{f.label}</label>
                <input name={f.name} type="number" min="0" defaultValue={f.value} className={INPUT_CLS} />
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Notes (optionnel)</label>
          <textarea name="notes" rows={2} placeholder="Remarques…" defaultValue={entry.notes ?? ''} className={`${INPUT_CLS} resize-none`} />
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

// ── GoalRdvCard ───────────────────────────────────────────────────

function GoalRdvCard({
  rdv, prevRdv, targetRdv, deals, label,
}: {
  rdv: number; prevRdv: number; targetRdv: number; deals: number; label?: string
}) {
  const hasGoal   = targetRdv > 0
  const pctGoal   = hasGoal ? Math.min(Math.round((rdv / targetRdv) * 100), 100) : 0
  const remaining = hasGoal ? Math.max(targetRdv - rdv, 0) : 0
  const achieved  = hasGoal && rdv >= targetRdv

  const barColor = achieved
    ? 'bg-green-500'
    : pctGoal >= 75  ? 'bg-violet-600'
    : pctGoal >= 50  ? 'bg-amber-500'
    :                   'bg-red-500'

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">
            {label ?? 'RDV bookés'}
          </p>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-gray-900 tabular-nums">{rdv}</span>
            <DeltaBadge current={rdv} prev={prevRdv} />
          </div>
        </div>
        {hasGoal && (
          <div className="text-right">
            <p className="text-[10px] text-gray-400 uppercase tracking-wide">Objectif</p>
            <p className="text-sm font-semibold text-gray-700 tabular-nums">{targetRdv} RDV</p>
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
            {achieved ? '✓ Objectif atteint' : `${remaining} RDV restant${remaining > 1 ? 's' : ''}`}
          </p>
        </>
      )}

      <div className="mt-3 pt-3 border-t border-gray-50 flex items-center justify-between text-xs text-gray-500">
        <span><span className="font-semibold text-gray-700">{deals}</span> deal{deals !== 1 ? 's' : ''} closés</span>
      </div>
    </div>
  )
}

export default function AdminSetterView({ entrees, setters, cashEntries, isAdmin, userGoals , ensemble}: {
  entrees:     SetterEntry[]
  setters:     Profil[]
  cashEntries: CashEntry[]
  isAdmin:     boolean
  userGoals:   { user_id: string; target_rdv: number; target_calls: number }[]
  ensemble?: React.ReactNode
}) {
  const { periode, offset, range, onChange: onPeriodChange, onCustomRange, customStart, customEnd } = usePeriodFilter()
  const [setterFilter, setSetterFilter] = useState<string>('tout')
  const [contentTab, setContentTab]     = useState<'ensemble' | 'activite' | 'semaine'>(ensemble ? 'ensemble' : 'activite')
  const [modalOuverte, setModalOuverte] = useState(false)
  const [entreeEnEdit, setEntreeEnEdit] = useState<SetterEntry | null>(null)
  const [pending, startTransition]      = useTransition()

  const profileMap = useMemo(
    () => new Map(setters.map(s => [s.id, s.full_name ?? 'Inconnu'])),
    [setters],
  )

  const prevRange = useMemo(() => computePrevRange(periode, offset, range), [periode, offset, range])

  const filtreePeriode = useMemo(
    () => !range.start ? [] : entrees.filter(e => e.entry_date >= range.start && e.entry_date <= range.end),
    [entrees, range],
  )

  const filtrees = useMemo(() => {
    if (setterFilter === 'tout') return filtreePeriode
    return filtreePeriode.filter(e => e.user_id === setterFilter)
  }, [filtreePeriode, setterFilter])

  const filtreesPrev = useMemo(() => {
    const base = entrees.filter(e => e.entry_date >= prevRange.start && e.entry_date <= prevRange.end)
    if (setterFilter === 'tout') return base
    return base.filter(e => e.user_id === setterFilter)
  }, [entrees, prevRange, setterFilter])

  const kpis     = useMemo(() => computeKpis(filtrees),     [filtrees])
  const kpisPrev = useMemo(() => computeKpis(filtreesPrev), [filtreesPrev])

  const statsParSetter = useMemo(() => {
    const agg = new Map<string, {
      attempts: number; contacts: number; rdv: number; rdv_agenda: number;
      showed: number; no_show: number; rebook: number; disqualified: number; cancelled: number; deals: number
    }>()
    for (const e of filtreePeriode) {
      const cur = agg.get(e.user_id) ?? {
        attempts: 0, contacts: 0, rdv: 0, rdv_agenda: 0, showed: 0, no_show: 0, rebook: 0, disqualified: 0, cancelled: 0, deals: 0,
      }
      agg.set(e.user_id, {
        attempts:     cur.attempts     + e.attempts,
        contacts:     cur.contacts     + e.contacts,
        rdv:          cur.rdv          + e.rdv_booked,
        rdv_agenda:   cur.rdv_agenda   + e.rdv_agenda,
        showed:       cur.showed       + e.showed,
        no_show:      cur.no_show      + e.no_show,
        rebook:       cur.rebook       + (e.rebook ?? 0),
        disqualified: cur.disqualified + e.disqualified,
        cancelled:    cur.cancelled    + e.cancelled,
        deals:        cur.deals        + e.deals,
      })
    }
    return Array.from(agg.entries())
      .map(([uid, s]) => ({ uid, nom: profileMap.get(uid) ?? 'Inconnu', ...s }))
      .sort((a, b) => b.rdv - a.rdv)
  }, [filtreePeriode, profileMap])

  const chartData = useMemo(() => [
    { name: 'Tentatives', current: kpis.attempts,   prev: kpisPrev.attempts   },
    { name: 'Contacts',   current: kpis.contacts,   prev: kpisPrev.contacts   },
    { name: 'RDV',        current: kpis.rdv,         prev: kpisPrev.rdv         },
    { name: 'Agenda',     current: kpis.rdv_agenda,  prev: kpisPrev.rdv_agenda  },
    { name: 'Présentés',  current: kpis.showed,     prev: kpisPrev.showed     },
    { name: 'Deals',      current: kpis.deals,      prev: kpisPrev.deals      },
  ], [kpis, kpisPrev])

  function handleDelete(id: string) {
    if (!confirm('Supprimer cette entrée ?')) return
    startTransition(async () => { await supprimerEntreeSetter(id) })
  }

  const nomSetter = setterFilter === 'tout' ? null : (profileMap.get(setterFilter) ?? null)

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
    if (setterFilter === 'tout') return inPeriod
    return inPeriod.filter(e => e.set_by === setterFilter)
  }, [cashEntries, range, setterFilter])

  const weeklyStats = useMemo(() => {
    type WeekRow = {
      isoYear: number; week: number; weekStart: string; weekEnd: string
      attempts: number; contacts: number; rdv: number; rdvAgenda: number; showed: number; noShow: number; rebook: number
      deals: number; cashDeals: number; cashRecurrents: number
    }
    const map = new Map<string, WeekRow>()

    // Activity from setter_entries
    for (const e of filtrees) {
      const { isoYear, week, weekStart, weekEnd } = isoWeekInfo(e.entry_date)
      const key = `${isoYear}-${String(week).padStart(2, '0')}`
      const cur = map.get(key) ?? { isoYear, week, weekStart, weekEnd, attempts: 0, contacts: 0, rdv: 0, rdvAgenda: 0, showed: 0, noShow: 0, rebook: 0, deals: 0, cashDeals: 0, cashRecurrents: 0 }
      cur.attempts  += e.attempts
      cur.contacts  += e.contacts
      cur.rdv       += e.rdv_booked
      cur.rdvAgenda += e.rdv_agenda
      cur.showed    += e.showed
      cur.noShow    += e.no_show
      cur.rebook    += (e.rebook ?? 0)
      map.set(key, cur)
    }

    // Deals + cash from actual cash_entries (set_by = this setter)
    for (const e of filteredCashEntries) {
      const { isoYear, week, weekStart, weekEnd } = isoWeekInfo(e.entry_date)
      const key = `${isoYear}-${String(week).padStart(2, '0')}`
      const cur = map.get(key) ?? { isoYear, week, weekStart, weekEnd, attempts: 0, contacts: 0, rdv: 0, rdvAgenda: 0, showed: 0, noShow: 0, rebook: 0, deals: 0, cashDeals: 0, cashRecurrents: 0 }
      const isRecurring = e.close_type === 'recurring' || e.close_type === 'financement' || (e.notes?.startsWith('Récurrent') ?? false)
      if (isRecurring) {
        cur.cashRecurrents += e.collected ?? 0
      } else {
        cur.deals     += 1
        cur.cashDeals += e.collected ?? 0
      }
      map.set(key, cur)
    }

    return Array.from(map.entries()).sort(([a], [b]) => b.localeCompare(a)).map(([, v]) => v)
  }, [filtrees, filteredCashEntries])

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">

      <PageHeader
        titre="Suivi Setters"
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
          value={setterFilter}
          onChange={e => setSetterFilter(e.target.value)}
          className="px-3 py-1.5 rounded-lg border border-gray-200 text-sm text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-violet-500"
        >
          <option value="tout">Tous les setters</option>
          {setters.map(s => (
            <option key={s.id} value={s.id}>{s.full_name ?? s.id}</option>
          ))}
        </select>
      </div>

      {nomSetter && (
        <div className="flex items-center gap-2 px-3 py-2 bg-violet-50 rounded-lg border border-violet-100 w-fit">
          <span className="w-2 h-2 rounded-full bg-violet-500" />
          <span className="text-sm font-medium text-violet-800">{nomSetter}</span>
          <button onClick={() => setSetterFilter('tout')} className="text-violet-400 hover:text-violet-700 ml-1 text-xs">✕</button>
        </div>
      )}

      {contentTab === 'activite' && (<>

      {/* KPIs activité */}
      <div>
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">
          Activité{nomSetter ? ` — ${nomSetter}` : ' équipe'}
        </p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-1">
            <MetricCard label="Tentatives"      value={kpis.attempts}           icon={Phone}        color="violet" sub={`${kpis.contacts} contacts`} />
            <DeltaBadge current={kpis.attempts} prev={kpisPrev.attempts} />
          </div>
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-1">
            <MetricCard label="Taux de contact" value={`${kpis.contactRate} %`} icon={TrendingUp}   color="blue"   sub={`${kpis.contacts} / ${kpis.attempts}`} />
            <DeltaBadge current={kpis.contactRate} prev={kpisPrev.contactRate} />
          </div>
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-1">
            <MetricCard label="RDV Bookés"      value={kpis.rdv}                icon={CalendarCheck} color="green"  sub={`Taux book : ${kpis.bookRate} %`} />
            <DeltaBadge current={kpis.rdv} prev={kpisPrev.rdv} />
          </div>
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-1">
            <MetricCard label="Taux de show"    value={`${kpis.showRate} %`}    icon={TrendingUp}   color="amber"  sub={`${kpis.showed} / ${kpis.rdv_agenda} à l'agenda`} />
            <DeltaBadge current={kpis.showRate} prev={kpisPrev.showRate} />
          </div>
        </div>
      </div>

      {/* KPIs pertes */}
      <div>
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Pertes équipe</p>
        <div className="grid grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-1">
            <MetricCard label="No Show"      value={kpis.no_show}      icon={XCircle} color="violet" sub="RDV non honorés" />
            <DeltaBadge current={kpis.no_show} prev={kpisPrev.no_show} />
          </div>
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-1">
            <MetricCard label="Rebook"       value={kpis.rebook}       icon={XCircle} color="amber"  sub="RDV reprogrammés" />
            <DeltaBadge current={kpis.rebook} prev={kpisPrev.rebook} />
          </div>
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-1">
            <MetricCard label="Disqualifiés" value={kpis.disqualified} icon={UserX}   color="amber"  sub="Prospects écartés" />
            <DeltaBadge current={kpis.disqualified} prev={kpisPrev.disqualified} />
          </div>
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 space-y-1">
            <MetricCard label="Annulés"      value={kpis.cancelled}    icon={Ban}     color="violet" sub="RDV annulés" />
            <DeltaBadge current={kpis.cancelled} prev={kpisPrev.cancelled} />
          </div>
        </div>
      </div>

      {/* Progression RDV */}
      <div>
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Progression</p>
        {(() => {
          const activeUserGoal = setterFilter !== 'tout'
            ? userGoals.find(g => g.user_id === setterFilter)
            : null
          const totalTargetRdv = activeUserGoal
            ? activeUserGoal.target_rdv
            : userGoals.reduce((s, g) => s + g.target_rdv, 0)
          return (
            <GoalRdvCard
              rdv={kpis.rdv}
              prevRdv={kpisPrev.rdv}
              targetRdv={totalTargetRdv}
              deals={kpis.deals}
              label={setterFilter !== 'tout' ? 'RDV bookés' : 'RDV bookés équipe'}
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

      {/* Stats par setter */}
      {setterFilter === 'tout' && statsParSetter.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-50">
            <h3 className="text-sm font-semibold text-gray-900">Performance par setter</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-50 text-xs font-medium text-gray-400 uppercase tracking-wide">
                  <th className="px-4 py-2.5 text-left">Setter</th>
                  <th className="px-4 py-2.5 text-right">Tent.</th>
                  <th className="px-4 py-2.5 text-right">Contacts</th>
                  <th className="px-4 py-2.5 text-right">Contact %</th>
                  <th className="px-4 py-2.5 text-right">RDV</th>
                  <th className="px-4 py-2.5 text-right min-w-[140px]">Progression</th>
                  <th className="px-4 py-2.5 text-right">Agenda</th>
                  <th className="px-4 py-2.5 text-right">Book %</th>
                  <th className="px-4 py-2.5 text-right">Présentés</th>
                  <th className="px-4 py-2.5 text-right">Show %</th>
                  <th className="px-4 py-2.5 text-right">Deals</th>
                  <th className="px-4 py-2.5 text-right">No Show</th>
                  <th className="px-4 py-2.5 text-right">Rebook</th>
                  <th className="px-4 py-2.5 text-right">Disq.</th>
                  <th className="px-4 py-2.5 text-right">Annulés</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {statsParSetter.map(s => {
                  const ug = userGoals.find(g => g.user_id === s.uid)
                  const tgt = ug?.target_rdv ?? 0
                  const goalPct = tgt > 0 ? Math.min(Math.round((s.rdv / tgt) * 100), 100) : 0
                  const barCol = goalPct >= 100 ? 'bg-green-500' : goalPct >= 75 ? 'bg-violet-600' : goalPct >= 50 ? 'bg-amber-500' : 'bg-red-400'
                  return (
                    <tr
                      key={s.uid}
                      className="hover:bg-violet-50/30 transition-colors cursor-pointer"
                      onClick={() => setSetterFilter(s.uid)}
                    >
                      <td className="px-4 py-3 font-medium text-gray-800">{s.nom}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-600">{s.attempts}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-600">{s.contacts}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={pct(s.contacts, s.attempts)} /></td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-800">{s.rdv}</td>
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
                      <td className="px-4 py-3 text-right tabular-nums text-blue-700">{s.rdv_agenda}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={pct(s.rdv, s.contacts)} /></td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-600">{s.showed}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={pct(s.showed, s.rdv_agenda)} bold /></td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-green-700">{s.deals > 0 ? s.deals : <span className="text-gray-300">—</span>}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-red-400">{s.no_show}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-orange-400">{s.rebook > 0 ? s.rebook : <span className="text-gray-200">—</span>}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-400">{s.disqualified}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-400">{s.cancelled}</td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-gray-100 bg-gray-50/50 font-semibold text-gray-700 text-xs">
                  <td className="px-4 py-3 text-gray-500 uppercase tracking-wide">Totaux</td>
                  <td className="px-4 py-3 text-right tabular-nums">{kpis.attempts}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{kpis.contacts}</td>
                  <td className="px-4 py-3 text-right"><PctBadge value={kpis.contactRate} /></td>
                  <td className="px-4 py-3 text-right tabular-nums">{kpis.rdv}</td>
                  <td className="px-4 py-3" />
                  <td className="px-4 py-3 text-right tabular-nums text-blue-700">{kpis.rdv_agenda}</td>
                  <td className="px-4 py-3 text-right"><PctBadge value={kpis.bookRate} /></td>
                  <td className="px-4 py-3 text-right tabular-nums">{kpis.showed}</td>
                  <td className="px-4 py-3 text-right"><PctBadge value={kpis.showRate} bold /></td>
                  <td className="px-4 py-3 text-right tabular-nums text-green-700 font-semibold">{kpis.deals}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-red-400">{kpis.no_show}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-orange-400">{kpis.rebook}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{kpis.disqualified}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{kpis.cancelled}</td>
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
            <h3 className="text-sm font-semibold text-gray-900">Par semaine{nomSetter ? ` — ${nomSetter}` : ''}</h3>
            <p className="text-xs text-gray-400 mt-0.5">Agrégé par semaine ISO (lundi–dimanche)</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-50 text-xs font-medium text-gray-400 uppercase tracking-wide bg-gray-50">
                  <th className="px-4 py-2.5 text-left">Semaine</th>
                  <th className="px-4 py-2.5 text-right">Tent.</th>
                  <th className="px-4 py-2.5 text-right">Contacts</th>
                  <th className="px-4 py-2.5 text-right">Contact %</th>
                  <th className="px-4 py-2.5 text-right">RDV</th>
                  <th className="px-4 py-2.5 text-right">Book %</th>
                  <th className="px-4 py-2.5 text-right">Présentés</th>
                  <th className="px-4 py-2.5 text-right">Show %</th>
                  <th className="px-4 py-2.5 text-right">Deals</th>
                  <th className="px-4 py-2.5 text-right">Cash Deals</th>
                  <th className="px-4 py-2.5 text-right">Cash Récurrents</th>
                  <th className="px-4 py-2.5 text-right">Total Cash</th>
                  <th className="px-4 py-2.5 text-right">No Show</th>
                  <th className="px-4 py-2.5 text-right">Rebook</th>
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
                      <td className="px-4 py-3 text-right tabular-nums text-gray-600">{w.attempts}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-600">{w.contacts}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={pct(w.contacts, w.attempts)} /></td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-800">{w.rdv}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={pct(w.rdv, w.contacts)} /></td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-600">{w.showed}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={pct(w.showed, w.rdvAgenda)} bold /></td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold text-green-700">{w.deals > 0 ? w.deals : <span className="text-gray-300">—</span>}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-blue-700">{w.cashDeals > 0 ? dollar(w.cashDeals) : <span className="text-gray-300">—</span>}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-violet-600">{w.cashRecurrents > 0 ? dollar(w.cashRecurrents) : <span className="text-gray-300">—</span>}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold text-gray-900">{(w.cashDeals + w.cashRecurrents) > 0 ? dollar(w.cashDeals + w.cashRecurrents) : <span className="text-gray-300">—</span>}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-red-400">{w.noShow > 0 ? w.noShow : <span className="text-gray-300">—</span>}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-orange-400">{w.rebook > 0 ? w.rebook : <span className="text-gray-300">—</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                {(() => {
                  const totDeals = weeklyStats.reduce((s, w) => s + w.deals, 0)
                  const totCash  = weeklyStats.reduce((s, w) => s + w.cashDeals, 0)
                  const totRecur = weeklyStats.reduce((s, w) => s + w.cashRecurrents, 0)
                  const totNoSho = weeklyStats.reduce((s, w) => s + w.noShow, 0)
                  const totTent  = weeklyStats.reduce((s, w) => s + w.attempts, 0)
                  const totCont  = weeklyStats.reduce((s, w) => s + w.contacts, 0)
                  const totRdv     = weeklyStats.reduce((s, w) => s + w.rdv, 0)
                  const totRdvAg   = weeklyStats.reduce((s, w) => s + w.rdvAgenda, 0)
                  const totShow    = weeklyStats.reduce((s, w) => s + w.showed, 0)
                  return (
                    <tr className="border-t-2 border-gray-200 bg-gray-50 text-xs font-bold text-gray-700">
                      <td className="px-4 py-3 text-gray-400 uppercase tracking-wide">Total</td>
                      <td className="px-4 py-3 text-right tabular-nums">{totTent}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{totCont}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={pct(totCont, totTent)} /></td>
                      <td className="px-4 py-3 text-right tabular-nums">{totRdv}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={pct(totRdv, totCont)} /></td>
                      <td className="px-4 py-3 text-right tabular-nums">{totShow}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={pct(totShow, totRdvAg)} bold /></td>
                      <td className="px-4 py-3 text-right tabular-nums text-green-700">{totDeals}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-blue-700">{dollar(totCash)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-violet-600">{dollar(totRecur)}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold text-gray-900">{dollar(totCash + totRecur)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-red-400">{totNoSho}</td>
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
                  <th className="px-4 py-2.5 text-left">Setter</th>
                  <th className="px-4 py-2.5 text-right">Tent.</th>
                  <th className="px-4 py-2.5 text-right">Contacts</th>
                  <th className="px-4 py-2.5 text-right">Contact %</th>
                  <th className="px-4 py-2.5 text-right">RDV</th>
                  <th className="px-4 py-2.5 text-right">Agenda</th>
                  <th className="px-4 py-2.5 text-right">Book %</th>
                  <th className="px-4 py-2.5 text-right">Présentés</th>
                  <th className="px-4 py-2.5 text-right">Show %</th>
                  <th className="px-4 py-2.5 text-right">Deals</th>
                  <th className="px-4 py-2.5 text-right">No Show</th>
                  <th className="px-4 py-2.5 text-right">Rebook</th>
                  <th className="px-4 py-2.5 text-right">Annulés</th>
                  <th className="px-4 py-2.5 text-right">Disqualif.</th>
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
                    <td className="px-4 py-3 text-right tabular-nums text-gray-600">{e.attempts}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-600">{e.contacts}</td>
                    <td className="px-4 py-3 text-right"><PctBadge value={pct(e.contacts, e.attempts)} /></td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-800">{e.rdv_booked}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-blue-700">{e.rdv_agenda}</td>
                    <td className="px-4 py-3 text-right"><PctBadge value={pct(e.rdv_booked, e.contacts)} /></td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-600">{e.showed}</td>
                    <td className="px-4 py-3 text-right"><PctBadge value={pct(e.showed, e.rdv_agenda)} bold /></td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold text-green-700">{e.deals > 0 ? e.deals : <span className="text-gray-300">—</span>}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-red-400">{e.no_show}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-orange-400">{(e.rebook ?? 0) > 0 ? e.rebook : <span className="text-gray-300">—</span>}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-orange-400">{e.cancelled > 0 ? e.cancelled : <span className="text-gray-300">—</span>}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-500">{e.disqualified > 0 ? e.disqualified : <span className="text-gray-300">—</span>}</td>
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
        <ModalAjout setters={setters} onClose={() => setModalOuverte(false)} />
      )}
      {entreeEnEdit && (
        <ModalModifier
          entry={entreeEnEdit}
          setterName={profileMap.get(entreeEnEdit.user_id) ?? 'Inconnu'}
          onClose={() => setEntreeEnEdit(null)}
        />
      )}
    </div>
  )
}
