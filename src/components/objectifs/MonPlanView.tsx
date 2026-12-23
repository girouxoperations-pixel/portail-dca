// « Mon plan » : la to-do précise de la journée et de la semaine, calculée pour atteindre l'objectif.
import { CalendarClock, Phone, RotateCcw, Wallet, CheckCircle2, Lightbulb, MessageCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { MonPlan, Priorite } from '@/lib/monPlan'
import MesEngagements from './MesEngagements'

const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const n = (x: number) => (x % 1 ? x.toLocaleString('fr-CA', { maximumFractionDigits: 1 }) : String(x))
const ICONES: Record<Priorite['type'], typeof Phone> = { rdv: CalendarClock, followup: Phone, recurrent: Wallet, noshow: RotateCcw, confirmation: MessageCircle }

// Étapes de la journée : midi, 15 h et 18 h (40 %, 70 %, 100 % de la cible)
const PALIERS = [{ h: 12, f: 0.4, l: 'midi' }, { h: 15, f: 0.7, l: '15 h' }, { h: 18, f: 1, l: '18 h' }]

function Etape({ label, cible, reel, heure }: { label: string; cible: number; reel: number; heure: number }) {
  const fait = cible > 0 && reel >= cible
  const prochain = PALIERS.find(p => heure < p.h) ?? PALIERS[2]
  const attenduMaintenant = cible * Math.min(1, Math.max(0, (heure - 9) / 9))
  const enRetard = cible > 0 && !fait && heure >= 10 && reel < attenduMaintenant * 0.85
  return (
    <div className="rounded-[16px] bg-gray-50 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[13px] font-medium text-gray-600">{label}</p>
        {fait && <CheckCircle2 size={16} className="text-[#34c759]" />}
      </div>
      <p className="mt-1 text-[30px] leading-none font-semibold tabular-nums text-gray-900">{n(reel)}<span className="text-[18px] text-gray-400"> / {cible ? n(cible) : '—'}</span></p>
      {cible > 0 && (
        <>
          <div className="relative mt-3 h-2 rounded-full bg-black/[0.06]">
            <div className={cn('absolute inset-y-0 left-0 rounded-full', fait ? 'bg-[#34c759]' : enRetard ? 'bg-[#ff9500]' : 'bg-violet-600')} style={{ width: `${Math.min(100, (reel / cible) * 100)}%` }} />
            {PALIERS.slice(0, 2).map(p => <div key={p.h} className="absolute -top-1 -bottom-1 w-[2px] rounded bg-gray-900/25" style={{ left: `${p.f * 100}%` }} />)}
          </div>
          <p className={cn('mt-2 text-[12px]', fait ? 'text-[#248a3d] font-medium' : enRetard ? 'text-[#b25000] font-medium' : 'text-gray-500')}>
            {fait ? 'Fait ✓' : heure >= 18 ? `Il manquait ${n(Math.ceil(cible - reel))}` : `Vise ${n(Math.ceil(cible * prochain.f))} avant ${prochain.l}`}
          </p>
        </>
      )}
    </div>
  )
}

export default function MonPlanView({ plan }: { plan: MonPlan }) {
  const closer = plan.role === 'closer'
  return (
    <section className={cn(carte, 'p-6 sm:p-8 space-y-7')}>
      <div>
        <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">Mon plan</h2>
        <p className="text-[13px] text-gray-500">{plan.source}</p>
      </div>

      {/* Aujourd'hui, étape par étape */}
      <div>
        <p className="mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-gray-400">Aujourd&apos;hui</p>
        <div className={cn('grid gap-3', plan.etapes.length >= 4 ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-1 sm:grid-cols-3')}>
          {plan.etapes.map(e => <Etape key={e.cle} label={e.label} cible={e.cible} reel={e.reel} heure={plan.heure} />)}
        </div>
        <p className="mt-2 text-[11.5px] text-gray-400">Repères de la journée : 40 % à midi, 70 % à 15 h, 100 % à 18 h. Les chiffres se mettent à jour tout seuls toutes les 15 minutes.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* À faire */}
        <div>
          <p className="mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-gray-400">À faire en priorité</p>
          {plan.priorites.length === 0 ? (
            <p className="rounded-[14px] bg-gray-50 px-4 py-3 text-[13px] text-gray-500">Rien en retard. Concentre-toi sur ton plan d&apos;activité. ✨</p>
          ) : (
            <ul className="space-y-2">
              {plan.priorites.slice(0, 10).map((p, i) => {
                const Icone = ICONES[p.type]
                return (
                  <li key={i} className={cn('flex gap-3 rounded-[14px] px-4 py-3', p.urgent ? 'bg-[#ff9500]/10' : 'bg-gray-50')}>
                    <Icone size={16} className={cn('mt-0.5 shrink-0', p.urgent ? 'text-[#b25000]' : 'text-gray-500')} />
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-medium text-gray-900">{p.titre}</p>
                      <p className="text-[12px] text-gray-500">{p.detail}</p>
                    </div>
                  </li>
                )
              })}
              {plan.priorites.length > 10 && <li className="px-1 text-[12px] text-gray-500">+ {plan.priorites.length - 10} autres</li>}
            </ul>
          )}
        </div>

        {/* RDV du jour */}
        <div>
          <p className="mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-gray-400">{closer ? 'Mes RDV aujourd’hui' : 'Les RDV de mes prospects aujourd’hui'}</p>
          {plan.rdvDuJour.length === 0 ? (
            <p className="rounded-[14px] bg-gray-50 px-4 py-3 text-[13px] text-gray-500">Aucun RDV à l&apos;agenda aujourd&apos;hui.</p>
          ) : (
            <ul className="divide-y divide-black/[0.05] rounded-[14px] bg-gray-50 px-4">
              {plan.rdvDuJour.map((r, i) => (
                <li key={i} className="flex items-center gap-3 py-2.5 text-[13px]">
                  <span className="w-16 shrink-0 whitespace-nowrap font-semibold tabular-nums text-gray-900">{r.heure}</span>
                  <span className="min-w-0 flex-1 truncate text-gray-800">{r.prospect}</span>
                  {r.avec && <span className="shrink-0 text-[12px] text-gray-500">{closer ? `set par ${r.avec}` : `avec ${r.avec}`}</span>}
                  {r.statut === 'noshow' && <span className="shrink-0 rounded-full bg-[#ff3b30]/10 px-2 py-0.5 text-[11px] font-medium text-[#c93400]">no-show</span>}
                  {r.statut === 'showed' && <span className="shrink-0 rounded-full bg-[#34c759]/12 px-2 py-0.5 text-[11px] font-medium text-[#248a3d]">présente</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* La semaine */}
      <div>
        <p className="mb-3 text-[12px] font-semibold uppercase tracking-[0.08em] text-gray-400">Ma semaine · {closer ? 'ventes à fermer' : 'ventes à setter'} par jour</p>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {plan.semaine.map(j => (
            <div key={j.date} className={cn('rounded-[14px] px-3 py-3 text-center', j.etat === 'aujourdhui' ? 'bg-gray-900 text-white' : 'bg-gray-50')}>
              <p className={cn('text-[12px]', j.etat === 'aujourdhui' ? 'text-white/60' : 'text-gray-500')}>{j.label}</p>
              <p className="mt-1 text-[22px] font-semibold leading-none tabular-nums">{j.etat === 'avenir' ? n(Math.round(j.cible * 10) / 10) : j.reel}</p>
              <p className={cn('mt-1 text-[11px]', j.etat === 'aujourdhui' ? 'text-white/60' : 'text-gray-400')}>
                {j.etat === 'passe' ? 'fait' : j.etat === 'aujourdhui' ? `fait · viser ${n(Math.round(j.cible * 10) / 10)}` : 'à viser'}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11.5px] text-gray-400">Ce qui manque est réparti automatiquement sur les jours qui restent : si une journée est moins bonne, les suivantes s&apos;ajustent.</p>
      </div>

      {plan.engagements && <MesEngagements id={plan.engagements.id} semaine={plan.engagements.semaine} liste={plan.engagements.liste} />}

      {/* Le levier */}
      {plan.levier && (
        <div className="flex gap-3 rounded-[16px] bg-violet-50 px-5 py-4">
          <Lightbulb size={18} className="mt-0.5 shrink-0 text-violet-700" />
          <p className="text-[14px] leading-relaxed text-gray-800"><span className="font-semibold">Mon levier cette semaine · </span>{plan.levier}</p>
        </div>
      )}
    </section>
  )
}
