'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Gift, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { nomPalier, type ProgresMembre } from '@/lib/paliersCommun'
import { marquerRemis } from '@/app/(portal)/paliers/actions'
import type { EtatVoyage } from '@/lib/voyageCommun'
import CarteClub from './CarteClub'
import VoyageHero from './VoyageHero'

const argent = (n: number) => `${Math.round(n).toLocaleString('fr-CA')} $`
const dateC = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'

function ARemettre({ progres, peutModifier }: { progres: ProgresMembre[]; peutModifier: boolean }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [cadeaux, setCadeaux] = useState<Record<string, string>>({})
  const [tout, setTout] = useState(false)
  const liste = progres.flatMap(p => p.aRemettre.map(palier => ({ p, palier, quand: p.club.find(c => c.palier === palier)?.atteintLe ?? '' })))
    .sort((a, b) => b.quand.localeCompare(a.quand))
  if (!liste.length) return null
  return (
    <section className={cn(carte, 'p-6 sm:p-8')}>
      <h2 className="flex items-center gap-2 text-[22px] font-semibold tracking-tight text-gray-900"><Gift className="h-5 w-5 text-amber-600" /> Trophées à remettre</h2>
      <p className="mb-5 text-[13px] text-gray-500">Paliers du Club atteints dont le trophée et le cadeau n&apos;ont pas encore été remis.</p>
      <div className="divide-y divide-gray-100">
        {(tout ? liste : liste.slice(0, 3)).map(({ p, palier, quand }) => {
          const cle = `${p.membre.id}-${palier}`
          return (
            <div key={cle} className="flex flex-wrap items-center gap-3 py-3">
              <span className="text-[20px]">🏆</span>
              <div className="min-w-[180px] flex-1">
                <p className="text-[14.5px] font-semibold text-gray-900">{p.membre.nom} · Club {nomPalier(palier)}</p>
                <p className="text-[12.5px] text-gray-500">Atteint le {dateC(quand)}</p>
              </div>
              {peutModifier && <>
                <input value={cadeaux[cle] ?? ''} onChange={e => setCadeaux({ ...cadeaux, [cle]: e.target.value })} placeholder="Cadeau (ex. hoodie)"
                  className="w-44 rounded-[10px] bg-gray-50 px-3 py-1.5 text-[13px] ring-1 ring-black/[0.06] outline-none focus:ring-2 focus:ring-violet-500" />
                <button disabled={enCours} onClick={() => demarrer(async () => { await marquerRemis(p.membre.id, palier, true, cadeaux[cle]); router.refresh() })}
                  className="rounded-full bg-gray-900 px-4 py-1.5 text-[13px] font-medium text-white disabled:opacity-50">Marquer remis</button>
              </>}
            </div>
          )
        })}
      </div>
      {liste.length > 3 && <button onClick={() => setTout(!tout)} className="mt-3 text-[13.5px] font-medium text-violet-700">{tout ? 'Voir moins' : `Voir les ${liste.length} trophées`}</button>}
    </section>
  )
}

function CarteMembre({ p, ouvert, ouvrir }: { p: ProgresMembre; ouvert: boolean; ouvrir: () => void }) {
  const dernier = [...p.club].reverse().find(c => c.atteintLe)
  return (
    <button onClick={ouvrir} aria-expanded={ouvert} className={cn(carte, 'flex flex-col p-6 text-left transition hover:shadow-md', ouvert && 'ring-2 ring-violet-600')}>
      <span className="flex w-full items-start justify-between gap-3">
        <span className="min-w-0 truncate text-[17px] font-semibold text-gray-900">{p.membre.nom}</span>
        {dernier && <span className="shrink-0 rounded-full bg-amber-50 px-3 py-1 text-[13px] font-semibold text-amber-800">Club {nomPalier(dernier.palier)}</span>}
      </span>
      <span className="mt-4 text-[26px] font-semibold tracking-tight tabular-nums text-gray-900">{argent(p.cumul)}</span>
      <span className="mt-3 block h-2 w-full overflow-hidden rounded-full bg-gray-100" aria-hidden>
        <span className="block h-full rounded-full bg-violet-600" style={{ width: `${(p.prochainPalier ? Math.min(1, Math.max(0, p.prochainPalier.progres)) : 1) * 100}%` }} />
      </span>
      <span className="mt-3 flex w-full items-center justify-between gap-3 text-[13.5px] text-gray-600">
        <span>{p.prochainPalier ? <>Encore <b className="font-semibold tabular-nums text-gray-900">{argent(p.prochainPalier.reste)}</b> pour le Club {nomPalier(p.prochainPalier.palier)}</> : 'Tous les Clubs atteints'}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-gray-400 transition', ouvert && 'rotate-180')} />
      </span>
    </button>
  )
}

export default function PaliersView({ voyage, progres, peutModifier }: { voyage: EtatVoyage; progres: ProgresMembre[]; peutModifier: boolean }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [ouverte, setOuverte] = useState<string | null>(null)
  const groupes = (['closer', 'setter'] as const).map(role => ({ role, liste: progres.filter(p => p.membre.role === role).sort((a, b) => b.cumul - a.cumul) }))

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-5 py-8 sm:px-8 sm:py-12">
      <h1 className="text-[32px] font-semibold tracking-tight text-gray-900">Paliers</h1>

      <VoyageHero v={voyage} peutModifier={peutModifier} />

      <section>
        <h2 className="text-[26px] font-semibold tracking-tight text-gray-900">Club She Closes</h2>
        <p className="mt-1 text-[14px] text-gray-500">Cash généré depuis le 1er janvier 2027. Clique sur une carte pour voir le détail.</p>
        {groupes.map(({ role, liste }) => {
          const p = liste.find(x => x.membre.id === ouverte)
          return (
            <div key={role} className="mt-7">
              <h3 className="mb-3 text-[17px] font-semibold text-gray-900">{role === 'closer' ? 'Closers' : 'Setters'}</h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {liste.map(x => <CarteMembre key={x.membre.id} p={x} ouvert={ouverte === x.membre.id} ouvrir={() => setOuverte(ouverte === x.membre.id ? null : x.membre.id)} />)}
              </div>
              {p && (
                <div className="mt-4 space-y-3">
                  <p className="text-[17px] font-semibold text-gray-900">{p.membre.nom}</p>
                  <CarteClub p={p} />
                  <div className="flex flex-wrap items-center gap-3">
                    {peutModifier && p.club.filter(c => c.remis).map(c => (
                      <button key={c.palier} disabled={enCours} onClick={() => demarrer(async () => { await marquerRemis(p.membre.id, c.palier, false); router.refresh() })}
                        className="rounded-full bg-gray-50 px-3 py-1.5 text-[12px] text-gray-500 ring-1 ring-black/[0.06]">Annuler la remise du Club {nomPalier(c.palier)}</button>
                    ))}
                    <Link href={`/${p.membre.role}?u=${p.membre.id}`} className="text-[13px] font-medium text-violet-700">Voir son Mon suivi →</Link>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </section>

      <ARemettre progres={progres} peutModifier={peutModifier} />
    </div>
  )
}
