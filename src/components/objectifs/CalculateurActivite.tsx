'use client'

import { useMemo, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import type { Ratios } from './ObjectifsView'

// Calculateur : combien d'activité il faut pour atteindre X ventes par semaine,
// à partir des vrais ratios de la fille (90 derniers jours). Les ratios sont modifiables
// pour simuler « et si je m'améliorais à telle étape ? ».

interface Etape { cle: string; label: string; unite: string }

const SETTER: Etape[] = [
  { cle: 'appels',   label: 'Appels',              unite: 'appels' },
  { cle: 'contacts', label: 'Contacts',            unite: 'contacts' },
  { cle: 'rdv',      label: 'Rendez-vous bookés',  unite: 'RDV' },
  { cle: 'shows',    label: 'Shows',               unite: 'shows' },
  { cle: 'deals',    label: 'Ventes',              unite: 'ventes' },
]
const CLOSER: Etape[] = [
  { cle: 'rdv',    label: 'Rendez-vous à l’agenda', unite: 'RDV' },
  { cle: 'shows',  label: 'Shows',                  unite: 'shows' },
  { cle: 'pitchs', label: 'Pitchs',                 unite: 'pitchs' },
  { cle: 'deals',  label: 'Ventes fermées',         unite: 'ventes' },
]

const arrondi1 = (n: number) => Math.round(n * 10) / 10
const fmt = (n: number) => new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 1 }).format(n)
const argent = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(n)

export default function CalculateurActivite({ ratios, objectifVentesSemaine, objectifCashSemaine }: {
  ratios: Ratios
  objectifVentesSemaine: number
  objectifCashSemaine: number
}) {
  const etapes = ratios.role === 'setter' ? SETTER : CLOSER
  const totaux = ratios as unknown as Record<string, number>

  // Ratio réel entre chaque étape : combien de l'étape du haut pour 1 de l'étape suivante
  const ratiosReels = useMemo(() => etapes.slice(0, -1).map((e, i) => {
    const haut = totaux[e.cle], bas = totaux[etapes[i + 1].cle]
    if (!haut || !bas) return 0
    return arrondi1(Math.max(1, haut / bas))
  }), [etapes, totaux])

  const [taux, setTaux] = useState<number[]>(ratiosReels)
  const [cibleVentes, setCibleVentes] = useState<number>(Math.max(1, Math.round(objectifVentesSemaine)) || 5)
  const [jours, setJours] = useState<number>(5)
  const [modeCash, setModeCash] = useState(ratios.role === 'closer' && objectifCashSemaine > 0 && ratios.cashParDeal > 0)
  const [cibleCash, setCibleCash] = useState<number>(Math.round(objectifCashSemaine) || 10000)

  const ventes = modeCash && ratios.cashParDeal > 0 ? cibleCash / ratios.cashParDeal : cibleVentes

  // Du bas (ventes) vers le haut
  const besoin: number[] = []
  besoin[etapes.length - 1] = ventes
  for (let i = etapes.length - 2; i >= 0; i--) besoin[i] = besoin[i + 1] * (taux[i] || 0)

  const pasDeDonnees = ratiosReels.every(r => !r)

  return (
    <section className="rounded-[22px] bg-white p-6 sm:p-8 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">Calculateur d&apos;activité</h2>
          <p className="text-[13px] text-gray-500">
            Ce qu&apos;il te faut chaque semaine, selon tes vrais chiffres des 90 derniers jours ({ratios.jours} journées entrées).
          </p>
        </div>
        <button onClick={() => setTaux(ratiosReels)} className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-full px-3 py-1.5 text-[12.5px] font-medium text-gray-600 hover:bg-black/[0.05]">
          <RotateCcw size={13} /> Revenir à mes vrais ratios
        </button>
      </div>

      {pasDeDonnees ? (
        <p className="mt-6 text-[14px] text-gray-500">Pas encore assez de stats entrées dans « Mon suivi » pour calculer tes ratios.</p>
      ) : (
        <>
          {/* Ce que je vise */}
          <div className="mt-6 flex flex-wrap items-end gap-4">
            {ratios.role === 'closer' && ratios.cashParDeal > 0 && (
              <div className="flex rounded-full bg-gray-100 p-1 text-[13px] font-medium">
                <button onClick={() => setModeCash(false)} className={`rounded-full px-3 py-1 ${!modeCash ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500'}`}>En ventes</button>
                <button onClick={() => setModeCash(true)} className={`rounded-full px-3 py-1 ${modeCash ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500'}`}>En cash</button>
              </div>
            )}
            <label className="block">
              <span className="text-[12px] text-gray-500">{modeCash ? 'Cash visé par semaine' : 'Ventes visées par semaine'}</span>
              <div className="mt-1 flex items-center rounded-[10px] bg-gray-50 ring-1 ring-black/[0.06] focus-within:ring-2 focus-within:ring-violet-500">
                <input type="number" min={0} value={modeCash ? cibleCash : cibleVentes}
                  onChange={e => modeCash ? setCibleCash(Number(e.target.value)) : setCibleVentes(Number(e.target.value))}
                  className="w-36 bg-transparent px-3 py-2 text-[17px] font-semibold tabular-nums outline-none" />
                {modeCash && <span className="pr-3 text-[13px] text-gray-400">$</span>}
              </div>
            </label>
            <label className="block">
              <span className="text-[12px] text-gray-500">Jours de travail par semaine</span>
              <div className="mt-1 rounded-[10px] bg-gray-50 ring-1 ring-black/[0.06] focus-within:ring-2 focus-within:ring-violet-500">
                <input type="number" min={1} max={7} value={jours} onChange={e => setJours(Math.min(7, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-24 bg-transparent px-3 py-2 text-[17px] font-semibold tabular-nums outline-none" />
              </div>
            </label>
            {modeCash && <p className="pb-2 text-[12.5px] text-gray-500">≈ {fmt(ventes)} ventes à {argent(ratios.cashParDeal)} collectés en moyenne par vente</p>}
          </div>

          {/* Entonnoir : une carte par étape, le ratio entre chaque */}
          <div className="mt-8 flex flex-col lg:flex-row lg:items-stretch">
            {etapes.map((e, i) => (
              <div key={e.cle} className="contents">
                <div className="flex-1 rounded-[16px] bg-gray-50 px-5 py-4 flex lg:flex-col items-center lg:items-start justify-between gap-2">
                  <div>
                    <p className="text-[13px] text-gray-500">{e.label}</p>
                    <p className="text-[28px] leading-tight font-semibold tracking-tight tabular-nums text-gray-900">{fmt(besoin[i])}</p>
                    <p className="text-[12px] text-gray-400">par semaine</p>
                  </div>
                  <div className="text-right lg:text-left">
                    <p className="text-[19px] font-semibold tabular-nums text-violet-600">{fmt(besoin[i] / jours)}</p>
                    <p className="text-[12px] text-gray-500">par jour</p>
                  </div>
                </div>
                {i < etapes.length - 1 && (
                  <div className="flex lg:flex-col items-center justify-center gap-1.5 py-2 lg:py-0 lg:px-2 text-[11.5px] text-gray-500 lg:w-[88px] lg:text-center">
                    <span className="text-gray-300 lg:hidden">↓</span>
                    <input type="number" min={1} step={0.1} value={taux[i] || ''}
                      onChange={ev => setTaux(t => t.map((x, k) => (k === i ? Number(ev.target.value) : x)))}
                      className="w-16 rounded-[8px] bg-white px-2 py-1 text-center text-[13px] font-semibold tabular-nums text-gray-900 ring-1 ring-black/[0.08] outline-none focus:ring-2 focus:ring-violet-500" />
                    <span className="leading-tight">{etapes[i].unite} pour 1 {etapes[i + 1].unite.replace(/s$/, '')}</span>
                    {taux[i] !== ratiosReels[i] && <span className="text-gray-400">réel : {fmt(ratiosReels[i])}</span>}
                    <span className="hidden lg:block text-gray-300">→</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
