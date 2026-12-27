'use client'

import { useMemo } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import {
  Zap, Wallet, DollarSign, Target, ArrowUp, ArrowDown, Minus, RotateCcw, Users, CreditCard,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import PeriodFilter, { usePeriodFilter, computePrevRange } from '@/components/ui/PeriodFilter'
import type { BackendSale, Person } from './BackendSalesTab'
import type { BackendEntry } from './BackendSuccessionTab'

// ── Helpers ───────────────────────────────────────────────────────────

const MOIS_COURT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

function dollar(n: number) {
  return `${new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 0 }).format(Math.round(n))} $`
}

function toISO(d: Date) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function mondayOf(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00')
  const day = d.getDay()
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day))
  return toISO(d)
}

function addDays(dateStr: string, n: number) {
  const d = new Date(dateStr + 'T00:00')
  d.setDate(d.getDate() + n)
  return toISO(d)
}

function isoWeek(dateStr: string): number {
  const d = new Date(dateStr + 'T00:00')
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const dayNum = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1))
  return Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
}

function fmtWeek(start: string) {
  const s = new Date(start + 'T00:00')
  const e = new Date(addDays(start, 6) + 'T00:00')
  return `${s.getDate()} ${MOIS_COURT[s.getMonth()]} – ${e.getDate()} ${MOIS_COURT[e.getMonth()]}`
}

function pct(a: number, b: number): number | null {
  return b > 0 ? (a / b) * 100 : null
}

function methodeLabel(m: string | null) {
  if (!m) return 'Non précisée'
  const ml = m.toLowerCase()
  if (ml === 'carte') return 'Carte'
  if (ml === 'virement') return 'Virement'
  if (ml === 'interac') return 'Interac'
  if (ml === 'alveo') return 'Alveo'
  return m
}

// ── Flattened events ──────────────────────────────────────────────────

type CashEvent = { date: string; amount: number; kind: 'nouvelle' | 'versement'; dealId: string }
type SaleEvent = { date: string; revenue: number; dealId: string; closerId: string | null; methode: string | null }
type RefundEvent = { date: string; amount: number; dealId: string }

function flatten(sales: BackendSale[]) {
  const cash: CashEvent[] = []
  const ventes: SaleEvent[] = []
  const refunds: RefundEvent[] = []
  for (const s of sales) {
    const occs = [...s.recurring_occurrences].sort((a, b) => a.date_attendue.localeCompare(b.date_attendue))
    ventes.push({
      date: s.date_debut,
      revenue: occs.reduce((t, o) => t + Number(o.montant_attendu ?? 0), 0),
      dealId: s.id,
      closerId: s.closer_id,
      methode: s.methode_paiement,
    })
    occs.forEach((o, i) => {
      if (!o.recu) return
      cash.push({
        date: o.date_recue ?? o.date_attendue,
        amount: Number(o.montant_recu ?? o.montant_attendu ?? 0),
        kind: i === 0 ? 'nouvelle' : 'versement',
        dealId: s.id,
      })
    })
    if (s.rembourse_le) {
      refunds.push({ date: s.rembourse_le.slice(0, 10), amount: Number(s.montant_rembourse ?? 0), dealId: s.id })
    }
  }
  return { cash, ventes, refunds }
}

type Kpis = {
  ventes: number
  revenue: number
  cashNouvelles: number
  cashVersements: number
  rembourse: number
  nbRembourse: number
  cashNet: number
  scheduled: number
  shows: number
  pitches: number
  closes: number
}

function computeKpis(
  data: ReturnType<typeof flatten>,
  entries: BackendEntry[],
  start: string,
  end: string,
): Kpis {
  const inR = (d: string) => d >= start && d <= end
  const v = data.ventes.filter(x => inR(x.date))
  const c = data.cash.filter(x => inR(x.date))
  const r = data.refunds.filter(x => inR(x.date))
  const e = entries.filter(x => inR(x.entry_date))
  const cashNouvelles = c.filter(x => x.kind === 'nouvelle').reduce((t, x) => t + x.amount, 0)
  const cashVersements = c.filter(x => x.kind === 'versement').reduce((t, x) => t + x.amount, 0)
  const rembourse = r.reduce((t, x) => t + x.amount, 0)
  return {
    ventes: v.length,
    revenue: v.reduce((t, x) => t + x.revenue, 0),
    cashNouvelles,
    cashVersements,
    rembourse,
    nbRembourse: r.length,
    cashNet: cashNouvelles + cashVersements - rembourse,
    scheduled: e.reduce((t, x) => t + x.scheduled_calls, 0),
    shows: e.reduce((t, x) => t + x.show_calls, 0),
    pitches: e.reduce((t, x) => t + x.pitch_calls, 0),
    closes: e.reduce((t, x) => t + x.closes, 0),
  }
}

// ── Small UI pieces ───────────────────────────────────────────────────

function Delta({ cur, prev }: { cur: number; prev: number }) {
  if (prev === 0 && cur === 0) return <span className="text-xs text-gray-300">—</span>
  if (prev === 0) return <span className="text-xs text-green-600 font-medium inline-flex items-center gap-0.5"><ArrowUp size={10} />Nouveau</span>
  const d = Math.round(((cur - prev) / Math.abs(prev)) * 100)
  if (Math.abs(d) < 1) return <span className="text-xs text-gray-400 inline-flex items-center gap-0.5"><Minus size={10} />Stable</span>
  return (
    <span className={cn('text-xs font-medium inline-flex items-center gap-0.5', d > 0 ? 'text-green-600' : 'text-red-500')}>
      {d > 0 ? <ArrowUp size={10} /> : <ArrowDown size={10} />}{Math.abs(d)} %
    </span>
  )
}

function Kpi({
  label, value, sub, icon: Icon, tone, cur, prev,
}: {
  label: string; value: string; sub?: string
  icon: React.ComponentType<{ size?: number; className?: string }>
  tone: 'violet' | 'blue' | 'green' | 'amber'
  cur?: number; prev?: number
}) {
  const tones = {
    violet: 'bg-violet-100 text-violet-600',
    blue:   'bg-blue-100 text-blue-600',
    green:  'bg-green-100 text-green-600',
    amber:  'bg-amber-100 text-amber-600',
  }
  return (
    <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-5">
      <div className="flex items-start justify-between">
        <div className={cn('inline-flex rounded-lg p-2.5', tones[tone])}><Icon size={18} /></div>
        {cur !== undefined && prev !== undefined && <Delta cur={cur} prev={prev} />}
      </div>
      <p className="text-[26px] font-semibold tabular-nums text-gray-900 mt-3 tracking-tight">{value}</p>
      <p className="text-xs font-medium text-gray-500 mt-0.5">{label}</p>
      {sub && <p className="text-xs text-gray-400 border-t border-gray-100 pt-2.5 mt-3 truncate">{sub}</p>}
    </div>
  )
}

function Rate({ value, good = 40, ok = 20 }: { value: number | null; good?: number; ok?: number }) {
  if (value === null) return <span className="text-gray-200">—</span>
  const cls = value >= good ? 'text-green-600' : value >= ok ? 'text-amber-600' : 'text-red-500'
  return <span className={cn('font-semibold', cls)}>{value.toFixed(0)} %</span>
}

const Dash = () => <span className="text-gray-200">—</span>

// ── Main ──────────────────────────────────────────────────────────────

export default function BackendStatsTab({
  sales, entries, people,
}: {
  sales: BackendSale[]
  entries: BackendEntry[]
  people: Person[]
}) {
  const { periode, offset, range, onChange, onCustomRange, customStart, customEnd } = usePeriodFilter('trimestre')
  const prevRange = useMemo(() => computePrevRange(periode, offset, range), [periode, offset, range])

  const data = useMemo(() => flatten(sales), [sales])

  const kpis = useMemo(
    () => range.start ? computeKpis(data, entries, range.start, range.end) : null,
    [data, entries, range],
  )
  const kpisPrev = useMemo(
    () => computeKpis(data, entries, prevRange.start, prevRange.end),
    [data, entries, prevRange],
  )

  // Weeks (Monday → Sunday) covering the period, newest first
  const weeks = useMemo(() => {
    if (!range.start) return []
    const today = toISO(new Date())
    const lastDay = range.end < today ? range.end : today
    const out: { start: string; end: string; week: number; k: Kpis }[] = []
    for (let w = mondayOf(range.start); w <= lastDay; w = addDays(w, 7)) {
      const wEnd = addDays(w, 6)
      out.push({ start: w, end: wEnd, week: isoWeek(w), k: computeKpis(data, entries, w, wEnd) })
    }
    return out.reverse()
  }, [data, entries, range])

  const chartData = useMemo(() => [...weeks].reverse().map(w => ({
    label: `S${w.week}`,
    'Nouvelles ventes': Math.round(w.k.cashNouvelles),
    'Versements': Math.round(w.k.cashVersements),
    ventes: w.k.ventes,
  })), [weeks])

  // Par closer
  const byCloser = useMemo(() => {
    if (!range.start) return []
    const name = (id: string | null) => people.find(p => p.id === id)?.full_name ?? 'Non assigné'
    const dealCloser = new Map(data.ventes.map(v => [v.dealId, v.closerId]))
    const map = new Map<string, { nom: string; ventes: number; revenue: number; cash: number }>()
    const get = (id: string | null) => {
      const k = id ?? '—'
      if (!map.has(k)) map.set(k, { nom: name(id), ventes: 0, revenue: 0, cash: 0 })
      return map.get(k)!
    }
    for (const v of data.ventes) {
      if (v.date < range.start || v.date > range.end) continue
      const row = get(v.closerId); row.ventes++; row.revenue += v.revenue
    }
    for (const c of data.cash) {
      if (c.date < range.start || c.date > range.end) continue
      get(dealCloser.get(c.dealId) ?? null).cash += c.amount
    }
    for (const r of data.refunds) {
      if (r.date < range.start || r.date > range.end) continue
      get(dealCloser.get(r.dealId) ?? null).cash -= r.amount
    }
    return [...map.values()].sort((a, b) => b.cash - a.cash)
  }, [data, people, range])

  // Par méthode de paiement (ventes de la période)
  const byMethode = useMemo(() => {
    if (!range.start) return []
    const map = new Map<string, { label: string; ventes: number; revenue: number }>()
    for (const v of data.ventes) {
      if (v.date < range.start || v.date > range.end) continue
      const label = methodeLabel(v.methode)
      if (!map.has(label)) map.set(label, { label, ventes: 0, revenue: 0 })
      const row = map.get(label)!; row.ventes++; row.revenue += v.revenue
    }
    return [...map.values()].sort((a, b) => b.revenue - a.revenue)
  }, [data, range])

  const tot = weeks.reduce((s, w) => ({
    ventes: s.ventes + w.k.ventes,
    revenue: s.revenue + w.k.revenue,
    cashNouvelles: s.cashNouvelles + w.k.cashNouvelles,
    cashVersements: s.cashVersements + w.k.cashVersements,
    rembourse: s.rembourse + w.k.rembourse,
    cashNet: s.cashNet + w.k.cashNet,
    shows: s.shows + w.k.shows,
    scheduled: s.scheduled + w.k.scheduled,
    pitches: s.pitches + w.k.pitches,
    closes: s.closes + w.k.closes,
  }), { ventes: 0, revenue: 0, cashNouvelles: 0, cashVersements: 0, rembourse: 0, cashNet: 0, shows: 0, scheduled: 0, pitches: 0, closes: 0 })

  return (
    <div className="space-y-5">
      <PeriodFilter
        periode={periode}
        offset={offset}
        onChange={onChange}
        customStart={customStart}
        customEnd={customEnd}
        onCustomRange={onCustomRange}
      />

      {kpis && (
        <>
          {/* KPIs — compared with previous period */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Kpi
              label="Ventes" value={String(kpis.ventes)} icon={Zap} tone="violet"
              cur={kpis.ventes} prev={kpisPrev.ventes}
              sub={`Revenue ${dollar(kpis.revenue)}`}
            />
            <Kpi
              label="Cash collecté (net)" value={dollar(kpis.cashNet)} icon={Wallet} tone="blue"
              cur={kpis.cashNet} prev={kpisPrev.cashNet}
              sub={`${dollar(kpis.cashNouvelles)} ventes · ${dollar(kpis.cashVersements)} versements`}
            />
            <Kpi
              label="Cash moyen / vente" value={kpis.ventes > 0 ? dollar(kpis.cashNouvelles / kpis.ventes) : '—'} icon={DollarSign} tone="green"
              cur={kpis.ventes > 0 ? kpis.cashNouvelles / kpis.ventes : 0}
              prev={kpisPrev.ventes > 0 ? kpisPrev.cashNouvelles / kpisPrev.ventes : 0}
              sub={kpis.nbRembourse > 0 ? `${kpis.nbRembourse} remboursement(s) · −${dollar(kpis.rembourse)}` : 'Aucun remboursement'}
            />
            <Kpi
              label="% closing" value={kpis.pitches > 0 ? `${((kpis.closes / kpis.pitches) * 100).toFixed(0)} %` : '—'} icon={Target} tone="amber"
              cur={kpis.pitches > 0 ? kpis.closes / kpis.pitches : 0}
              prev={kpisPrev.pitches > 0 ? kpisPrev.closes / kpisPrev.pitches : 0}
              sub={`${kpis.closes} closes / ${kpis.pitches} pitches · ${kpis.shows} shows`}
            />
          </div>
          <p className="text-[11px] text-gray-400 -mt-2">
            Flèches : comparaison avec la période précédente ({prevRange.label}). Les appels viennent des entrées de l’onglet Succession.
          </p>

          {/* Weekly chart */}
          {chartData.length > 1 && (
            <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-5">
              <h3 className="text-sm font-semibold text-gray-900 mb-4">Cash collecté — semaine par semaine</h3>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={chartData} barCategoryGap="30%">
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={v => v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)} tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(v) => typeof v === 'number' ? dollar(v) : String(v ?? '')}
                    contentStyle={{ borderRadius: 8, border: '1px solid #f3f4f6', fontSize: 12 }}
                    cursor={{ fill: '#f9fafb' }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} formatter={v => <span className="text-gray-500">{v}</span>} />
                  <Bar dataKey="Nouvelles ventes" stackId="a" fill="#7c3aed" maxBarSize={48} />
                  <Bar dataKey="Versements" stackId="a" fill="#a78bfa" radius={[4, 4, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Weekly table */}
          <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100">
              <h3 className="text-sm font-semibold text-gray-900">Semaine par semaine</h3>
            </div>
            {weeks.length === 0 ? (
              <p className="text-center py-12 text-sm text-gray-400">Aucune donnée sur cette période</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide border-b border-gray-100 bg-gray-50">
                      <th className="px-4 py-3 text-left">Semaine</th>
                      <th className="px-4 py-3 text-right">Ventes</th>
                      <th className="px-4 py-3 text-right">Valeur</th>
                      <th className="px-4 py-3 text-right text-violet-500">Cash ventes</th>
                      <th className="px-4 py-3 text-right text-violet-400">Cash versements</th>
                      <th className="px-4 py-3 text-right text-red-400">Rembours.</th>
                      <th className="px-4 py-3 text-right font-bold text-gray-500">Cash net</th>
                      <th className="px-4 py-3 text-right">Cash moy./vente</th>
                      <th className="px-4 py-3 text-right">Présents</th>
                      <th className="px-4 py-3 text-right">Pitchés</th>
                      <th className="px-4 py-3 text-right text-emerald-500">% closing</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {weeks.map((w, i) => {
                      const prev = weeks[i + 1]
                      return (
                        <tr key={w.start} className="hover:bg-violet-50/20 transition-colors">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="font-semibold text-gray-800">Sem. {w.week}</span>
                            <span className="ml-2 text-xs text-gray-400">{fmtWeek(w.start)}</span>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-medium text-gray-700">
                            {w.k.ventes || <Dash />}
                            {prev && (w.k.ventes > 0 || prev.k.ventes > 0) && <span className="ml-1.5"><Delta cur={w.k.ventes} prev={prev.k.ventes} /></span>}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-gray-600">{w.k.revenue > 0 ? dollar(w.k.revenue) : <Dash />}</td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold text-violet-700">{w.k.cashNouvelles > 0 ? dollar(w.k.cashNouvelles) : <Dash />}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-violet-500">{w.k.cashVersements > 0 ? dollar(w.k.cashVersements) : <Dash />}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-red-500">{w.k.rembourse > 0 ? `−${dollar(w.k.rembourse)}` : <Dash />}</td>
                          <td className="px-4 py-3 text-right tabular-nums font-bold text-gray-900">{dollar(w.k.cashNet)}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-gray-500">{w.k.ventes > 0 ? dollar(w.k.cashNouvelles / w.k.ventes) : <Dash />}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-gray-600">{w.k.shows || <Dash />}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-gray-600">{w.k.pitches || <Dash />}</td>
                          <td className="px-4 py-3 text-right tabular-nums" title={`${w.k.closes} closes / ${w.k.pitches} pitches`}>
                            <Rate value={pct(w.k.closes, w.k.pitches)} />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-gray-200 bg-gray-50 text-sm font-bold text-gray-700">
                      <td className="px-4 py-3 text-gray-400 uppercase tracking-wide text-xs">Total</td>
                      <td className="px-4 py-3 text-right tabular-nums">{tot.ventes}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-600">{dollar(tot.revenue)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-violet-700">{dollar(tot.cashNouvelles)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-violet-500">{dollar(tot.cashVersements)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-red-500">{tot.rembourse > 0 ? `−${dollar(tot.rembourse)}` : '—'}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-900">{dollar(tot.cashNet)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-600">{tot.ventes > 0 ? dollar(tot.cashNouvelles / tot.ventes) : '—'}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{tot.shows}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{tot.pitches}</td>
                      <td className="px-4 py-3 text-right tabular-nums"><Rate value={pct(tot.closes, tot.pitches)} /></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>

          {/* Breakdown by closer and by payment method */}
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-2">
                <Users size={15} className="text-violet-500" />
                <h3 className="text-sm font-semibold text-gray-900">Par closer</h3>
              </div>
              {byCloser.length === 0 ? (
                <p className="text-center py-8 text-sm text-gray-400">Aucune vente sur cette période</p>
              ) : (
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide border-b border-gray-100 bg-gray-50">
                      <th className="px-5 py-2.5 text-left">Closer</th>
                      <th className="px-5 py-2.5 text-right">Ventes</th>
                      <th className="px-5 py-2.5 text-right">Valeur</th>
                      <th className="px-5 py-2.5 text-right">Cash net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {byCloser.map(r => (
                      <tr key={r.nom}>
                        <td className="px-5 py-2.5 font-medium text-gray-800">{r.nom}</td>
                        <td className="px-5 py-2.5 text-right tabular-nums">{r.ventes}</td>
                        <td className="px-5 py-2.5 text-right tabular-nums text-gray-600">{dollar(r.revenue)}</td>
                        <td className="px-5 py-2.5 text-right tabular-nums font-semibold text-blue-700">{dollar(r.cash)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-2">
                <CreditCard size={15} className="text-violet-500" />
                <h3 className="text-sm font-semibold text-gray-900">Par méthode de paiement</h3>
              </div>
              {byMethode.length === 0 ? (
                <p className="text-center py-8 text-sm text-gray-400">Aucune vente sur cette période</p>
              ) : (
                <div className="p-5 space-y-3">
                  {byMethode.map(m => {
                    const share = kpis.ventes > 0 ? (m.ventes / kpis.ventes) * 100 : 0
                    return (
                      <div key={m.label}>
                        <div className="flex items-center justify-between text-sm mb-1">
                          <span className="font-medium text-gray-700">{m.label}</span>
                          <span className="tabular-nums text-gray-500">{m.ventes} vente{m.ventes > 1 ? 's' : ''} · {dollar(m.revenue)} · {share.toFixed(0)} %</span>
                        </div>
                        <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                          <div className="h-full rounded-full bg-violet-500" style={{ width: `${share}%` }} />
                        </div>
                      </div>
                    )
                  })}
                  {kpis.nbRembourse > 0 && (
                    <p className="flex items-center gap-1.5 text-xs text-red-500 pt-2 border-t border-gray-100">
                      <RotateCcw size={12} /> {kpis.nbRembourse} remboursement(s) sur la période : −{dollar(kpis.rembourse)}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
