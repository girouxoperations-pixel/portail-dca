'use client'

import { useState } from 'react'
import { ChevronLeft, ChevronRight, ArrowUpRight, ArrowDownRight, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Sante, Indicateur, Format } from '@/lib/sante'

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const nomMois = (m: string) => `${MOIS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`

function fmt(v: number | null, f: Format) {
  if (v === null || !Number.isFinite(v)) return '—'
  if (f === 'argent') return new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(v)
  if (f === 'pct') return `${new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 1 }).format(v * 100)} %`
  if (f === 'ratio') return `${new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 1 }).format(v)} x`
  return new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 0 }).format(v)
}

type Ton = 'bon' | 'neutre' | 'mauvais' | 'vide'

/** Couleur de l'indicateur : seuils absolus s'il y en a, sinon comparaison au mois précédent (±5 %). */
function tonDe(ind: Indicateur, i: number, partiel: boolean): Ton {
  const v = ind.serie[i]
  if (v === null) return 'vide'
  if (ind.mature !== undefined && i >= ind.serie.length - ind.mature) return 'neutre' // mois trop récent pour juger
  const mieux = (a: number, b: number) => (ind.sens === 'haut' ? a >= b : a <= b)
  if (ind.seuils) {
    if (mieux(v, ind.seuils.bon)) return 'bon'
    if (!mieux(v, ind.seuils.mauvais)) return 'mauvais'
    return 'neutre'
  }
  if (partiel && (ind.format === 'argent' || ind.format === 'nombre') && ['cash', 'contrats', 'ventes', 'pub'].includes(ind.cle)) return 'neutre'
  const p = i > 0 ? ind.serie[i - 1] : null
  if (p === null || p === 0) return 'neutre'
  const ecart = (v - p) / Math.abs(p)
  if (Math.abs(ecart) < 0.05) return 'neutre'
  return (ind.sens === 'haut' ? ecart > 0 : ecart < 0) ? 'bon' : 'mauvais'
}

const PASTILLE: Record<Ton, string> = { bon: 'bg-[#34c759]', neutre: 'bg-[#ffcc00]', mauvais: 'bg-[#ff3b30]', vide: 'bg-gray-300' }

function Variation({ v, base: r, ind, label }: { v: number | null; base: number | null; ind: Indicateur; label: string }) {
  if (v === null || r === null || r === 0) return <span className="text-gray-400">{label} : —</span>
  const ecart = (v - r) / Math.abs(r)
  const bon = ind.sens === 'haut' ? ecart >= 0 : ecart <= 0
  const Icone = Math.abs(ecart) < 0.005 ? Minus : ecart > 0 ? ArrowUpRight : ArrowDownRight
  return (
    <span className={cn('inline-flex items-center gap-0.5 tabular-nums', Math.abs(ecart) < 0.005 ? 'text-gray-500' : bon ? 'text-[#248a3d]' : 'text-[#c93400]')}>
      <Icone size={13} />{ecart > 0 ? '+' : ''}{Math.round(ecart * 100)} % <span className="ml-1 text-gray-400">{label}</span>
    </span>
  )
}

function Courbe({ serie, fin, ton }: { serie: (number | null)[]; fin: number; ton: Ton }) {
  const pts = serie.slice(Math.max(0, fin - 11), fin + 1)
  const vals = pts.filter((x): x is number => x !== null)
  if (vals.length < 2) return <div className="h-10" />
  const min = Math.min(...vals), max = Math.max(...vals)
  const W = 160, H = 40
  const xy = pts.map((v, i) => (v === null ? null : [(i / (pts.length - 1)) * W, H - 4 - ((v - min) / (max - min || 1)) * (H - 8)] as const))
  const d = xy.reduce((s, p, i) => (p ? s + `${s && xy[i - 1] ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}` : s), '')
  const coul = ton === 'bon' ? '#34c759' : ton === 'mauvais' ? '#ff3b30' : '#8e8e93'
  const der = xy[xy.length - 1]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-10 w-full" preserveAspectRatio="none" aria-hidden>
      <path d={d} fill="none" stroke={coul} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {der && <circle cx={der[0]} cy={der[1]} r={2.6} fill={coul} />}
    </svg>
  )
}

function Carte({ ind, i, partiel }: { ind: Indicateur; i: number; partiel: boolean }) {
  const v = ind.serie[i]
  const ton = tonDe(ind, i, partiel)
  const immature = ind.mature !== undefined && i >= ind.serie.length - ind.mature
  return (
    <div className="rounded-[18px] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] flex flex-col">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] font-semibold text-gray-900 leading-snug">{ind.titre}</p>
        <span className={cn('mt-1 h-2.5 w-2.5 shrink-0 rounded-full', PASTILLE[ton])} />
      </div>
      <p className="mt-2 text-[28px] leading-none font-semibold tracking-tight tabular-nums text-gray-900">{fmt(v, ind.format)}</p>
      {v === null && ind.manque ? (
        <p className="mt-2 text-[12px] text-[#c93400]">{ind.manque}</p>
      ) : (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px]">
          <Variation v={v} base={i > 0 ? ind.serie[i - 1] : null} ind={ind} label="vs mois préc." />
          <Variation v={v} base={i >= 12 ? ind.serie[i - 12] : null} ind={ind} label="vs an dernier" />
        </div>
      )}
      <div className="mt-3"><Courbe serie={ind.serie} fin={i} ton={ton} /></div>
      <p className="mt-2 text-[11.5px] leading-snug text-gray-500">
        {ind.aide}
        {ind.seuils && <> Cible : {ind.sens === 'haut' ? 'au moins' : 'au plus'} {fmt(ind.seuils.bon, ind.format)}.</>}
        {immature && <span className="text-[#b58100]"> Mois récent : chiffre pas encore final.</span>}
      </p>
    </div>
  )
}

export default function SanteSection({ sante }: { sante: Sante }) {
  const dernier = sante.mois.length - 1
  const [i, setI] = useState(dernier)
  const partiel = i === dernier

  // Résumé : combien d'indicateurs au vert / jaune / rouge
  const tons = sante.groupes.flatMap(g => g.indicateurs.map(ind => tonDe(ind, i, partiel)))
  const compte = (t: Ton) => tons.filter(x => x === t).length

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-[24px] font-semibold tracking-tight text-gray-900 first-letter:uppercase">{nomMois(sante.mois[i])}{partiel && <span className="ml-2 text-[13px] font-medium text-gray-400">mois en cours</span>}</h2>
          <p className="mt-1 text-[13px] text-gray-500">
            <span className="inline-flex items-center gap-1.5 mr-3"><span className="h-2.5 w-2.5 rounded-full bg-[#34c759]" />{compte('bon')} en santé</span>
            <span className="inline-flex items-center gap-1.5 mr-3"><span className="h-2.5 w-2.5 rounded-full bg-[#ffcc00]" />{compte('neutre')} à surveiller</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#ff3b30]" />{compte('mauvais')} à corriger</span>
          </p>
        </div>
        <div className="flex items-center rounded-full bg-white p-1 shadow-[0_1px_2px_rgba(0,0,0,0.05)] ring-1 ring-black/[0.05] w-fit">
          <button onClick={() => setI(Math.max(12, i - 1))} disabled={i <= 12} aria-label="Mois précédent" className="rounded-full p-1.5 text-gray-500 hover:bg-black/[0.05] disabled:opacity-30"><ChevronLeft size={16} /></button>
          <button onClick={() => setI(dernier)} className={cn('rounded-full px-3 py-1 text-[13px] font-medium', partiel ? 'text-gray-400' : 'text-gray-900 hover:bg-black/[0.05]')}>Ce mois-ci</button>
          <button onClick={() => setI(Math.min(dernier, i + 1))} disabled={partiel} aria-label="Mois suivant" className="rounded-full p-1.5 text-gray-500 hover:bg-black/[0.05] disabled:opacity-30"><ChevronRight size={16} /></button>
        </div>
      </div>

      {partiel && <p className="-mt-4 text-[12.5px] text-gray-500">Le mois n&apos;est pas fini : les montants (cash, ventes, pub) sont comparés tels quels au mois complet précédent. Les taux, eux, se comparent directement.</p>}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {sante.instantanes.map(x => (
          <div key={x.titre} className="rounded-[18px] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]">
            <div className="flex items-start justify-between"><p className="text-[13px] font-semibold text-gray-900">{x.titre}</p><span className={cn('mt-1 h-2.5 w-2.5 rounded-full', x.ton === 'bon' ? 'bg-[#34c759]' : x.ton === 'mauvais' ? 'bg-[#ff3b30]' : 'bg-gray-300')} /></div>
            <p className="mt-2 text-[28px] leading-none font-semibold tracking-tight tabular-nums text-gray-900">{fmt(x.valeur, x.format)}</p>
            <p className="mt-2 text-[11.5px] text-gray-500">{x.aide} En date d&apos;aujourd&apos;hui.</p>
          </div>
        ))}
      </div>

      {sante.groupes.map(g => (
        <section key={g.titre}>
          <h3 className="text-[20px] font-semibold tracking-tight text-gray-900">{g.titre}</h3>
          <p className="mb-4 text-[13px] text-gray-500">{g.sousTitre}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {g.indicateurs.map(ind => <Carte key={ind.cle} ind={ind} i={i} partiel={partiel} />)}
          </div>
        </section>
      ))}

      <p className="text-[11.5px] text-gray-400">Montants hors taxes. Pastille : vert = en santé, jaune = à surveiller, rouge = à corriger (selon la cible quand il y en a une, sinon selon le mois précédent). La marge nette n&apos;est pas ici : les dépenses sont dans QuickBooks.</p>
    </div>
  )
}
