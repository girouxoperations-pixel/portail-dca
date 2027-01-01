'use client'

import { useMemo, useState } from 'react'
import { Target } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { CsmClient, RecurrentKpi } from './types'
import { today, estPlacee } from './types'

// KPI d'une CSM performante (total et par CSM), avec les cibles fixées le 1er janv. 2027.
// Les 4 premiers KPI se calculent sur les cohortes terminées : clientes inscrites depuis 90 jours et plus.
// Les paiements récurrents : montant reçu ÷ montant attendu des versements déjà dus (front end, hors backend).

type Kpi = {
  key: 'refund' | 'setter' | 'closer' | 'place' | 'recurrent'
  label: string
  aide: string
  cible: number
  sens: 'max' | 'min'   // max : doit rester sous la cible ; min : doit atteindre la cible
}

const KPIS: Kpi[] = [
  { key: 'refund',    label: 'Taux de refund',                                aide: 'Remboursées ÷ inscrites (cohortes de 90 jours et plus)',                 cible: 0.10, sens: 'max' },
  { key: 'setter',    label: 'Certifiées setter après 90 jours',              aide: 'Cert. setter ÷ inscrites (cohortes de 90 jours et plus)',                 cible: 0.60, sens: 'min' },
  { key: 'closer',    label: 'Certifiées closer, parmi les certifiées setter', aide: 'Cert. closer ÷ cert. setter (mêmes cohortes)',                           cible: 0.35, sens: 'min' },
  { key: 'place',     label: 'Placements confirmés',                          aide: 'Opp S ou Opp C cochée ÷ inscrites (cohortes de 90 jours et plus)',        cible: 0.15, sens: 'min' },
  { key: 'recurrent', label: 'Paiements récurrents reçus',                    aide: 'Montant reçu ÷ montant attendu des versements déjà dus (front end)',      cible: 0.90, sens: 'min' },
]

type Valeur = { num: number; den: number }
type Colonne = { id: string; nom: string; valeurs: Record<Kpi['key'], Valeur> }

const vide = (): Record<Kpi['key'], Valeur> => ({
  refund: { num: 0, den: 0 }, setter: { num: 0, den: 0 }, closer: { num: 0, den: 0 },
  place: { num: 0, den: 0 }, recurrent: { num: 0, den: 0 },
})

const pct = (v: Valeur) => (v.den > 0 ? v.num / v.den : null)
const fmtPct = (x: number | null) => (x === null ? '—' : `${(x * 100).toFixed(1).replace('.', ',')} %`)
const fmtMontant = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(n)

function atteint(k: Kpi, x: number | null) {
  if (x === null) return null
  return k.sens === 'max' ? x < k.cible : x >= k.cible
}

function moinsJours(iso: string, j: number) {
  const d = new Date(iso + 'T00:00'); d.setDate(d.getDate() - j)
  return d.toISOString().slice(0, 10)
}

export default function CsmKpis({ clients, recurrents, csmMembers, canSeeAll }: {
  clients:    CsmClient[]
  recurrents: RecurrentKpi[]
  csmMembers: { id: string; full_name: string | null }[]
  canSeeAll:  boolean
}) {
  const todayStr = today()
  const limite90 = moinsJours(todayStr, 90)

  const annees = useMemo(() => {
    const s = new Set<number>()
    for (const c of clients) if (c.enrollment_date) s.add(Number(c.enrollment_date.slice(0, 4)))
    return [...s].sort((a, b) => b - a)
  }, [clients])
  const [annee, setAnnee] = useState<number | 'toutes'>(() => annees.includes(new Date().getFullYear() - 1) ? new Date().getFullYear() - 1 : 'toutes')

  const { colonnes, total, nbCohorte } = useMemo(() => {
    const dansAnnee = (d: string | null) => !!d && (annee === 'toutes' || d.startsWith(String(annee)))
    const parCsm = new Map<string, Record<Kpi['key'], Valeur>>()
    const tot = vide()
    const ajouter = (csmId: string | null, k: Kpi['key'], num: number, den: number) => {
      tot[k].num += num; tot[k].den += den
      if (!csmId) return
      if (!parCsm.has(csmId)) parCsm.set(csmId, vide())
      const v = parCsm.get(csmId)!
      v[k].num += num; v[k].den += den
    }

    let n = 0
    for (const c of clients) {
      if (!dansAnnee(c.enrollment_date) || c.enrollment_date > limite90) continue
      n++
      const refund = c.status === 'refund' || !!c.refund_done
      ajouter(c.csm_id, 'refund', refund ? 1 : 0, 1)
      ajouter(c.csm_id, 'setter', c.cert_setter_done ? 1 : 0, 1)
      if (c.cert_setter_done) ajouter(c.csm_id, 'closer', c.cert_closer_done ? 1 : 0, 1)
      ajouter(c.csm_id, 'place', estPlacee(c) ? 1 : 0, 1)
    }
    for (const r of recurrents) {
      if (!dansAnnee(r.date_debut)) continue
      ajouter(r.csm_id, 'recurrent', r.recu, r.attendu)
    }

    const cols: Colonne[] = csmMembers
      .filter(m => parCsm.has(m.id))
      .map(m => ({ id: m.id, nom: m.full_name ?? 'CSM', valeurs: parCsm.get(m.id)! }))
    return { colonnes: cols, total: tot, nbCohorte: n }
  }, [clients, recurrents, csmMembers, annee, limite90])

  const afficherTotal = canSeeAll

  function Cellule({ k, v, gras }: { k: Kpi; v: Valeur; gras?: boolean }) {
    const x = pct(v)
    const ok = atteint(k, x)
    return (
      <td className="px-4 py-3 text-right align-top">
        <div className={cn(
          'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md tabular-nums text-sm',
          gras && 'font-bold',
          ok === null ? 'text-gray-400' : ok ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700',
        )}>
          {ok !== null && <span className={cn('w-1.5 h-1.5 rounded-full', ok ? 'bg-green-500' : 'bg-red-500')} />}
          {fmtPct(x)}
        </div>
        <div className="text-[10px] text-gray-400 mt-0.5 tabular-nums">
          {k.key === 'recurrent'
            ? `${fmtMontant(v.num)} / ${fmtMontant(v.den)}`
            : `${v.num} / ${v.den}`}
        </div>
      </td>
    )
  }

  return (
    <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-gray-100 bg-gray-50/60">
        <div className="flex items-center gap-2">
          <Target size={15} className="text-violet-500" />
          <h3 className="text-sm font-semibold text-gray-800">KPI de performance CSM</h3>
          <span className="text-[11px] text-gray-400">
            {nbCohorte} clientes inscrites depuis 90 jours et plus
          </span>
        </div>
        <label className="flex items-center gap-2 text-xs text-gray-500">
          Inscrites en
          <select
            value={annee}
            onChange={e => setAnnee(e.target.value === 'toutes' ? 'toutes' : Number(e.target.value))}
            className="bg-white border border-gray-200 rounded-lg px-2 py-1 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-violet-300"
          >
            {annees.map(a => <option key={a} value={a}>{a}</option>)}
            <option value="toutes">Toutes les années</option>
          </select>
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead>
            <tr className="border-b border-gray-100 text-[11px] text-gray-500 font-semibold uppercase tracking-wide">
              <th className="px-5 py-2.5 text-left">KPI</th>
              <th className="px-4 py-2.5 text-right">Cible</th>
              {afficherTotal && <th className="px-4 py-2.5 text-right">Total</th>}
              {colonnes.map(c => <th key={c.id} className="px-4 py-2.5 text-right">{c.nom}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {KPIS.map(k => (
              <tr key={k.key}>
                <td className="px-5 py-3 align-top">
                  <div className="text-sm font-medium text-gray-900">{k.label}</div>
                  <div className="text-[10px] text-gray-400">{k.aide}</div>
                </td>
                <td className="px-4 py-3 text-right align-top text-sm text-gray-600 whitespace-nowrap">
                  {k.sens === 'max' ? 'moins de ' : ''}{Math.round(k.cible * 100)} %
                </td>
                {afficherTotal && <Cellule k={k} v={total[k.key]} gras />}
                {colonnes.map(c => <Cellule key={c.id} k={k} v={c.valeurs[k.key]} />)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
