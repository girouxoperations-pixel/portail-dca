'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { PlanSemaine } from '@/lib/planSemaine'

const argent = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(Math.round(n))
const dateCourte = (s: string) => new Intl.DateTimeFormat('fr-CA', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))

/** La semaine en une ligne d'équation : objectif − déjà encaissé − versements à recevoir = à aller chercher. */
export default function CartePlanSemaine({ plan, compact }: { plan: PlanSemaine; compact?: boolean }) {
  const [ouvert, setOuvert] = useState(false)
  if (!plan.objectif) {
    return <p className="text-[13px] text-gray-400">Aucun objectif de cash pour cette semaine.</p>
  }
  const atteint = plan.reste === 0
  const bloc = (label: string, val: string, sous?: string, accent?: string) => (
    <div className={cn('rounded-[14px] px-4 py-3', accent ?? 'bg-gray-50')}>
      <p className="text-[11.5px] text-gray-500">{label}</p>
      <p className="mt-0.5 text-[19px] font-semibold tabular-nums tracking-tight text-gray-900">{val}</p>
      {sous && <p className="text-[11px] text-gray-500">{sous}</p>}
    </div>
  )

  return (
    <div>
      <div className={cn('grid gap-2', compact ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4')}>
        {bloc('Objectif de la semaine', argent(plan.objectif))}
        {bloc('Déjà encaissé', argent(plan.encaisse), `${plan.dealsFaits} nouvelle${plan.dealsFaits > 1 ? 's' : ''} vente${plan.dealsFaits > 1 ? 's' : ''}`)}
        {bloc('Récurrents à recevoir', argent(plan.aRecevoir), `${plan.versements.filter(v => !v.recu).length} versement${plan.versements.filter(v => !v.recu).length > 1 ? 's' : ''} attendu${plan.versements.filter(v => !v.recu).length > 1 ? 's' : ''}`)}
        {bloc('À aller chercher', argent(plan.reste), 'en nouvelles ventes', atteint ? 'bg-[#34c759]/10' : 'bg-violet-50')}
      </div>

      <div className={cn('mt-3 rounded-[14px] px-4 py-3', atteint ? 'bg-[#34c759]/10' : 'bg-gray-900 text-white')}>
        {atteint ? (
          <p className="text-[14px] font-semibold text-[#248a3d]">Objectif de la semaine couvert 🎉 Tout ce qui rentre maintenant, c&apos;est du bonus.</p>
        ) : plan.dealsNecessaires !== null ? (
          <p className="text-[14px]">
            Il faut <span className="text-[20px] font-semibold tabular-nums">{plan.dealsNecessaires}</span> nouvelle{plan.dealsNecessaires > 1 ? 's' : ''} vente{plan.dealsNecessaires > 1 ? 's' : ''} cette semaine
            <span className="text-white/60"> · environ {argent(plan.cashParDeal)} encaissés par vente</span>
          </p>
        ) : (
          <p className="text-[14px]">Pas assez de ventes récentes pour estimer le cash par vente.</p>
        )}
      </div>

      {plan.versements.length > 0 && (
        <div className="mt-3">
          <button onClick={() => setOuvert(!ouvert)} className="inline-flex items-center gap-1 text-[12.5px] font-medium text-gray-600 hover:text-gray-900">
            <ChevronDown size={14} className={cn('transition-transform', ouvert && 'rotate-180')} />
            {ouvert ? 'Cacher' : 'Voir'} les versements de la semaine ({plan.versements.length})
          </button>
          {ouvert && (
            <ul className="mt-2 divide-y divide-black/[0.05] rounded-[12px] bg-gray-50 px-3">
              {plan.versements.map((v, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                  <span className="min-w-0 truncate text-gray-900">{v.client}</span>
                  <span className="shrink-0 text-gray-500">{dateCourte(v.date)}</span>
                  <span className={cn('shrink-0 w-24 text-right tabular-nums font-medium', v.recu ? 'text-[#248a3d]' : 'text-gray-900')}>{argent(v.montant)}{v.recu ? ' ✓' : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
