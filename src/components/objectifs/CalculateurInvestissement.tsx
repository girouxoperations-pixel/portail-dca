'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { enregistrerPlanInvestissement } from '@/app/(portal)/objectifs/actions'

// Calculateur d'investissement : montant de départ + montant chaque mois, à 10 % par année, composé chaque mois.

const TAUX = 0.10
const argent = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(Math.round(n))
const court = (n: number) => n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString('fr-CA', { maximumFractionDigits: 1 })} M$` : n >= 1000 ? `${Math.round(n / 1000)} k$` : `${Math.round(n)} $`

export interface PlanInvestissement { initial: number; mensuel: number; annees: number }

export function projeter(p: PlanInvestissement) {
  const tm = Math.pow(1 + TAUX, 1 / 12) - 1   // taux mensuel équivalent à 10 % par année
  const parAnnee: { annee: number; investi: number; valeur: number }[] = []
  let valeur = p.initial, investi = p.initial
  for (let m = 1; m <= p.annees * 12; m++) {
    valeur = valeur * (1 + tm) + p.mensuel
    investi += p.mensuel
    if (m % 12 === 0) parAnnee.push({ annee: m / 12, investi, valeur })
  }
  return { valeur, investi, interets: valeur - investi, parAnnee }
}

function Champ({ label, valeur, onChange, unite, max }: { label: string; valeur: number; onChange: (n: number) => void; unite: string; max?: number }) {
  return (
    <label className="block">
      <span className="text-[12px] text-gray-500">{label}</span>
      <div className="mt-1 flex items-center rounded-[12px] bg-gray-50 ring-1 ring-black/[0.06] focus-within:ring-2 focus-within:ring-violet-500">
        <input
          type="number" min={0} max={max} inputMode="decimal" value={valeur || ''} placeholder="0"
          onChange={e => onChange(Math.max(0, Math.min(max ?? Infinity, Number(e.target.value) || 0)))}
          className="w-full bg-transparent px-3.5 py-2.5 text-[17px] font-semibold tabular-nums outline-none"
        />
        <span className="shrink-0 whitespace-nowrap pr-3.5 text-[13px] text-gray-400">{unite}</span>
      </div>
    </label>
  )
}

export default function CalculateurInvestissement({ plan, peutModifier, paieMois }: {
  plan: PlanInvestissement | null
  peutModifier: boolean
  paieMois: number
}) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [sauve, setSauve] = useState(false)
  const [p, setP] = useState<PlanInvestissement>(plan ?? { initial: 0, mensuel: 500, annees: 10 })
  const modifie = !plan || p.initial !== plan.initial || p.mensuel !== plan.mensuel || p.annees !== plan.annees

  const res = useMemo(() => projeter(p), [p])
  const max = Math.max(1, ...res.parAnnee.map(a => a.valeur))
  const pctInterets = res.valeur ? Math.round((res.interets / res.valeur) * 100) : 0
  const partPaie = paieMois > 0 && p.mensuel > 0 ? Math.round((p.mensuel / paieMois) * 100) : null

  // Années pour atteindre 100 k$ et 1 M$ (au même rythme, jusqu'à 60 ans)
  const jalons = useMemo(() => {
    const long = projeter({ ...p, annees: 60 }).parAnnee
    return [100_000, 500_000, 1_000_000].map(c => ({ c, an: long.find(a => a.valeur >= c)?.annee ?? null }))
  }, [p])

  const enregistrer = () => demarrer(async () => {
    await enregistrerPlanInvestissement(p.initial, p.mensuel, p.annees)
    setSauve(true); setTimeout(() => setSauve(false), 2500)
    router.refresh()
  })

  // Si on avait seulement mis l'argent de côté sans l'investir
  const pasInvesti = res.investi

  return (
    <section className="rounded-[22px] bg-white p-6 sm:p-8 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">Fais travailler ton argent</h2>
          <p className="text-[13px] text-gray-500">Combien tu veux investir, et ce que ça devient à 10 % par année.</p>
        </div>
        {plan && !modifie && <span className="text-[12px] font-medium text-[#248a3d]">✓ C&apos;est ton plan enregistré</span>}
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-8">
        {/* Entrées */}
        <div className="space-y-4">
          <Champ label="Montant de départ" valeur={p.initial} onChange={n => setP({ ...p, initial: n })} unite="$" />
          <Champ label="J'investis chaque mois" valeur={p.mensuel} onChange={n => setP({ ...p, mensuel: n })} unite="$ / mois" />
          {paieMois > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {[10, 20, 30].map(pc => (
                <button key={pc} type="button" onClick={() => setP({ ...p, mensuel: Math.round(paieMois * pc / 100) })}
                  className="rounded-full bg-gray-50 px-3 py-1 text-[12px] font-medium text-gray-700 ring-1 ring-black/[0.06] hover:bg-gray-100">
                  {pc} % de ma paie du mois
                </button>
              ))}
            </div>
          )}
          <div>
            <div className="flex items-baseline justify-between">
              <span className="text-[12px] text-gray-500">Je le garde pendant</span>
              <span className="text-[17px] font-semibold tabular-nums text-gray-900">{p.annees} an{p.annees > 1 ? 's' : ''}</span>
            </div>
            <input type="range" min={1} max={40} value={p.annees} onChange={e => setP({ ...p, annees: Number(e.target.value) })}
              className="mt-2 w-full accent-violet-600" />
            <div className="flex justify-between text-[11px] text-gray-400"><span>1 an</span><span>40 ans</span></div>
          </div>
          {partPaie !== null && (
            <p className="text-[12.5px] text-gray-500">C&apos;est environ <span className="font-semibold text-gray-900">{partPaie} %</span> de ta paie de ce mois-ci.</p>
          )}
          {peutModifier && (
            <button onClick={enregistrer} disabled={enCours || !modifie}
              className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-5 py-2 text-[14px] font-medium text-white hover:bg-violet-700 disabled:opacity-50">
              <Check size={15} /> {enCours ? 'Enregistrement…' : sauve ? 'Enregistré' : 'Enregistrer mon plan'}
            </button>
          )}
        </div>

        {/* Résultat */}
        <div>
          <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-gray-500">Dans {p.annees} an{p.annees > 1 ? 's' : ''}, tu auras</p>
          <p className="mt-1 text-[44px] sm:text-[52px] leading-none font-semibold tracking-[-0.03em] tabular-nums text-gray-900">{argent(res.valeur)}</p>
          <div className="mt-4 grid grid-cols-2 gap-3 max-w-md">
            <div className="rounded-[14px] bg-gray-50 px-4 py-3">
              <p className="text-[12px] text-gray-500">Ce que tu as mis</p>
              <p className="text-[19px] font-semibold tabular-nums text-gray-900">{argent(res.investi)}</p>
            </div>
            <div className="rounded-[14px] bg-[#34c759]/10 px-4 py-3">
              <p className="text-[12px] text-[#248a3d]">Gagné en intérêts</p>
              <p className="text-[19px] font-semibold tabular-nums text-[#248a3d]">+{argent(res.interets)}</p>
            </div>
          </div>
          {res.interets > 0 && (
            <p className="mt-3 text-[13px] text-gray-600">
              {pctInterets} % de ce montant, c&apos;est ton argent qui a travaillé pour toi. Laissé dans un compte sans intérêt, tu aurais {argent(pasInvesti)}.
            </p>
          )}

          {/* Graphique par année */}
          {res.parAnnee.length > 0 && (
            <div className="mt-6">
              <div className="flex h-44 items-end gap-[3px]">
                {res.parAnnee.map(a => (
                  <div key={a.annee} className="group relative flex-1 flex flex-col justify-end h-full" title={`Année ${a.annee} : ${argent(a.valeur)} (dont ${argent(a.valeur - a.investi)} d'intérêts)`}>
                    <div className="w-full rounded-t-[3px] bg-[#34c759]" style={{ height: `${((a.valeur - a.investi) / max) * 100}%` }} />
                    <div className={cn('w-full bg-violet-600', a.valeur - a.investi < 1 && 'rounded-t-[3px]')} style={{ height: `${(a.investi / max) * 100}%` }} />
                  </div>
                ))}
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] text-gray-400 tabular-nums">
                <span>An 1</span>
                {res.parAnnee.length > 2 && <span>An {Math.ceil(res.parAnnee.length / 2)}</span>}
                <span>An {res.parAnnee.length}</span>
              </div>
              <div className="mt-2 flex items-center gap-4 text-[11.5px] text-gray-500">
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-violet-600" /> Ce que tu as mis</span>
                <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#34c759]" /> Intérêts</span>
              </div>
            </div>
          )}

          {(p.initial > 0 || p.mensuel > 0) && (
            <div className="mt-5 flex flex-wrap gap-2">
              {jalons.map(j => (
                <span key={j.c} className="rounded-full bg-gray-50 px-3 py-1.5 text-[12.5px] text-gray-600 ring-1 ring-black/[0.05]">
                  {court(j.c)} : <span className="font-semibold text-gray-900">{j.an ? `dans ${j.an} an${j.an > 1 ? 's' : ''}` : 'plus de 60 ans'}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
      <p className="mt-6 text-[11.5px] text-gray-400">Projection à un rendement fixe de 10 % par année, composé chaque mois, avant impôts et frais. Les vrais rendements varient d&apos;une année à l&apos;autre. Ce n&apos;est pas un conseil financier.</p>
    </section>
  )
}
