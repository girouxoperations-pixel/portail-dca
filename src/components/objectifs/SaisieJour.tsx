'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Check, Zap, Minus, Plus, AlertCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { enregistrerMaJournee } from '@/app/(portal)/objectifs/actions'

// « Ma journée » : les chiffres du jour, déjà remplis automatiquement (GHL + Slack), que la fille complète ou corrige.

const CHAMPS = {
  closer: [
    { cle: 'scheduled_calls', label: 'RDV prévus', auto: true },
    { cle: 'show_calls',      label: 'Présents',   auto: true },
    { cle: 'pitch_calls',     label: 'Pitchés',    auto: false },
  ],
  setter: [
    { cle: 'attempts',      label: 'Appels',             auto: true },
    { cle: 'contacts',      label: 'Contacts',           auto: true },
    { cle: 'rdv_booked',    label: 'RDV bookés',         auto: true },
    { cle: 'confirmations', label: 'Confirmations webi', auto: true },
    { cle: 'showed',        label: 'Présents à mes RDV', auto: true },
    { cle: 'rebook',        label: 'Rebooks',            auto: false },
  ],
} as const

export default function SaisieJour({ role, date, valeurs, closes, confirme, rappel, base, ventesDuJour }: {
  role: 'closer' | 'setter'
  date: string
  valeurs: Record<string, number>
  closes?: number
  confirme?: boolean
  rappel?: { date: string; libelle: string } | null   // dernier jour travaillé pas encore confirmé
  base?: string
  ventesDuJour?: React.ReactNode   // « Mes ventes du jour », à vérifier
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
            {titre} · <Zap size={12} className="inline -mt-0.5 text-[#ff9500]" /> se remplit tout seul depuis GHL toutes les 15 minutes. Complète ce qui manque, vérifie tes ventes, puis confirme ta journée.
          </p>
        </div>
        <button onClick={enregistrer} disabled={enCours || (!modifie && (confirme || etat === 'ok'))}
          className="inline-flex shrink-0 items-center gap-1.5 self-start whitespace-nowrap rounded-full bg-violet-600 px-5 py-2 text-[14px] font-medium text-white hover:bg-violet-700 disabled:opacity-40">
          <Check size={15} /> {enCours ? 'Enregistrement…' : etat === 'ok' && !modifie ? 'Confirmée' : modifie ? 'Enregistrer' : confirme ? 'Confirmée' : 'Confirmer ma journée'}
        </button>
      </div>
      {etat && etat !== 'ok' && <p className="mt-2 text-[13px] text-red-600">{etat}</p>}
      {rappel && (
        <Link href={`${base ?? ''}?d=${rappel.date}`} className="mt-4 flex items-center gap-2 rounded-[14px] bg-amber-50 px-4 py-3 text-[13px] text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100">
          <AlertCircle size={16} className="shrink-0 text-amber-600" />
          <span><b className="font-semibold">{rappel.libelle} n&apos;est pas confirmée.</b> Jette un œil à tes chiffres et confirme-la →</span>
        </Link>
      )}

      <div className={cn('mt-5 grid gap-3', role === 'closer' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6')}>
        {CHAMPS[role].map(c => {
          const n = v[c.cle] ?? 0
          const changer = (x: number) => { setEtat(''); setV(o => ({ ...o, [c.cle]: Math.max(0, x) })) }
          return (
            <div key={c.cle} className={cn('rounded-[16px] p-3', c.auto ? 'bg-gray-50' : 'bg-violet-50/70 ring-1 ring-violet-200')}>
              <p className="flex items-center justify-between gap-1 text-[12px] text-gray-500">
                <span>{c.label}</span>
                {c.auto
                  ? <span className="inline-flex items-center gap-0.5 rounded-full bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#c76a00] ring-1 ring-black/[0.05]"><Zap size={9} />auto</span>
                  : <span className="rounded-full bg-white px-1.5 py-0.5 text-[10px] font-medium text-violet-700 ring-1 ring-violet-200">à entrer</span>}
              </p>
              <div className="mt-2 flex items-center justify-between gap-1">
                <button type="button" aria-label={`Moins ${c.label}`} onClick={() => changer(n - 1)} className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-gray-600 ring-1 ring-black/[0.08] hover:bg-gray-100 active:scale-95"><Minus size={14} /></button>
                <input
                  type="number" min={0} inputMode="numeric" value={n} aria-label={c.label}
                  onChange={e => changer(Number(e.target.value) || 0)}
                  className="w-full min-w-0 bg-transparent text-center text-[26px] font-semibold tabular-nums text-gray-900 outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                />
                <button type="button" aria-label={`Plus ${c.label}`} onClick={() => changer(n + 1)} className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-gray-600 ring-1 ring-black/[0.08] hover:bg-gray-100 active:scale-95"><Plus size={14} /></button>
              </div>
            </div>
          )
        })}
        {role === 'closer' && (
          <div>
            <div className="rounded-[16px] bg-gray-50 p-3">
              <p className="text-[12px] text-gray-500">Ventes</p>
              <p className="mt-2 text-center text-[26px] font-semibold leading-8 tabular-nums text-gray-900">{closes ?? 0}</p>
            </div>
            <p className="mt-1 text-[11px] text-gray-400">Arrivent de GHL, détail ci-dessous</p>
          </div>
        )}
      </div>
      {ventesDuJour}
    </section>
  )
}
