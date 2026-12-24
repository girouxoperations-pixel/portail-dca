'use client'

// « Mes chiffres » : l'entonnoir de la période, des comparaisons justes et le calendrier du mois.
import { useState } from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { MesChiffres, PeriodeChiffres } from '@/lib/mesChiffres'

const carte = 'rounded-[22px] bg-white p-6 sm:p-8 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const argent = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(n)
const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)} %`)
const NOMS: Record<PeriodeChiffres, string> = { semaine: 'Semaine', mois: 'Mois', trimestre: 'Trimestre', annee: 'Année' }
const JOURS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

function Ecart({ v, p, libelle }: { v: number; p: number; libelle: string }) {
  if (!p) return <span className="text-[12px] text-gray-400">rien {libelle}</span>
  const d = (v - p) / p
  return <span className={cn('text-[12px] tabular-nums', d >= 0 ? 'text-emerald-700' : 'text-rose-600')}>{d >= 0 ? '▲' : '▼'} {Math.abs(Math.round(d * 100))} % vs {libelle}</span>
}

export default function MesChiffresView({ c, base, toi = true }: { c: MesChiffres; base: string; toi?: boolean }) {
  const [p, setP] = useState<PeriodeChiffres>('mois')
  const b = c.blocs.find(x => x.periode === p)!
  const pObj = b.objectif > 0 ? b.cash / b.objectif : null
  const rythme = b.objectif > 0 && b.ecoules > 0 ? (b.objectif * b.ecoules) / b.jours : 0

  return (
    <section className={carte}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">{toi ? 'Mes chiffres' : 'Ses chiffres'}</h2>
          <p className="text-[13px] text-gray-500"><span className="capitalize">{b.libelle}</span>{b.ecoules < b.jours ? ` · jour ${b.ecoules} sur ${b.jours}` : ''}</p>
        </div>
        <div className="flex rounded-full bg-gray-100 p-1">
          {(Object.keys(NOMS) as PeriodeChiffres[]).map(k => (
            <button key={k} onClick={() => setP(k)} className={cn('rounded-full px-3.5 py-1.5 text-[13px] font-medium transition', p === k ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>{NOMS[k]}</button>
          ))}
        </div>
      </div>

      {/* Cash et objectif */}
      <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <p className="text-[12.5px] text-gray-500">Cash généré</p>
          <p className="text-[40px] font-semibold leading-none tracking-tight tabular-nums text-gray-900">{argent(b.cash)}</p>
          <div className="mt-1.5 flex flex-wrap gap-x-3"><Ecart v={b.cash} p={b.cashPrec} libelle={b.libellePrec} /></div>
        </div>
        {b.objectif > 0 && (
          <div className="sm:w-72">
            <div className="flex justify-between text-[12.5px]"><span className="text-gray-500">Objectif {argent(b.objectif)}</span><span className="font-semibold tabular-nums text-gray-900">{pct(pObj)}</span></div>
            <div className="relative mt-1.5 h-2.5 rounded-full bg-gray-100">
              <div className={cn('h-2.5 rounded-full', (pObj ?? 0) >= 1 ? 'bg-emerald-500' : b.cash >= rythme ? 'bg-violet-500' : 'bg-amber-500')} style={{ width: `${Math.min(100, (pObj ?? 0) * 100)}%` }} />
              {b.ecoules < b.jours && <div className="absolute top-[-3px] h-4 w-0.5 rounded bg-gray-400" style={{ left: `${(b.ecoules / b.jours) * 100}%` }} title="Où tu devrais être aujourd'hui" />}
            </div>
            <p className="mt-1 text-[11.5px] text-gray-500">{b.ecoules < b.jours ? (b.cash >= rythme ? `En avance sur le rythme (${argent(rythme)} attendus à ce jour)` : `${argent(rythme - b.cash)} sous le rythme d'aujourd'hui`) : (pObj ?? 0) >= 1 ? 'Objectif atteint' : `Il a manqué ${argent(b.objectif - b.cash)}`}</p>
          </div>
        )}
      </div>

      {/* Entonnoir */}
      <div className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-[18px] bg-gray-100 sm:grid-cols-4">
        {b.etapes.map((e, i) => (
          <div key={e.cle} className="relative bg-white p-4">
            {i > 0 && <ChevronRight className="absolute -left-2.5 top-6 hidden h-5 w-5 rounded-full bg-white text-gray-300 sm:block" />}
            <p className="text-[12.5px] text-gray-500">{e.label}</p>
            <p className="text-[28px] font-semibold tabular-nums text-gray-900">{e.valeur.toLocaleString('fr-CA')}</p>
            {e.taux && (
              <div className="mt-1.5 space-y-0.5 text-[11.5px] tabular-nums">
                <p className="font-semibold text-gray-900">{pct(e.taux.v)} <span className="font-normal text-gray-500">{e.taux.label.toLowerCase()}</span></p>
                <p className="text-gray-500">{toi ? 'ta' : 'sa'} moyenne {pct(e.taux.moi)} · équipe {pct(e.taux.equipe)}</p>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-gray-500">
        <span>{b.ventes} vente{b.ventes > 1 ? 's' : ''} · <Ecart v={b.ventes} p={b.ventesPrec} libelle={b.libellePrec} /></span>
        {b.autres.map(a => <span key={a.label}>{a.label} : <b className="font-semibold text-gray-900">{a.valeur}</b></span>)}
        <span className="text-gray-400">Moyennes sur les 90 derniers jours. Ventes et cash : tes vraies ventes.</span>
      </div>

      {/* Calendrier du mois */}
      <div className="mt-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[15px] font-semibold text-gray-900">Le mois, jour par jour</p>
          <div className="flex items-center gap-3 text-[11.5px] text-gray-500">
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[3px] bg-emerald-500" /> Objectif atteint</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[3px] bg-rose-200" /> Pas atteint</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[3px] bg-gray-200" /> Activité sans objectif</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-[3px] bg-gray-100" /> Rien</span>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {JOURS.map((j, i) => <p key={i} className="text-center text-[11px] text-gray-400">{j}</p>)}
          {Array.from({ length: (new Date(c.calendrier.jours[0].date + 'T00:00:00Z').getUTCDay() + 6) % 7 }).map((_, i) => <span key={'v' + i} />)}
          {c.calendrier.jours.map(j => {
            const fond = j.statut === 'atteint' ? 'bg-emerald-500 text-white' : j.statut === 'manque' ? 'bg-rose-100 text-rose-800' : j.statut === 'actif' ? 'bg-gray-200 text-gray-700' : j.statut === 'futur' ? 'bg-white text-gray-300 ring-1 ring-gray-100' : 'bg-gray-100 text-gray-400'
            return j.statut === 'futur'
              ? <span key={j.date} className={cn('flex aspect-square items-center justify-center rounded-[10px] text-[12px] sm:aspect-auto sm:h-12', fond)}>{Number(j.date.slice(8, 10))}</span>
              : (
                <Link key={j.date} href={`${base}?d=${j.date}`} title={j.resume} className={cn('relative flex aspect-square flex-col items-center justify-center rounded-[10px] text-[12px] font-medium transition hover:ring-2 hover:ring-violet-400 sm:aspect-auto sm:h-12', fond)}>
                  {Number(j.date.slice(8, 10))}
                  {!j.confirme && j.statut !== 'vide' && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-500" title="Pas encore confirmée" />}
                </Link>
              )
          })}
        </div>
        <p className="mt-2 text-[11.5px] text-gray-400">Clique sur un jour pour voir ses chiffres et les corriger. Le point orange : journée pas encore confirmée.</p>
      </div>
    </section>
  )
}
