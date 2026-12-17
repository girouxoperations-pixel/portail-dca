'use client'

import { useMemo, useState } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import { Wallet, DollarSign, TrendingDown, Layers } from 'lucide-react'
import { cn } from '@/lib/utils'

// ── Types ─────────────────────────────────────────────────────────────

export type FrontEntryLite = {
  id: string
  entry_date: string
  montant_courant: number | null
  collected: number | null
  a_collecter: number | null
  is_refunded: boolean | null
}

export type BackendDealLite = {
  id: string
  date_debut: string
  rembourse_le: string | null
  montant_rembourse: number | null
  recurring_occurrences: {
    date_attendue: string
    montant_attendu: number | null
    montant_recu: number | null
    recu: boolean
    date_recue: string | null
  }[]
}

// ── Helpers ───────────────────────────────────────────────────────────

const MOIS = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.']

function dollar(n: number) {
  return `${new Intl.NumberFormat('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} $`
}

function pctStr(part: number, total: number) {
  if (total === 0) return '—'
  return `${((part / total) * 100).toFixed(1).replace('.', ',')} %`
}

function toISO(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Monday of the week (weeks run Monday → Sunday, like Cash / Par semaine) */
function mondayOf(dateStr: string) {
  const d = new Date(dateStr.slice(0, 10) + 'T00:00')
  const day = d.getDay()
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day))
  return toISO(d)
}

function addDays(dateStr: string, n: number) {
  const d = new Date(dateStr + 'T00:00')
  d.setDate(d.getDate() + n)
  return toISO(d)
}

function isoWeek(dateStr: string) {
  const d = new Date(dateStr + 'T00:00')
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const n = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - n)
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1))
  return Math.ceil(((t.getTime() - y0.getTime()) / 86400000 + 1) / 7)
}

function weekLabel(monday: string) {
  const s = new Date(monday + 'T00:00')
  const e = new Date(addDays(monday, 6) + 'T00:00')
  return `${s.getDate()} ${MOIS[s.getMonth()].toLowerCase()} – ${e.getDate()} ${MOIS[e.getMonth()].toLowerCase()}`
}

type WeekRow = {
  start: string
  frontVentes: number; frontRevenue: number; frontCash: number
  backVentes: number;  backRevenue: number;  backCash: number
}

function monthLabel(key: string) {
  const [y, m] = key.split('-').map(Number)
  return `${MOIS[m - 1]} ${y}`
}

type Agg = { revenue: number; cash: number; aCollecter: number; ventes: number }
const empty = (): Agg => ({ revenue: 0, cash: 0, aCollecter: 0, ventes: 0 })

// ── Component ─────────────────────────────────────────────────────────

export default function TotalSection({
  front, backend, start, end, frontDealCount, frontDealIds,
}: {
  front: FrontEntryLite[]
  backend: BackendDealLite[]
  start: string
  end: string
  /** Number of new front-end deals in the period (recurring payments excluded) */
  frontDealCount: number
  /** ids of front entries that are new deals (not recurring payments) */
  frontDealIds: Set<string>
}) {
  const [vue, setVue] = useState<'semaine' | 'mois'>('semaine')
  const inR = (d: string | null) => !!d && d >= start && d <= end

  const { f, b, months } = useMemo(() => {
    const f = empty()
    const b = empty()
    const months = new Map<string, { front: number; backend: number }>()
    const addMonth = (date: string, key: 'front' | 'backend', amount: number) => {
      const k = date.slice(0, 7)
      const row = months.get(k) ?? { front: 0, backend: 0 }
      row[key] += amount
      months.set(k, row)
    }

    // Front end — same rule as the Cash / Stats cards: refunded entries left out
    for (const e of front) {
      if (e.is_refunded || !inR(e.entry_date)) continue
      f.revenue += Number(e.montant_courant ?? 0)
      f.cash += Number(e.collected ?? 0)
      f.aCollecter += Number(e.a_collecter ?? 0)
      addMonth(e.entry_date, 'front', Number(e.collected ?? 0))
    }
    f.ventes = frontDealCount

    // Backend — revenue on the sale date, cash on the date each payment was received,
    // refunds subtracted on the refund date (same as the Backend page)
    for (const d of backend) {
      const occs = d.recurring_occurrences
      if (inR(d.date_debut)) {
        b.ventes++
        b.revenue += occs.reduce((t, o) => t + Number(o.montant_attendu ?? 0), 0)
        if (!d.rembourse_le) {
          b.aCollecter += occs.filter(o => !o.recu).reduce((t, o) => t + Number(o.montant_attendu ?? 0), 0)
        }
      }
      for (const o of occs) {
        if (!o.recu) continue
        const date = o.date_recue ?? o.date_attendue
        if (!inR(date)) continue
        const amt = Number(o.montant_recu ?? o.montant_attendu ?? 0)
        b.cash += amt
        addMonth(date, 'backend', amt)
      }
      if (d.rembourse_le) {
        const rd = d.rembourse_le.slice(0, 10)
        if (inR(rd)) {
          const amt = Number(d.montant_rembourse ?? 0)
          b.cash -= amt
          addMonth(rd, 'backend', -amt)
        }
      }
    }

    return {
      f, b,
      months: [...months.entries()].sort(([a], [z]) => a.localeCompare(z)).map(([k, v]) => ({ key: k, ...v })),
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [front, backend, start, end, frontDealCount])

  const weeks = useMemo(() => {
    if (!start || !end) return [] as WeekRow[]
    const today = toISO(new Date())
    const last = end < today ? end : today
    const map = new Map<string, WeekRow>()
    for (let w = mondayOf(start); w <= last; w = addDays(w, 7)) {
      map.set(w, { start: w, frontVentes: 0, frontRevenue: 0, frontCash: 0, backVentes: 0, backRevenue: 0, backCash: 0 })
    }
    const get = (date: string) => map.get(mondayOf(date))
    for (const e of front) {
      if (e.is_refunded || !inR(e.entry_date)) continue
      const r = get(e.entry_date); if (!r) continue
      r.frontRevenue += Number(e.montant_courant ?? 0)
      r.frontCash += Number(e.collected ?? 0)
      if (frontDealIds.has(e.id)) r.frontVentes++
    }
    for (const d of backend) {
      if (inR(d.date_debut)) {
        const r = get(d.date_debut)
        if (r) { r.backVentes++; r.backRevenue += d.recurring_occurrences.reduce((t, o) => t + Number(o.montant_attendu ?? 0), 0) }
      }
      for (const o of d.recurring_occurrences) {
        if (!o.recu) continue
        const date = o.date_recue ?? o.date_attendue
        if (!inR(date)) continue
        const r = get(date); if (r) r.backCash += Number(o.montant_recu ?? o.montant_attendu ?? 0)
      }
      if (d.rembourse_le && inR(d.rembourse_le.slice(0, 10))) {
        const r = get(d.rembourse_le.slice(0, 10)); if (r) r.backCash -= Number(d.montant_rembourse ?? 0)
      }
    }
    return [...map.values()]
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [front, backend, start, end, frontDealIds])

  const t: Agg = {
    revenue: f.revenue + b.revenue,
    cash: f.cash + b.cash,
    aCollecter: f.aCollecter + b.aCollecter,
    ventes: f.ventes + b.ventes,
  }
  const frontShare = t.cash !== 0 ? (f.cash / t.cash) * 100 : 0
  const frontRevShare = t.revenue !== 0 ? (f.revenue / t.revenue) * 100 : 0

  const chartData = vue === 'mois'
    ? months.map(m => ({ label: monthLabel(m.key), 'Front end': Math.round(m.front), 'Backend': Math.round(m.backend) }))
    : weeks.map(w => ({ label: `S${isoWeek(w.start)}`, 'Front end': Math.round(w.frontCash), 'Backend': Math.round(w.backCash) }))

  return (
    <div className="space-y-5">
      {/* Headline totals */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <TotalCard icon={Wallet} tone="blue" label="Cash collecté total" value={dollar(t.cash)}
          sub={`Front ${pctStr(f.cash, t.cash)} · Backend ${pctStr(b.cash, t.cash)}`} />
        <TotalCard icon={DollarSign} tone="green" label="Revenue total" value={dollar(t.revenue)}
          sub={`${pctStr(t.cash, t.revenue)} encaissé`} />
        <TotalCard icon={TrendingDown} tone="red" label="À collecter total" value={dollar(t.aCollecter)}
          sub={`Front ${dollar(f.aCollecter)} · Backend ${dollar(b.aCollecter)}`} />
      </div>

      {/* Split bars */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 space-y-5">
        <div className="flex items-center gap-2">
          <Layers size={16} className="text-violet-500" />
          <h3 className="text-sm font-semibold text-gray-900">D’où vient le cash collecté</h3>
        </div>
        <SplitBar label="Cash collecté" front={f.cash} backend={b.cash} share={frontShare} />
        <SplitBar label="Revenue" front={f.revenue} backend={b.revenue} share={frontRevShare} />
      </div>

      {/* Detail table */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide border-b border-gray-100 bg-gray-50">
              <th className="px-5 py-3 text-left">Source</th>
              <th className="px-5 py-3 text-right">Ventes</th>
              <th className="px-5 py-3 text-right">Revenue</th>
              <th className="px-5 py-3 text-right text-blue-500">Cash collecté</th>
              <th className="px-5 py-3 text-right">Part du cash</th>
              <th className="px-5 py-3 text-right">% encaissé</th>
              <th className="px-5 py-3 text-right text-red-400">À collecter</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            <Row name="Front end" dot="bg-violet-600" a={f} total={t.cash} />
            <Row name="Backend (AI She Closes)" dot="bg-amber-500" a={b} total={t.cash} />
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-gray-200 bg-gray-50 font-bold text-gray-900">
              <td className="px-5 py-3 uppercase tracking-wide text-xs text-gray-400">Total</td>
              <td className="px-5 py-3 text-right tabular-nums">{t.ventes}</td>
              <td className="px-5 py-3 text-right tabular-nums">{dollar(t.revenue)}</td>
              <td className="px-5 py-3 text-right tabular-nums text-blue-700">{dollar(t.cash)}</td>
              <td className="px-5 py-3 text-right tabular-nums">100 %</td>
              <td className="px-5 py-3 text-right tabular-nums">{pctStr(t.cash, t.revenue)}</td>
              <td className="px-5 py-3 text-right tabular-nums text-red-600">{dollar(t.aCollecter)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Monthly */}
      {(months.length > 0 || weeks.length > 0) && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-50 flex items-center justify-between gap-3 flex-wrap">
            <h3 className="text-sm font-semibold text-gray-900">
              Front vs backend — {vue === 'semaine' ? 'semaine par semaine' : 'mois par mois'}
            </h3>
            <div className="flex gap-1 p-1 rounded-lg bg-gray-100">
              {(['semaine', 'mois'] as const).map(v => (
                <button key={v} onClick={() => setVue(v)}
                  className={cn('px-3 py-1 rounded-md text-xs font-medium transition-colors',
                    vue === v ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500 hover:text-gray-700')}>
                  {v === 'semaine' ? 'Par semaine' : 'Par mois'}
                </button>
              ))}
            </div>
          </div>
          {chartData.length > 1 && (
            <div className="px-5 pt-5">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={chartData} barCategoryGap="30%">
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={v => Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : String(v)} tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(v) => typeof v === 'number' ? dollar(v) : String(v ?? '')}
                    contentStyle={{ borderRadius: 8, border: '1px solid #f3f4f6', fontSize: 12 }}
                    cursor={{ fill: '#f9fafb' }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} formatter={v => <span className="text-gray-500">{v}</span>} />
                  <Bar dataKey="Front end" stackId="a" fill="#7c3aed" maxBarSize={56} />
                  <Bar dataKey="Backend" stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={56} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          {vue === 'semaine' && <WeekTable weeks={weeks} />}
          {vue === 'mois' && <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide border-y border-gray-100 bg-gray-50">
                  <th className="px-5 py-3 text-left">Mois</th>
                  <th className="px-5 py-3 text-right text-violet-500">Front end</th>
                  <th className="px-5 py-3 text-right text-amber-500">Backend</th>
                  <th className="px-5 py-3 text-right font-bold text-gray-500">Total</th>
                  <th className="px-5 py-3 text-right">% front</th>
                  <th className="px-5 py-3 text-right">% backend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {[...months].reverse().map(m => {
                  const tot = m.front + m.backend
                  return (
                    <tr key={m.key} className="hover:bg-violet-50/20">
                      <td className="px-5 py-3 font-medium text-gray-800">{monthLabel(m.key)}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-violet-700">{dollar(m.front)}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-amber-600">{m.backend !== 0 ? dollar(m.backend) : <span className="text-gray-200">—</span>}</td>
                      <td className="px-5 py-3 text-right tabular-nums font-bold text-gray-900">{dollar(tot)}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-gray-600">{pctStr(m.front, tot)}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-gray-600">{pctStr(m.backend, tot)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>}
        </div>
      )}

      <p className="text-[11px] text-gray-400">
        Front end : entrées Cash de la période (remboursements exclus), comme les cartes de l’onglet Entrées.
        Backend : ventes AI She Closes — revenue à la date de vente, cash à la date où chaque paiement a été reçu, remboursements déduits à leur date.
        Les filtres closer, setter et source ne s’appliquent pas à cet onglet.
      </p>
    </div>
  )
}

// ── Pieces ────────────────────────────────────────────────────────────

function TotalCard({ icon: Icon, tone, label, value, sub }: {
  icon: React.ComponentType<{ size?: number; className?: string }>
  tone: 'blue' | 'green' | 'red'
  label: string; value: string; sub: string
}) {
  const tones = { blue: 'bg-blue-100 text-blue-600', green: 'bg-green-100 text-green-600', red: 'bg-red-100 text-red-600' }
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
      <div className={cn('inline-flex rounded-lg p-2.5 mb-3', tones[tone])}><Icon size={18} /></div>
      <p className="text-2xl font-bold tabular-nums text-gray-900">{value}</p>
      <p className="text-xs font-medium text-gray-500 mt-0.5">{label}</p>
      <p className="text-xs text-gray-400 border-t border-gray-50 pt-2.5 mt-3 truncate">{sub}</p>
    </div>
  )
}

function SplitBar({ label, front, backend, share }: { label: string; front: number; backend: number; share: number }) {
  const total = front + backend
  const f = Math.max(0, Math.min(100, share))
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5 text-sm">
        <span className="font-medium text-gray-700">{label}</span>
        <span className="tabular-nums text-gray-500">{dollar(total)}</span>
      </div>
      <div className="h-7 rounded-lg overflow-hidden flex bg-gray-100 text-[11px] font-semibold text-white">
        {total > 0 && (
          <>
            <div className="bg-violet-600 flex items-center px-2 whitespace-nowrap overflow-hidden" style={{ width: `${f}%` }}>
              {f >= 12 && `Front ${pctStr(front, total)}`}
            </div>
            <div className="bg-amber-500 flex items-center justify-end px-2 whitespace-nowrap overflow-hidden" style={{ width: `${100 - f}%` }}>
              {100 - f >= 12 && `Backend ${pctStr(backend, total)}`}
            </div>
          </>
        )}
      </div>
      <div className="flex justify-between mt-1.5 text-xs tabular-nums">
        <span className="text-violet-700"><span className="inline-block w-2 h-2 rounded-full bg-violet-600 mr-1.5" />Front end : {dollar(front)} ({pctStr(front, total)})</span>
        <span className="text-amber-600"><span className="inline-block w-2 h-2 rounded-full bg-amber-500 mr-1.5" />Backend : {dollar(backend)} ({pctStr(backend, total)})</span>
      </div>
    </div>
  )
}

function Row({ name, dot, a, total }: { name: string; dot: string; a: Agg; total: number }) {
  return (
    <tr>
      <td className="px-5 py-3 font-medium text-gray-800"><span className={cn('inline-block w-2 h-2 rounded-full mr-2', dot)} />{name}</td>
      <td className="px-5 py-3 text-right tabular-nums">{a.ventes}</td>
      <td className="px-5 py-3 text-right tabular-nums text-gray-600">{dollar(a.revenue)}</td>
      <td className="px-5 py-3 text-right tabular-nums font-semibold text-blue-700">{dollar(a.cash)}</td>
      <td className="px-5 py-3 text-right tabular-nums font-semibold">{pctStr(a.cash, total)}</td>
      <td className="px-5 py-3 text-right tabular-nums text-gray-600">{pctStr(a.cash, a.revenue)}</td>
      <td className="px-5 py-3 text-right tabular-nums text-red-600">{dollar(a.aCollecter)}</td>
    </tr>
  )
}

// ── Weekly table ──────────────────────────────────────────────────────

function WeekDelta({ cur, prev }: { cur: number; prev: number | undefined }) {
  if (prev === undefined || (prev === 0 && cur === 0)) return null
  if (prev === 0) return <span className="ml-1.5 text-[10px] font-semibold text-green-600">nouveau</span>
  const d = Math.round(((cur - prev) / Math.abs(prev)) * 100)
  if (d === 0) return <span className="ml-1.5 text-[10px] text-gray-400">=</span>
  return <span className={cn('ml-1.5 text-[10px] font-semibold', d > 0 ? 'text-green-600' : 'text-red-500')}>{d > 0 ? '▲' : '▼'} {Math.abs(d)} %</span>
}

function WeekTable({ weeks }: { weeks: WeekRow[] }) {
  const rows = [...weeks].reverse()
  const tot = weeks.reduce((s, w) => ({
    fv: s.fv + w.frontVentes, fc: s.fc + w.frontCash, fr: s.fr + w.frontRevenue,
    bv: s.bv + w.backVentes, bc: s.bc + w.backCash, br: s.br + w.backRevenue,
  }), { fv: 0, fc: 0, fr: 0, bv: 0, bc: 0, br: 0 })
  const short = (n: number) => `${new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 0 }).format(Math.round(n))} $`
  const dash = <span className="text-gray-200">—</span>
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="text-[11px] font-semibold uppercase tracking-wide border-y border-gray-100 bg-gray-50 text-gray-400">
            <th className="px-4 py-2 text-left" rowSpan={2}>Semaine</th>
            <th className="px-4 py-2 text-center text-violet-500 border-l border-gray-100" colSpan={3}>Front end</th>
            <th className="px-4 py-2 text-center text-amber-500 border-l border-gray-100" colSpan={3}>Backend</th>
            <th className="px-4 py-2 text-center text-gray-500 border-l border-gray-100" colSpan={4}>Total</th>
          </tr>
          <tr className="text-[10px] font-semibold uppercase tracking-wide border-b border-gray-100 bg-gray-50 text-gray-400">
            <th className="px-4 py-2 text-right border-l border-gray-100">Ventes</th>
            <th className="px-4 py-2 text-right">Revenue</th>
            <th className="px-4 py-2 text-right">Cash</th>
            <th className="px-4 py-2 text-right border-l border-gray-100">Ventes</th>
            <th className="px-4 py-2 text-right">Revenue</th>
            <th className="px-4 py-2 text-right">Cash</th>
            <th className="px-4 py-2 text-right border-l border-gray-100">Revenue</th>
            <th className="px-4 py-2 text-right">Cash collecté</th>
            <th className="px-4 py-2 text-right">% front</th>
            <th className="px-4 py-2 text-right">% backend</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50">
          {rows.map((w, i) => {
            const prev = rows[i + 1]
            const cash = w.frontCash + w.backCash
            const prevCash = prev ? prev.frontCash + prev.backCash : undefined
            return (
              <tr key={w.start} className="hover:bg-violet-50/20">
                <td className="px-4 py-2.5 whitespace-nowrap">
                  <span className="font-semibold text-gray-800">Sem. {isoWeek(w.start)}</span>
                  <span className="ml-2 text-xs text-gray-400">{weekLabel(w.start)}</span>
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums border-l border-gray-50">{w.frontVentes || dash}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-gray-500">{w.frontRevenue ? short(w.frontRevenue) : dash}</td>
                <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-violet-700">{w.frontCash ? short(w.frontCash) : dash}</td>
                <td className="px-4 py-2.5 text-right tabular-nums border-l border-gray-50">{w.backVentes || dash}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-gray-500">{w.backRevenue ? short(w.backRevenue) : dash}</td>
                <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-amber-600">{w.backCash ? short(w.backCash) : dash}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-gray-600 border-l border-gray-50">{short(w.frontRevenue + w.backRevenue)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums font-bold text-gray-900 whitespace-nowrap">
                  {short(cash)}<WeekDelta cur={cash} prev={prevCash} />
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums text-gray-600">{pctStr(w.frontCash, cash)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-gray-600">{pctStr(w.backCash, cash)}</td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-gray-200 bg-gray-50 font-bold text-gray-700">
            <td className="px-4 py-3 text-xs uppercase tracking-wide text-gray-400">Total</td>
            <td className="px-4 py-3 text-right tabular-nums border-l border-gray-100">{tot.fv}</td>
            <td className="px-4 py-3 text-right tabular-nums text-gray-500">{short(tot.fr)}</td>
            <td className="px-4 py-3 text-right tabular-nums text-violet-700">{short(tot.fc)}</td>
            <td className="px-4 py-3 text-right tabular-nums border-l border-gray-100">{tot.bv}</td>
            <td className="px-4 py-3 text-right tabular-nums text-gray-500">{short(tot.br)}</td>
            <td className="px-4 py-3 text-right tabular-nums text-amber-600">{short(tot.bc)}</td>
            <td className="px-4 py-3 text-right tabular-nums border-l border-gray-100">{short(tot.fr + tot.br)}</td>
            <td className="px-4 py-3 text-right tabular-nums text-gray-900">{short(tot.fc + tot.bc)}</td>
            <td className="px-4 py-3 text-right tabular-nums">{pctStr(tot.fc, tot.fc + tot.bc)}</td>
            <td className="px-4 py-3 text-right tabular-nums">{pctStr(tot.bc, tot.fc + tot.bc)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
