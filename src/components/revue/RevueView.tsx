'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, TrendingUp, TrendingDown, Info, CircleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Revue, ChiffreCle, FormatR } from '@/lib/revue'
import { enregistrerRevue } from '@/app/(portal)/revue/actions'

const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const dateC = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
const plus = (s: string, n: number) => { const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const prenom = (n: string) => n.split(' ')[0]

export function fmt(v: number | null | undefined, f: FormatR) {
  if (v === null || v === undefined) return '—'
  if (f === 'argent') return `${Math.round(v).toLocaleString('fr-CA')} $`
  if (f === 'pct') return `${Math.round(v * 100)} %`
  if (f === 'ratio') return `${v.toFixed(1)} x`
  return (Math.round(v * 10) / 10).toLocaleString('fr-CA')
}

function Courbe({ serie, sens }: { serie: (number | null)[]; sens: 'haut' | 'bas' }) {
  const pts = serie.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v !== null)
  if (pts.length < 2) return <div className="h-10" />
  const min = Math.min(...pts.map(p => p.v)), max = Math.max(...pts.map(p => p.v))
  const W = 160, H = 40
  const x = (i: number) => (i / (serie.length - 1)) * (W - 6) + 3
  const y = (v: number) => (max === min ? H / 2 : H - 4 - ((v - min) / (max - min)) * (H - 8))
  const der = pts[pts.length - 1], avant = pts[pts.length - 2]
  const bon = (der.v >= avant.v) === (sens === 'haut')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-10 w-full" preserveAspectRatio="none" aria-hidden>
      <polyline fill="none" stroke="#c4b5fd" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={pts.map(p => `${x(p.i)},${y(p.v)}`).join(' ')} />
      <circle cx={x(der.i)} cy={y(der.v)} r="3.5" fill={bon ? '#059669' : '#e11d48'} />
    </svg>
  )
}

function Tuile({ c }: { c: ChiffreCle }) {
  const v = c.serie[7], avant = c.serie[6]
  const delta = v !== null && avant !== null && avant !== 0 ? (v - avant) / Math.abs(avant) : null
  const bon = delta === null ? null : (delta >= 0) === (c.sens === 'haut')
  const pObj = c.objectif && v !== null ? v / c.objectif : null
  return (
    <div className={cn(carte, 'flex flex-col p-5')}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] font-medium text-gray-500">{c.titre}</p>
        <span title={c.aide} className="text-gray-300"><Info className="h-3.5 w-3.5" /></span>
      </div>
      <p className="mt-1 text-[26px] font-semibold tabular-nums tracking-tight text-gray-900">{fmt(v, c.format)}</p>
      {c.manque && v === null
        ? <p className="mt-1 flex items-center gap-1 text-[12px] text-amber-700"><CircleAlert className="h-3.5 w-3.5" /> {c.manque}</p>
        : <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12.5px]">
            {delta !== null && <span className={cn('font-medium tabular-nums', bon ? 'text-emerald-700' : 'text-rose-600')}>{delta >= 0 ? '▲' : '▼'} {Math.abs(Math.round(delta * 100))} % vs sem. préc.</span>}
            {avant !== null && <span className="text-gray-400 tabular-nums">avant : {fmt(avant, c.format)}</span>}
          </div>}
      {c.objectif ? (
        <div className="mt-2">
          <div className="h-1.5 rounded-full bg-gray-100"><div className={cn('h-1.5 rounded-full', (pObj ?? 0) >= 1 ? 'bg-emerald-500' : 'bg-violet-500')} style={{ width: `${Math.min(100, (pObj ?? 0) * 100)}%` }} /></div>
          <p className="mt-1 text-[12px] text-gray-500 tabular-nums">{Math.round((pObj ?? 0) * 100)} % de l&apos;objectif ({fmt(c.objectif, c.format)})</p>
        </div>
      ) : null}
      {c.detail && <p className="mt-1 text-[12px] text-gray-500">{c.detail}</p>}
      <div className="mt-auto pt-3"><Courbe serie={c.serie} sens={c.sens} /></div>
    </div>
  )
}

export default function RevueView({ r, courante }: { r: Revue; courante: string }) {
  const [notes, setNotes] = useState(r.notes.notes ?? '')
  const [decisions, setDecisions] = useState(r.notes.decisions ?? '')
  const [etat, setEtat] = useState('')
  const [enCours, demarrer] = useTransition()
  const lien = (s: string) => `/revue?s=${s}`
  const closers = r.membres.filter(m => m.role === 'closer').sort((a, b) => b.cash - a.cash)
  const setters = r.membres.filter(m => m.role === 'setter').sort((a, b) => b.cash - a.cash)

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-5 py-8 sm:px-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-semibold tracking-tight text-gray-900">Revue de la semaine</h1>
          <p className="text-[14px] text-gray-500">Du {dateC(r.semaine)} au {dateC(r.fin)}{r.enCours ? ' · semaine en cours, chiffres partiels' : ''} · comparé à la semaine précédente, à l&apos;objectif et aux 8 dernières semaines.</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Link href={lien(plus(r.semaine, -7))} className="rounded-full bg-white p-2 shadow-sm ring-1 ring-black/[0.06]" aria-label="Semaine précédente"><ChevronLeft className="h-4 w-4" /></Link>
          {r.semaine !== plus(courante, -7) && <Link href={lien(plus(courante, -7))} className="rounded-full bg-white px-3.5 py-1.5 text-[13px] font-medium shadow-sm ring-1 ring-black/[0.06]">Dernière semaine</Link>}
          {r.semaine !== courante && <Link href={lien(courante)} className="rounded-full bg-white px-3.5 py-1.5 text-[13px] font-medium shadow-sm ring-1 ring-black/[0.06]">En cours</Link>}
          {r.semaine < courante && <Link href={lien(plus(r.semaine, 7))} className="rounded-full bg-white p-2 shadow-sm ring-1 ring-black/[0.06]" aria-label="Semaine suivante"><ChevronRight className="h-4 w-4" /></Link>}
        </div>
      </div>

      {/* Ce qui a monté / baissé */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {[{ titre: 'Ce qui a monté', liste: r.hausses, Icone: TrendingUp, ton: 'text-emerald-700 bg-emerald-50' }, { titre: 'Ce qui a baissé', liste: r.baisses, Icone: TrendingDown, ton: 'text-rose-700 bg-rose-50' }].map(({ titre, liste, Icone, ton }) => (
          <section key={titre} className={cn(carte, 'p-6')}>
            <h2 className="mb-4 flex items-center gap-2 text-[17px] font-semibold text-gray-900"><span className={cn('rounded-full p-1.5', ton)}><Icone className="h-4 w-4" /></span>{titre}</h2>
            {liste.length ? (
              <ul className="space-y-3">{liste.map(m => <li key={m.titre}><p className="text-[14.5px] font-semibold text-gray-900">{m.titre}</p><p className="text-[13px] text-gray-500">{m.texte}</p></li>)}</ul>
            ) : <p className="text-[13.5px] text-gray-400">Rien de marquant face aux 4 semaines d&apos;avant.</p>}
          </section>
        ))}
      </div>

      {/* Chiffres clés */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {r.chiffres.map(c => <Tuile key={c.cle} c={c} />)}
      </div>

      {/* L'équipe dans la semaine */}
      <section className={cn(carte, 'p-6 sm:p-8')}>
        <h2 className="mb-1 text-[22px] font-semibold tracking-tight text-gray-900">L&apos;équipe cette semaine</h2>
        <p className="mb-5 text-[13px] text-gray-500">Cash généré par chaque fille face à son objectif de la semaine.</p>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          {[{ titre: 'Closers', liste: closers }, { titre: 'Setters', liste: setters }].map(({ titre, liste }) => (
            <div key={titre}>
              <h3 className="mb-3 text-[14px] font-semibold text-gray-900">{titre}</h3>
              <div className="space-y-3">
                {liste.map(m => {
                  const p = m.objectif ? m.cash / m.objectif : null
                  return (
                    <Link key={m.id} href={`/${m.role}?u=${m.id}`} className="block">
                      <div className="flex items-baseline justify-between text-[13.5px]">
                        <span className="font-medium text-gray-900">{prenom(m.nom)}</span>
                        <span className="tabular-nums text-gray-500"><b className="font-semibold text-gray-900">{fmt(m.cash, 'argent')}</b>{m.objectif ? ` / ${fmt(m.objectif, 'argent')}` : ''} · {m.role === 'closer' ? `${m.ventes} vente${m.ventes > 1 ? 's' : ''}` : `${m.rdv} RDV`}</span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-gray-100"><div className={cn('h-1.5 rounded-full', p === null ? 'bg-gray-300' : p >= 1 ? 'bg-emerald-500' : p >= 0.6 ? 'bg-violet-500' : 'bg-rose-400')} style={{ width: `${p === null ? 0 : Math.min(100, p * 100)}%` }} /></div>
                    </Link>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Notes et décisions */}
      <section className={cn(carte, 'p-6 sm:p-8')}>
        <h2 className="mb-1 text-[22px] font-semibold tracking-tight text-gray-900">Notes et décisions</h2>
        <p className="mb-5 text-[13px] text-gray-500">Ce que vous retenez de la semaine et ce que vous décidez pour la suivante. Les décisions reviennent en haut de la revue de la semaine prochaine.</p>
        {r.decisionsPrecedentes && (
          <div className="mb-5 rounded-[14px] bg-violet-50/60 p-4">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-violet-700">Décisions de la semaine d&apos;avant</p>
            <p className="mt-1 whitespace-pre-line text-[14px] text-gray-800">{r.decisionsPrecedentes}</p>
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="block"><span className="text-[12.5px] font-medium text-gray-600">Ce qu&apos;on retient</span>
            <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={5} placeholder="Ex. Belle semaine de closing, mais le show a baissé après le webi de mardi."
              className="mt-1 w-full resize-y rounded-[12px] bg-gray-50 px-3.5 py-2.5 text-[14px] ring-1 ring-black/[0.06] outline-none focus:ring-2 focus:ring-violet-500" /></label>
          <label className="block"><span className="text-[12.5px] font-medium text-gray-600">Décisions pour la semaine prochaine</span>
            <textarea value={decisions} onChange={e => setDecisions(e.target.value)} rows={5} placeholder="Ex. Confirmations par texto la veille de chaque RDV."
              className="mt-1 w-full resize-y rounded-[12px] bg-gray-50 px-3.5 py-2.5 text-[14px] ring-1 ring-black/[0.06] outline-none focus:ring-2 focus:ring-violet-500" /></label>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <button disabled={enCours} onClick={() => demarrer(async () => { try { await enregistrerRevue(r.semaine, notes, decisions); setEtat('Enregistré') } catch (e) { setEtat((e as Error).message) } })}
            className="rounded-full bg-gray-900 px-5 py-2 text-[13.5px] font-medium text-white disabled:opacity-50">Enregistrer</button>
          {etat && <span className="text-[13px] text-gray-500">{etat}</span>}
        </div>
      </section>
    </div>
  )
}
