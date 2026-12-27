'use client'

import { useState, useTransition, useMemo } from 'react'
import { Plus, Pencil, Trash2, Phone, TrendingUp, Target, CheckCircle2, ArrowUp, ArrowDown, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'
import MetricCard from '@/components/ui/MetricCard'
import PeriodFilter, { usePeriodFilter, computePrevRange } from '@/components/ui/PeriodFilter'
import Modal from '@/components/ui/Modal'
import { ajouterEntreeBackend, modifierEntreeBackend, supprimerEntreeBackend } from '@/app/(portal)/backend/actions'
import { dollar, MOIS_COURT } from '@/lib/constants'

// ── Types ─────────────────────────────────────────────────────────────

export interface BackendEntry {
  id:              string
  entry_date:      string
  scheduled_calls: number
  show_calls:      number
  pitch_calls:     number
  closes:          number
  cash_collected:  number
  revenue:         number
  notes:           string | null
}

// ── Helpers ───────────────────────────────────────────────────────────

const INPUT_CLS = 'w-full px-3 py-2.5 rounded-[12px] border border-black/[0.1] bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-violet-500'

function pct(a: number, b: number) {
  return b > 0 ? Math.round((a / b) * 100) : 0
}

function computeKpis(rows: BackendEntry[]) {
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

function PctBadge({ value }: { value: number }) {
  const cls = value >= 40 ? 'bg-green-50 text-green-700 ring-1 ring-green-200'
    : value >= 20 ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
    : 'bg-red-50 text-red-600 ring-1 ring-red-200'
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums', cls)}>
      {value} %
    </span>
  )
}

function DeltaBadge({ current, prev }: { current: number; prev: number }) {
  if (prev === 0 && current === 0) return <span className="text-xs text-gray-300">—</span>
  if (prev === 0) return <span className="text-xs text-green-600 font-medium flex items-center gap-0.5"><ArrowUp size={10} />Nouveau</span>
  const delta = Math.round(((current - prev) / prev) * 100)
  if (Math.abs(delta) < 1) return <span className="text-xs text-gray-400 flex items-center gap-0.5"><Minus size={10} />Stable</span>
  const up = delta > 0
  return (
    <span className={cn('text-xs font-medium flex items-center gap-0.5', up ? 'text-green-600' : 'text-red-500')}>
      {up ? <ArrowUp size={10} /> : <ArrowDown size={10} />}
      {Math.abs(delta)} %
    </span>
  )
}

function formatDate(d: string) {
  const dt = new Date(d + 'T00:00')
  return dt.toLocaleDateString('fr-CA', { weekday: 'short', day: 'numeric', month: 'short' })
}

function getMonday(d: Date) {
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  const m = new Date(d); m.setDate(d.getDate() + diff); return m
}

function isoDate(d: Date) { return d.toISOString().split('T')[0] }

// ── Modal ajout ───────────────────────────────────────────────────────

function ModalAjout({ onClose }: { onClose: () => void }) {
  const [pending, startTransition] = useTransition()
  const today = new Date().toISOString().slice(0, 10)

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await ajouterEntreeBackend(fd)
      onClose()
    })
  }

  return (
    <Modal titre="Nouvelle entrée backend" onClose={onClose} maxWidth="max-w-lg" scrollable>
      <form onSubmit={handleSubmit} className="p-6 space-y-5">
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
              <label className="text-sm font-medium text-gray-700">Valeur ($)</label>
              <input name="revenue" type="number" min="0" step="0.01" defaultValue="0" className={INPUT_CLS} />
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Notes (optionnel)</label>
          <textarea name="notes" rows={2} placeholder="Remarques..." className={`${INPUT_CLS} resize-none`} />
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors">Annuler</button>
          <button type="submit" disabled={pending} className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-full transition-colors disabled:opacity-60">
            {pending ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ── Modal modifier ───────────────────────────────────────────────────

function ModalModifier({ entry, onClose }: { entry: BackendEntry; onClose: () => void }) {
  const [pending, startTransition] = useTransition()

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await modifierEntreeBackend(entry.id, fd)
      onClose()
    })
  }

  return (
    <Modal titre="Modifier l'entrée" onClose={onClose} maxWidth="max-w-lg" scrollable>
      <form onSubmit={handleSubmit} className="p-6 space-y-5">
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Date</label>
          <input name="entry_date" type="date" required defaultValue={entry.entry_date} className={INPUT_CLS} />
        </div>
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Appels</p>
          <div className="grid grid-cols-2 gap-3">
            {([
              { name: 'scheduled_calls', label: 'Schedulés', value: entry.scheduled_calls },
              { name: 'show_calls',      label: 'Shows',     value: entry.show_calls      },
              { name: 'pitch_calls',     label: 'Pitches',   value: entry.pitch_calls     },
              { name: 'closes',          label: 'Closes',    value: entry.closes          },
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
              <label className="text-sm font-medium text-gray-700">Valeur ($)</label>
              <input name="revenue" type="number" min="0" step="0.01" defaultValue={entry.revenue} className={INPUT_CLS} />
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Notes (optionnel)</label>
          <textarea name="notes" rows={2} defaultValue={entry.notes ?? ''} placeholder="Remarques..." className={`${INPUT_CLS} resize-none`} />
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors">Annuler</button>
          <button type="submit" disabled={pending} className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-full transition-colors disabled:opacity-60">
            {pending ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ── GoalProgressCard ──────────────────────────────────────────────────

function GoalProgressCard({ cashCollected, prevCash, closes }: { cashCollected: number; prevCash: number; closes: number }) {
  const pctGoal = 0 // No goal configured yet — can add later

  const barColor = pctGoal >= 100 ? 'bg-green-500'
    : pctGoal >= 75 ? 'bg-violet-600'
    : pctGoal >= 50 ? 'bg-amber-500'
    : 'bg-red-500'

  return (
    <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-5">
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Cash collecté équipe</p>
          <div className="flex items-baseline gap-2">
            <span className="text-[26px] font-semibold text-gray-900 tabular-nums tracking-tight">{dollar(cashCollected)}</span>
            <DeltaBadge current={cashCollected} prev={prevCash} />
          </div>
        </div>
      </div>
      <div className="mt-3 pt-3 border-t border-gray-100 flex items-center text-xs text-gray-500">
        <span><span className="font-semibold text-gray-700">{closes}</span> close{closes !== 1 ? 's' : ''}</span>
      </div>
    </div>
  )
}

// ── Main component ───────────────────────────────────────────────────

export default function BackendSuccessionTab({
  entries,
  isAdmin,
}: {
  entries:  BackendEntry[]
  isAdmin:  boolean
}) {
  const { periode, offset, range, onChange: onPeriodChange, onCustomRange, customStart, customEnd } = usePeriodFilter()
  const [contentTab,   setContentTab]   = useState<'activite' | 'semaine'>('activite')
  const [modalOuverte, setModalOuverte] = useState(false)
  const [entreeEdit,   setEntreeEdit]   = useState<BackendEntry | null>(null)
  const [pending,      startTransition] = useTransition()

  const prevRange = useMemo(() => computePrevRange(periode, offset, range), [periode, offset, range])

  const filtrees = useMemo(
    () => !range.start ? [] : entries.filter(e => e.entry_date >= range.start && e.entry_date <= range.end),
    [entries, range],
  )
  const filtreesPrev = useMemo(
    () => entries.filter(e => e.entry_date >= prevRange.start && e.entry_date <= prevRange.end),
    [entries, prevRange],
  )

  const kpis     = useMemo(() => computeKpis(filtrees),     [filtrees])
  const kpisPrev = useMemo(() => computeKpis(filtreesPrev), [filtreesPrev])

  // Weekly aggregation
  const semaines = useMemo(() => {
    const map = new Map<string, { label: string; rows: BackendEntry[] }>()
    for (const e of filtrees) {
      const d = new Date(e.entry_date + 'T00:00')
      const mon = getMonday(d)
      const sun = new Date(mon); sun.setDate(mon.getDate() + 6)
      const key = isoDate(mon)
      if (!map.has(key)) {
        const label = `${mon.getDate()} ${MOIS_COURT[mon.getMonth()]} – ${sun.getDate()} ${MOIS_COURT[sun.getMonth()]}`
        map.set(key, { label, rows: [] })
      }
      map.get(key)!.rows.push(e)
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([, v]) => ({ ...v, kpis: computeKpis(v.rows) }))
  }, [filtrees])

  function handleDelete(id: string) {
    if (!confirm('Supprimer cette entrée ?')) return
    startTransition(async () => { await supprimerEntreeBackend(id) })
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex gap-1 p-1 rounded-full bg-black/[0.05] border border-gray-200">
          {(['activite', 'semaine'] as const).map(t => (
            <button
              key={t}
              onClick={() => setContentTab(t)}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${contentTab === t ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
            >
              {t === 'activite' ? 'Activité' : 'Par semaine'}
            </button>
          ))}
        </div>
        {isAdmin && (
          <button
            onClick={() => setModalOuverte(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-violet-600 text-white text-sm font-medium hover:bg-violet-700 transition-colors shadow-sm"
          >
            <Plus size={14} />Ajouter
          </button>
        )}
      </div>

      {/* Period filter */}
      <PeriodFilter
        periode={periode}
        offset={offset}
        onChange={onPeriodChange}
        customStart={customStart}
        customEnd={customEnd}
        onCustomRange={onCustomRange}
      />

      {/* KPI cards */}
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Activité</p>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <MetricCard
          label="Schedulés"
          value={kpis.scheduled}
          sub={`${kpis.shows} shows réalisés`}
          color="blue"
          icon={Phone}
        />
        <MetricCard
          label="Show rate"
          value={`${kpis.showRate} %`}
          sub={`${kpis.shows} / ${kpis.scheduled}`}
          color="violet"
          icon={TrendingUp}
        />
        <MetricCard
          label="Pitch rate"
          value={`${kpis.pitchRate} %`}
          sub={`${kpis.pitches} / ${kpis.shows}`}
          color="amber"
          icon={Target}
        />
        <MetricCard
          label="Close rate"
          value={`${kpis.closeRate} %`}
          sub={`${kpis.closes} / ${kpis.pitches} pitches`}
          color="green"
          icon={CheckCircle2}
        />
      </div>

      {/* Financial */}
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Financier</p>
      <GoalProgressCard cashCollected={kpis.cash_collected} prevCash={kpisPrev.cash_collected} closes={kpis.closes} />

      {/* Comparatif période précédente */}
      <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <p className="text-sm font-semibold text-gray-800">Comparatif période précédente</p>
            <p className="text-xs text-gray-400 mt-0.5">{range.label} vs {prevRange.label}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          {[
            { label: 'Schedulés',  cur: kpis.scheduled,    prev: kpisPrev.scheduled    },
            { label: 'Shows',      cur: kpis.shows,         prev: kpisPrev.shows         },
            { label: 'Pitches',    cur: kpis.pitches,       prev: kpisPrev.pitches       },
            { label: 'Closes',     cur: kpis.closes,        prev: kpisPrev.closes        },
          ].map(({ label, cur, prev }) => (
            <div key={label} className="space-y-1">
              <p className="text-xs text-gray-400">{label}</p>
              <p className="font-bold text-gray-900 tabular-nums">{cur}</p>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400">{prev}</span>
                <DeltaBadge current={cur} prev={prev} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Content tab: Activité or Par semaine */}
      {contentTab === 'activite' && (
        <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                <th className="text-left px-4 py-3 text-xs text-gray-500 font-semibold">Date</th>
                <th className="text-right px-3 py-3 text-xs text-gray-500 font-semibold">Sch.</th>
                <th className="text-right px-3 py-3 text-xs text-gray-500 font-semibold">Présents</th>
                <th className="text-right px-3 py-3 text-xs text-gray-500 font-semibold">Pitch</th>
                <th className="text-right px-3 py-3 text-xs text-gray-500 font-semibold">Close</th>
                <th className="text-right px-3 py-3 text-xs text-gray-500 font-semibold hidden md:table-cell">Show %</th>
                <th className="text-right px-3 py-3 text-xs text-gray-500 font-semibold hidden md:table-cell">Close %</th>
                <th className="text-right px-4 py-3 text-xs text-gray-500 font-semibold">Cash</th>
                {isAdmin && <th className="w-16" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filtrees.length === 0 && (
                <tr>
                  <td colSpan={9} className="text-center py-10 text-gray-400">Aucune entrée pour cette période</td>
                </tr>
              )}
              {filtrees
                .slice()
                .sort((a, b) => b.entry_date.localeCompare(a.entry_date))
                .map(e => (
                  <tr key={e.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 text-gray-700 font-medium text-xs">{formatDate(e.entry_date)}</td>
                    <td className="px-3 py-3 text-right text-gray-900 tabular-nums">{e.scheduled_calls}</td>
                    <td className="px-3 py-3 text-right text-gray-900 tabular-nums">{e.show_calls}</td>
                    <td className="px-3 py-3 text-right text-gray-900 tabular-nums">{e.pitch_calls}</td>
                    <td className="px-3 py-3 text-right font-semibold text-gray-900 tabular-nums">{e.closes}</td>
                    <td className="px-3 py-3 text-right hidden md:table-cell">
                      <PctBadge value={pct(e.show_calls, e.scheduled_calls)} />
                    </td>
                    <td className="px-3 py-3 text-right hidden md:table-cell">
                      <PctBadge value={pct(e.closes, e.pitch_calls)} />
                    </td>
                    <td className="px-4 py-3 text-right text-gray-900 tabular-nums font-medium">{dollar(e.cash_collected)}</td>
                    {isAdmin && (
                      <td className="px-3 py-3">
                        <div className="flex gap-1 justify-end">
                          <button onClick={() => setEntreeEdit(e)} className="p-1.5 rounded text-gray-400 hover:text-violet-600 hover:bg-violet-50 transition-colors">
                            <Pencil size={13} />
                          </button>
                          <button onClick={() => handleDelete(e.id)} disabled={pending} className="p-1.5 rounded text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors">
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

      {contentTab === 'semaine' && (
        <div className="space-y-3">
          {semaines.length === 0 && (
            <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] py-10 text-center text-gray-400">
              Aucune donnée pour cette période
            </div>
          )}
          {semaines.map((s, i) => (
            <div key={i} className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-4">
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-semibold text-gray-800">{s.label}</p>
                <span className="text-xs text-gray-400">{s.rows.length} jour{s.rows.length !== 1 ? 's' : ''}</span>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                {[
                  { label: 'Schedulés',  value: s.kpis.scheduled,                       sub: `${s.kpis.showRate}% show rate`  },
                  { label: 'Shows',      value: s.kpis.shows,                            sub: `${s.kpis.pitchRate}% pitch rate` },
                  { label: 'Closes',     value: s.kpis.closes,                           sub: `${s.kpis.closeRate}% close rate` },
                  { label: 'Cash',       value: dollar(s.kpis.cash_collected),            sub: `${s.kpis.revenue ? dollar(s.kpis.revenue) + ' revenue' : '—'}`  },
                ].map(({ label, value, sub }) => (
                  <div key={label} className="bg-gray-50 rounded-lg p-3">
                    <p className="text-xs text-gray-500">{label}</p>
                    <p className="text-lg font-bold text-gray-900 tabular-nums mt-0.5">{value}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{sub}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOuverte  && <ModalAjout onClose={() => setModalOuverte(false)} />}
      {entreeEdit    && <ModalModifier entry={entreeEdit} onClose={() => setEntreeEdit(null)} />}
    </div>
  )
}
