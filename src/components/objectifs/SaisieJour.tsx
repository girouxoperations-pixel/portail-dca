'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Zap } from 'lucide-react'
import { cn } from '@/lib/utils'
import { enregistrerMaJournee } from '@/app/(portal)/objectifs/actions'

// « Ma journée » : les chiffres du jour, déjà remplis automatiquement (GHL + Slack), que la fille complète ou corrige.

const CHAMPS = {
  closer: [
    { cle: 'scheduled_calls', label: 'RDV prévus', auto: true },
    { cle: 'show_calls',      label: 'Shows',      auto: true },
    { cle: 'pitch_calls',     label: 'Pitchs',     auto: false },
  ],
  setter: [
    { cle: 'attempts',      label: 'Appels',             auto: true },
    { cle: 'contacts',      label: 'Contacts',           auto: true },
    { cle: 'rdv_booked',    label: 'RDV bookés',         auto: true },
    { cle: 'confirmations', label: 'Confirmations webi', auto: true },
    { cle: 'showed',        label: 'Shows de mes RDV',   auto: true },
    { cle: 'rebook',        label: 'Rebooks',            auto: false },
  ],
} as const

export default function SaisieJour({ role, date, valeurs, closes }: {
  role: 'closer' | 'setter'
  date: string
  valeurs: Record<string, number>
  closes?: number
}) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [v, setV] = useState<Record<string, number>>(valeurs)
  const [etat, setEtat] = useState<'' | 'ok' | string>('')
  const modifie = CHAMPS[role].some(c => (v[c.cle] ?? 0) !== (valeurs[c.cle] ?? 0))
  const titre = new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'))

  const enregistrer = () => demarrer(async () => {
    try { await enregistrerMaJournee(date, v); setEtat('ok'); router.refresh() }
    catch (e) { setEtat(e instanceof Error ? e.message : 'Erreur') }
  })

  return (
    <section className="rounded-[22px] bg-white p-6 sm:p-8 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">Ma journée</h2>
          <p className="text-[13px] text-gray-500 first-letter:uppercase">
            {titre} · <Zap size={12} className="inline -mt-0.5 text-[#ff9500]" /> se remplit tout seul depuis GHL toutes les 15 minutes. Complète ce qui manque ou corrige au besoin.
          </p>
        </div>
        <button onClick={enregistrer} disabled={enCours || !modifie}
          className="inline-flex items-center gap-1.5 self-start rounded-full bg-violet-600 px-5 py-2 text-[14px] font-medium text-white hover:bg-violet-700 disabled:opacity-40">
          <Check size={15} /> {enCours ? 'Enregistrement…' : etat === 'ok' && !modifie ? 'Enregistré' : 'Enregistrer'}
        </button>
      </div>
      {etat && etat !== 'ok' && <p className="mt-2 text-[13px] text-red-600">{etat}</p>}

      <div className={cn('mt-5 grid gap-3', role === 'closer' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6')}>
        {CHAMPS[role].map(c => (
          <label key={c.cle} className="block">
            <span className="flex items-center gap-1 text-[12px] text-gray-500">{c.label}{c.auto ? <Zap size={11} className="text-[#ff9500]" /> : <span className="text-[10.5px] text-violet-600">à entrer</span>}</span>
            <input
              type="number" min={0} inputMode="numeric" value={v[c.cle] || ''} placeholder="0"
              onChange={e => { setEtat(''); setV(x => ({ ...x, [c.cle]: Number(e.target.value) || 0 })) }}
              className={cn('mt-1 w-full rounded-[12px] px-3 py-2.5 text-[20px] font-semibold tabular-nums outline-none ring-1 focus:ring-2 focus:ring-violet-500',
                c.auto ? 'bg-gray-50 ring-black/[0.06]' : 'bg-violet-50/60 ring-violet-200')}
            />
          </label>
        ))}
        {role === 'closer' && (
          <div>
            <span className="text-[12px] text-gray-500">Deals fermés</span>
            <p className="mt-1 rounded-[12px] bg-gray-50 px-3 py-2.5 text-[20px] font-semibold tabular-nums text-gray-900 ring-1 ring-black/[0.06]">{closes ?? 0}</p>
            <p className="mt-1 text-[11px] text-gray-400">Viennent de tes deals</p>
          </div>
        )}
      </div>
    </section>
  )
}
