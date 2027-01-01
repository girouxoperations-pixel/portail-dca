'use client'

import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Info } from 'lucide-react'
import { cn } from '@/lib/utils'
import PLView, { MOIS, fmt, pct, compute, type PLData, type PLMonthRecord } from './PLView'

// ── Onglet P&L : Front end | Backend | Total business ────────────────
// Front end et Backend se saisissent de la même façon (tables pl_months et pl_months_backend).
// Total business additionne automatiquement les deux, mois par mois (lecture seule).

type Vue = 'front' | 'backend' | 'total'

const VIDE: PLData = {
  revenu: 0, cashCollect: 0, depenses: [], payeEquipe: [], impotPercent: 0,
  rosaDepensePerso: 0, samDepensePerso: 0, rosaPercent: 0.60, samPercent: 0.40,
  notes: '', refundsFromPrevMonths: [],
}

type Ligne = {
  id: string; year: number; month: number
  aFront: boolean; aBack: boolean
  front: ReturnType<typeof calc>; back: ReturnType<typeof calc>; total: ReturnType<typeof calc>
}

function calc(d: PLData) {
  const c = compute(d)
  return {
    revenu: d.revenu || 0, cash: d.cashCollect || 0, depHT: c.depHT, paye: c.paye, net: c.net,
    tpsTvq: c.tpsTvq, impot: c.impotTotal, rNet: c.rNet, sNet: c.sNet,
    refunds: (d.refundsFromPrevMonths ?? []).length,
  }
}

function additionner(a: ReturnType<typeof calc>, b: ReturnType<typeof calc>) {
  const out = { ...a }
  for (const k of Object.keys(out) as (keyof typeof out)[]) out[k] = a[k] + b[k]
  return out
}

const marge = (x: { net: number; cash: number }) => (x.cash > 0 ? x.net / x.cash : 0)
const carte = 'rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'

function TotalView({ front, backend }: { front: PLMonthRecord[]; backend: PLMonthRecord[] }) {
  const lignes: Ligne[] = useMemo(() => {
    const ids = new Map<string, { year: number; month: number }>()
    for (const m of [...front, ...backend]) ids.set(m.id, { year: m.year, month: m.month })
    return [...ids.entries()]
      .sort(([, a], [, b]) => a.year * 100 + a.month - (b.year * 100 + b.month))
      .map(([id, { year, month }]) => {
        const f = front.find(m => m.id === id)
        const b = backend.find(m => m.id === id)
        const cf = calc(f?.data ?? VIDE), cb = calc(b?.data ?? VIDE)
        return { id, year, month, aFront: !!f, aBack: !!b, front: cf, back: cb, total: additionner(cf, cb) }
      })
  }, [front, backend])

  const [choisi, setChoisi] = useState<string>(() => lignes[lignes.length - 1]?.id ?? '')
  const idx = lignes.findIndex(l => l.id === choisi)
  const cur = lignes[idx] ?? null

  const annees = useMemo(() => {
    const m = new Map<number, Ligne[]>()
    for (const l of lignes) m.set(l.year, [...(m.get(l.year) ?? []), l])
    return [...m.entries()]
  }, [lignes])

  if (lignes.length === 0) {
    return <p className="py-24 text-center text-gray-400">Aucun mois saisi dans Front end ou Backend.</p>
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-2.5 px-4 py-3 bg-violet-50 border border-violet-100 rounded-xl text-xs text-violet-800">
        <Info size={14} className="shrink-0 mt-0.5 text-violet-500" />
        <span>
          Calculé automatiquement : Front end + Backend pour chaque mois. Pour changer un chiffre, modifie-le dans
          l&apos;onglet Front end ou Backend et clique sur « Sauvegarder ».
        </span>
      </div>

      {/* Tableau annuel */}
      <div className={cn(carte, 'overflow-hidden')}>
        {annees.map(([annee, rows], yi) => {
          const t = rows.reduce((s, l) => additionner(s, l.total), calc(VIDE))
          const tb = rows.reduce((s, l) => additionner(s, l.back), calc(VIDE))
          return (
            <div key={annee} className={cn(yi > 0 && 'border-t border-gray-200')}>
              <div className="px-5 py-2.5 bg-gray-50 flex flex-wrap items-center justify-between gap-2 border-b border-gray-100">
                <span className="text-xs font-bold text-gray-500 uppercase tracking-widest">{annee} · business complète</span>
                <div className="flex flex-wrap items-center gap-6 text-xs">
                  <span className="text-gray-500">Cash <span className="text-blue-600 font-semibold">{fmt(t.cash)}</span></span>
                  <span className="text-gray-500">dont backend <span className="text-fuchsia-600 font-semibold">{pct(t.cash > 0 ? tb.cash / t.cash : 0)}</span></span>
                  <span className="text-gray-500">Net <span className="text-green-600 font-bold">{fmt(t.net)}</span></span>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px]">
                  <thead>
                    <tr className="border-b border-gray-100 text-[11px] text-gray-500 font-semibold uppercase tracking-wide">
                      <th className="px-5 py-2.5 text-left">Mois</th>
                      <th className="px-3 py-2.5 text-right">Cash front</th>
                      <th className="px-3 py-2.5 text-right">Cash backend</th>
                      <th className="px-3 py-2.5 text-right">Cash total</th>
                      <th className="px-3 py-2.5 text-right">Net front</th>
                      <th className="px-3 py-2.5 text-right">Net backend</th>
                      <th className="px-3 py-2.5 text-right">Net total</th>
                      <th className="px-5 py-2.5 text-right">Marge</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {rows.map(l => (
                      <tr key={l.id} onClick={() => setChoisi(l.id)}
                        className={cn('cursor-pointer transition-colors text-sm', l.id === choisi ? 'bg-violet-50' : 'hover:bg-gray-50')}>
                        <td className="px-5 py-3">
                          <span className={cn('font-semibold', l.id === choisi ? 'text-violet-700' : 'text-gray-900')}>{MOIS[l.month - 1]}</span>
                          {(!l.aFront || !l.aBack) && (
                            <span className="ml-2 text-[9px] text-amber-600 font-medium">
                              {!l.aFront ? 'front non saisi' : 'backend non saisi'}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-gray-600">{fmt(l.front.cash)}</td>
                        <td className="px-3 py-3 text-right tabular-nums text-fuchsia-600">{fmt(l.back.cash)}</td>
                        <td className="px-3 py-3 text-right tabular-nums text-blue-600 font-semibold">{fmt(l.total.cash)}</td>
                        <td className={cn('px-3 py-3 text-right tabular-nums', l.front.net >= 0 ? 'text-gray-700' : 'text-red-600')}>{fmt(l.front.net)}</td>
                        <td className={cn('px-3 py-3 text-right tabular-nums', l.back.net >= 0 ? 'text-gray-700' : 'text-red-600')}>{fmt(l.back.net)}</td>
                        <td className={cn('px-3 py-3 text-right tabular-nums font-bold', l.total.net >= 0 ? 'text-green-600' : 'text-red-600')}>{fmt(l.total.net)}</td>
                        <td className="px-5 py-3 text-right tabular-nums text-xs text-gray-500">{pct(marge(l.total))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )
        })}
      </div>

      {/* Navigation */}
      <div className="flex items-center gap-3">
        <button disabled={idx <= 0} onClick={() => idx > 0 && setChoisi(lignes[idx - 1].id)}
          className="p-2 rounded-full border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed shadow-sm">
          <ChevronLeft size={16} className="text-gray-500" />
        </button>
        <h2 className="text-[21px] font-semibold text-gray-900 min-w-[240px] text-center tracking-tight">
          {cur ? `${MOIS[cur.month - 1]} ${cur.year}` : '—'}
        </h2>
        <button disabled={idx < 0 || idx >= lignes.length - 1} onClick={() => idx < lignes.length - 1 && setChoisi(lignes[idx + 1].id)}
          className="p-2 rounded-full border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed shadow-sm">
          <ChevronRight size={16} className="text-gray-500" />
        </button>
      </div>

      {cur && (
        <>
          {/* Cartes du mois */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { t: 'Cash collecté total', v: fmt(cur.total.cash), cls: 'text-blue-600' },
              { t: 'Net profit total', v: fmt(cur.total.net), cls: cur.total.net >= 0 ? 'text-green-600' : 'text-red-600' },
              { t: 'Marge sur cash', v: pct(marge(cur.total)), cls: 'text-violet-600' },
              { t: 'Part du backend (cash)', v: pct(cur.total.cash > 0 ? cur.back.cash / cur.total.cash : 0), cls: 'text-fuchsia-600' },
            ].map(k => (
              <div key={k.t} className={cn(carte, 'p-4')}>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">{k.t}</p>
                <p className={cn('text-[26px] font-semibold tabular-nums leading-none tracking-tight', k.cls)}>{k.v}</p>
              </div>
            ))}
          </div>

          {/* Résultat détaillé Front | Backend | Total */}
          <div className={cn(carte, 'overflow-hidden')}>
            <div className="px-5 py-3 border-b border-gray-100 bg-gray-50/60">
              <h3 className="text-sm font-semibold text-gray-800">Résultat du mois — business complète</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-gray-100 text-[11px] text-gray-500 font-semibold uppercase tracking-wide">
                    <th className="px-5 py-2.5 text-left" />
                    <th className="px-4 py-2.5 text-right">Front end</th>
                    <th className="px-4 py-2.5 text-right">Backend</th>
                    <th className="px-5 py-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {([
                    ['Revenu signé', 'revenu', ''],
                    ['Cash collecté', 'cash', 'text-blue-600 font-semibold'],
                    ['− Dépenses HT', 'depHT', 'text-gray-500'],
                    ['− Paye équipe', 'paye', 'text-gray-500'],
                    ['Net profit', 'net', 'font-bold'],
                    ['TPS / TVQ (14,975 %)', 'tpsTvq', 'text-gray-500 text-xs'],
                    ['Impôts', 'impot', 'text-gray-500 text-xs'],
                    ['Net Rosalie', 'rNet', 'text-green-600'],
                    ['Net Samuel', 'sNet', 'text-green-600'],
                  ] as const).map(([label, k, cls]) => (
                    <tr key={k} className={cn(k === 'net' && 'bg-gray-50/70')}>
                      <td className={cn('px-5 py-2.5 text-gray-700', k === 'net' && 'font-bold text-gray-900')}>{label}</td>
                      <td className={cn('px-4 py-2.5 text-right tabular-nums', cls)}>{fmt(cur.front[k])}</td>
                      <td className={cn('px-4 py-2.5 text-right tabular-nums', cls)}>{fmt(cur.back[k])}</td>
                      <td className={cn('px-5 py-2.5 text-right tabular-nums', cls,
                        k === 'net' && (cur.total.net >= 0 ? 'text-green-600 text-base' : 'text-red-600 text-base'))}>{fmt(cur.total[k])}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="px-5 py-2.5 text-gray-700">Marge sur cash</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-violet-600 text-xs">{pct(marge(cur.front))}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-violet-600 text-xs">{pct(marge(cur.back))}</td>
                    <td className="px-5 py-2.5 text-right tabular-nums text-violet-600 font-semibold">{pct(marge(cur.total))}</td>
                  </tr>
                  <tr>
                    <td className="px-5 py-2.5 text-gray-700">Remboursements de mois précédents</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-xs text-gray-500">{cur.front.refunds}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-xs text-gray-500">{cur.back.refunds}</td>
                    <td className="px-5 py-2.5 text-right tabular-nums text-xs text-gray-700 font-semibold">{cur.total.refunds}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

export default function PLSection({ frontMonths, backendMonths }: {
  frontMonths:   PLMonthRecord[]
  backendMonths: PLMonthRecord[]
}) {
  const [vue, setVue]     = useState<Vue>('front')
  const [front, setFront] = useState<PLMonthRecord[]>(frontMonths)
  const [back, setBack]   = useState<PLMonthRecord[]>(backendMonths)

  const onglets: { key: Vue; label: string }[] = [
    { key: 'front',   label: 'Front end' },
    { key: 'backend', label: 'Backend' },
    { key: 'total',   label: 'Total business' },
  ]

  return (
    <div className="space-y-5">
      <div className="inline-flex p-1 bg-gray-100 rounded-full">
        {onglets.map(o => (
          <button key={o.key} onClick={() => setVue(o.key)}
            className={cn('px-4 py-1.5 text-sm font-medium rounded-full transition-colors',
              vue === o.key ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700')}>
            {o.label}
          </button>
        ))}
      </div>

      {/* Les deux saisies restent montées pour ne pas perdre ce qui n'est pas encore sauvegardé */}
      <div hidden={vue !== 'front'}>
        <PLView initialMonths={frontMonths} segment="front" onMonthsChange={setFront} />
      </div>
      <div hidden={vue !== 'backend'}>
        <PLView initialMonths={backendMonths} segment="backend" onMonthsChange={setBack} />
      </div>
      {vue === 'total' && <TotalView front={front} backend={back} />}
    </div>
  )
}
