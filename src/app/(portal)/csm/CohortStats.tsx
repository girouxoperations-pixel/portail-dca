'use client'

import { useMemo, useState } from 'react'
import { ChevronDown, BarChart3 } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { CsmClient } from './types'
import { today } from './types'

// Stats réelles par cohorte (mois d'inscription), calculées à partir des fiches clientes :
// cert. setter, cert. closer, placement (emploi décroché) et perdues (abandon + remboursement).
// Une cohorte est « en cours » tant que ses dernières inscrites n'ont pas eu leurs 90 jours.

const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']

type Row = {
  key: string
  label: string
  enCours: boolean
  n: number
  setter: number
  closer: number
  placees: number
  perdues: number
  delais: number[]
}

function emptyRow(key: string, label: string, enCours = false): Row {
  return { key, label, enCours, n: 0, setter: 0, closer: 0, placees: 0, perdues: 0, delais: [] }
}

function addTo(r: Row, c: CsmClient) {
  r.n++
  if (c.cert_setter_done) r.setter++
  if (c.cert_closer_done) r.closer++
  if (c.placed) r.placees++
  if (c.status === 'refund' || c.status === 'dropped') r.perdues++
  if (c.cert_setter_done && c.cert_setter_date) {
    const d = Math.round((new Date(c.cert_setter_date + 'T00:00').getTime() - new Date(c.enrollment_date + 'T00:00').getTime()) / 86400000)
    if (d >= 0) r.delais.push(d)
  }
}

function addDays(dateStr: string, n: number) {
  const d = new Date(dateStr + 'T00:00')
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

export default function CohortStats({ clients, csmMembers, canSeeAll }: {
  clients: CsmClient[]
  csmMembers: { id: string; full_name: string | null }[]
  canSeeAll: boolean
}) {
  const todayStr = today()
  const years = useMemo(
    () => [...new Set(clients.map(c => Number(c.enrollment_date.slice(0, 4))))].filter(y => y <= Number(todayStr.slice(0, 4))).sort((a, b) => b - a),
    [clients, todayStr],
  )
  const [open, setOpen]   = useState(true)
  const [year, setYear]   = useState<number>(years[0] ?? Number(todayStr.slice(0, 4)))
  const [csm, setCsm]     = useState<string>('tous')

  const { rows, total, termine } = useMemo(() => {
    const byMonth = new Map<string, Row>()
    const total   = emptyRow('total', 'Total')
    const termine = emptyRow('termine', 'Cohortes terminées (90 jours et plus)')
    for (const c of clients) {
      if (!c.enrollment_date.startsWith(String(year))) continue
      if (csm !== 'tous' && c.csm_id !== csm) continue
      const key = c.enrollment_date.slice(0, 7)
      if (!byMonth.has(key)) {
        const m = Number(key.slice(5, 7))
        // Fin du mois + 90 jours pas encore atteinte = cohorte en cours
        const finMois = new Date(Number(key.slice(0, 4)), m, 0)
        const finStr = `${finMois.getFullYear()}-${String(finMois.getMonth() + 1).padStart(2, '0')}-${String(finMois.getDate()).padStart(2, '0')}`
        byMonth.set(key, emptyRow(key, MOIS[m - 1], addDays(finStr, 90) > todayStr))
      }
      const r = byMonth.get(key)!
      addTo(r, c)
      addTo(total, c)
      if (!r.enCours) addTo(termine, c)
    }
    return { rows: [...byMonth.values()].sort((a, b) => b.key.localeCompare(a.key)), total, termine }
  }, [clients, year, csm, todayStr])

  return (
    <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
      <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between gap-3 flex-wrap">
        <button onClick={() => setOpen(v => !v)} className="flex items-center gap-2 text-left">
          <BarChart3 size={16} className="text-violet-500" />
          <div>
            <p className="text-sm font-semibold text-gray-900">Stats par cohorte</p>
            <p className="text-xs text-gray-400 mt-0.5">Nombre et % de cert. setter, cert. closer et placements, par mois d&apos;inscription</p>
          </div>
          <ChevronDown size={14} className={cn('text-gray-400 transition-transform', !open && '-rotate-90')} />
        </button>
        {open && (
          <div className="flex items-center gap-2">
            {canSeeAll && csmMembers.length > 0 && (
              <select value={csm} onChange={e => setCsm(e.target.value)}
                className="px-3 py-1.5 text-sm border border-black/[0.1] rounded-[12px] bg-white text-gray-600 focus:outline-none focus:ring-2 focus:ring-violet-500">
                <option value="tous">Toutes les CSM</option>
                {csmMembers.map(m => <option key={m.id} value={m.id}>{m.full_name ?? m.id}</option>)}
              </select>
            )}
            <select value={year} onChange={e => setYear(Number(e.target.value))}
              className="px-3 py-1.5 text-sm border border-black/[0.1] rounded-[12px] bg-white text-gray-600 focus:outline-none focus:ring-2 focus:ring-violet-500">
              {years.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        )}
      </div>

      {open && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide bg-gray-50 border-b border-gray-100">
                <th className="px-5 py-2.5 text-left">Cohorte</th>
                <th className="px-4 py-2.5 text-right">Inscrites</th>
                <th className="px-4 py-2.5 text-right text-violet-500">Cert. setter</th>
                <th className="px-4 py-2.5 text-right text-fuchsia-500">Cert. closer</th>
                <th className="px-4 py-2.5 text-right text-green-600">Placées</th>
                <th className="px-4 py-2.5 text-right text-red-400">Perdues</th>
                <th className="px-4 py-2.5 text-right" title="Jours entre l'inscription et la cert. setter">Délai cert. setter</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {rows.map(r => <StatRow key={r.key} r={r} />)}
              {rows.length === 0 && (
                <tr><td colSpan={7} className="px-5 py-8 text-center text-gray-400">Aucune cliente inscrite cette année</td></tr>
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="border-t-2 border-gray-200 bg-gray-50">
                <StatRow r={termine} strong />
                <StatRow r={total} strong muted />
              </tfoot>
            )}
          </table>
          <p className="px-5 py-3 text-[11px] text-gray-400 border-t border-gray-50">
            % calculés sur toutes les inscrites de la cohorte. « En cours » : la cohorte n&apos;a pas encore eu ses 90 jours,
            ses taux vont encore monter. Placée = emploi décroché (colonne « Placée » du tableau). Perdues = abandons et remboursements.
            Le délai n&apos;est connu que pour les certifications qui ont une date.
          </p>
        </div>
      )}
    </div>
  )
}

function Cell({ n, total, cls }: { n: number; total: number; cls: string }) {
  if (total === 0) return <td className="px-4 py-2.5 text-right text-gray-200">—</td>
  return (
    <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
      <span className={cn('font-semibold', cls)}>{n}</span>
      <span className="text-gray-400 ml-1.5 text-xs">{Math.round((n / total) * 100)} %</span>
    </td>
  )
}

function StatRow({ r, strong = false, muted = false }: { r: Row; strong?: boolean; muted?: boolean }) {
  const delai = r.delais.length > 0 ? Math.round(r.delais.reduce((a, b) => a + b, 0) / r.delais.length) : null
  return (
    <tr className={cn(strong && 'font-semibold', muted && 'text-gray-500')}>
      <td className="px-5 py-2.5 whitespace-nowrap">
        <span className={cn(strong ? 'text-gray-900' : 'text-gray-800 font-medium')}>{r.label}</span>
        {r.enCours && <span className="ml-2 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">en cours</span>}
      </td>
      <td className="px-4 py-2.5 text-right tabular-nums text-gray-700">{r.n}</td>
      <Cell n={r.setter}  total={r.n} cls="text-violet-700" />
      <Cell n={r.closer}  total={r.n} cls="text-fuchsia-700" />
      <Cell n={r.placees} total={r.n} cls="text-green-700" />
      <Cell n={r.perdues} total={r.n} cls="text-red-500" />
      <td className="px-4 py-2.5 text-right tabular-nums text-gray-600">
        {delai !== null ? `${delai} j` : <span className="text-gray-200">—</span>}
        {delai !== null && <span className="text-[10px] text-gray-400 ml-1">({r.delais.length})</span>}
      </td>
    </tr>
  )
}
