'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Gift, ChevronDown, Crown, Settings2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { nomPalier, type ProgresMembre, type NiveauConfig } from '@/lib/paliersCommun'
import { marquerRemis, nommerLeader, enregistrerNiveaux } from '@/app/(portal)/paliers/actions'
import type { EtatVoyage } from '@/lib/voyageCommun'
import CarteCarriere from './CarteCarriere'
import VoyageHero from './VoyageHero'

const argent = (n: number) => `${Math.round(n).toLocaleString('fr-CA')} $`
const dateC = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const COULEUR = ['bg-gray-100 text-gray-600', 'bg-sky-50 text-sky-700', 'bg-violet-50 text-violet-700', 'bg-amber-50 text-amber-800']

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

function CarteNiveau({ p, ouvert, ouvrir }: { p: ProgresMembre; ouvert: boolean; ouvrir: () => void }) {
  const cash = p.prochain?.criteres.find(c => c.format === 'argent')
  const part = cash?.requis ? Math.min(1, cash.actuel / cash.requis) : 1
  const faits = p.prochain?.criteres.filter(c => c.ok).length ?? 0
  return (
    <button onClick={ouvrir} aria-expanded={ouvert} className={cn(carte, 'flex flex-col p-6 text-left transition hover:shadow-md', ouvert && 'ring-2 ring-violet-600')}>
      <span className="flex w-full items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block truncate text-[17px] font-semibold text-gray-900">{p.membre.nom}</span>
          <span className="block text-[13px] text-gray-500">{p.membre.role === 'closer' ? 'Closer' : 'Setter'}{p.niveauAnPasse ? `, ${p.niveauAnPasse.nom} en ${p.annee - 1}` : ''}</span>
        </span>
        <span className={cn('shrink-0 rounded-full px-3 py-1 text-[13px] font-semibold', COULEUR[p.niveau.niveau - 1])}>{p.niveau.nom}</span>
      </span>
      <span className="mt-5 grid w-full grid-cols-4 gap-1.5" aria-hidden>
        {[1, 2, 3, 4].map(n => <span key={n} className="h-2 overflow-hidden rounded-full bg-gray-100">
          <span className="block h-full rounded-full bg-violet-600" style={{ width: n <= p.niveau.niveau ? '100%' : n === p.prochain?.niveau ? `${part * 100}%` : 0 }} />
        </span>)}
      </span>
      <span className="mt-3 text-[13.5px] text-gray-600">
        {!p.prochain ? 'Niveau le plus haut atteint'
          : p.prochain.eligible ? <b className="font-semibold text-emerald-700">{p.prochain.nomination ? 'Éligible à Leader' : `Prête pour ${p.prochain.nom}`}</b>
          : cash && !cash.ok ? <>Encore <b className="font-semibold tabular-nums text-gray-900">{argent(cash.requis - cash.actuel)}</b> cette année pour {p.prochain.nom}</>
          : `${faits} critères sur ${p.prochain.criteres.length} remplis pour ${p.prochain.nom}`}
      </span>
      <span className="mt-5 flex w-full items-end justify-between gap-3 border-t border-gray-100 pt-4">
        <span>
          <span className="block text-[20px] font-semibold tracking-tight tabular-nums text-gray-900">{argent(p.cumul)}</span>
          <span className="block text-[12.5px] text-gray-500">{p.prochainPalier ? `Encore ${argent(p.prochainPalier.reste)} pour le Club ${nomPalier(p.prochainPalier.palier)}` : 'Tous les Clubs atteints'}</span>
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-gray-400 transition', ouvert && 'rotate-180')} />
      </span>
    </button>
  )
}

function Criteres({ niveaux }: { niveaux: NiveauConfig[] }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [lignes, setLignes] = useState(niveaux)
  const [ouvert, setOuvert] = useState(false)
  const [etat, setEtat] = useState('')
  const maj = (role: string, niveau: number, champ: keyof NiveauConfig, v: string) =>
    setLignes(ls => ls.map(l => (l.role === role && l.niveau === niveau ? { ...l, [champ]: champ === 'nom' ? v : Number(v.replace(/\s/g, '')) } : l)))
  const champ = 'w-full rounded-[8px] bg-gray-50 px-2 py-1 text-[13px] tabular-nums ring-1 ring-black/[0.06] outline-none focus:ring-2 focus:ring-violet-500'
  return (
    <section className={cn(carte, 'p-6 sm:p-8')}>
      <button onClick={() => setOuvert(!ouvert)} className="flex w-full items-center justify-between text-left">
        <span className="flex items-center gap-2 text-[17px] font-semibold text-gray-900"><Settings2 className="h-4 w-4 text-gray-500" /> Critères des niveaux</span>
        <ChevronDown className={cn('h-4 w-4 text-gray-400 transition', ouvert && 'rotate-180')} />
      </button>
      {ouvert && (
        <div className="mt-5 space-y-6">
          <p className="text-[13px] text-gray-500">Le niveau se regagne chaque année : tout se compte du 1er janvier au 31 décembre. Une fille passe au niveau suivant quand elle remplit tous les critères de l&apos;année. Le cash compté est le cash collecté sur ses ventes (closer) ou ses RDV (setter), récurrents compris, sans les ventes remboursées. L&apos;objectif du mois ne compte que pour les mois où un objectif a été fixé. Le niveau Leader est accordé par nomination.</p>
          {(['closer', 'setter'] as const).map(role => (
            <div key={role} className="overflow-x-auto">
              <h3 className="mb-2 text-[14px] font-semibold text-gray-900">{role === 'closer' ? 'Closers' : 'Setters'}</h3>
              <table className="w-full min-w-[620px] text-[13px]">
                <thead><tr className="text-left text-[11.5px] uppercase tracking-wide text-gray-400">
                  <th className="pb-2 pr-2 font-medium">Niveau</th>
                  <th className="pb-2 pr-2 font-medium">Cash généré dans l'année ($)</th><th className="pb-2 pr-2 font-medium">Moyenne / mois dans l'année ($)</th><th className="pb-2 font-medium">Mois avec objectif atteint (dans l'année)</th>
                </tr></thead>
                <tbody>
                  {lignes.filter(l => l.role === role && l.niveau > 1).map(l => (
                    <tr key={l.niveau}>
                      <td className="py-1 pr-2"><input className={champ} value={l.nom} onChange={e => maj(role, l.niveau, 'nom', e.target.value)} /></td>
                      <td className="py-1 pr-2"><input className={champ} inputMode="numeric" value={l.cash_cumule} onChange={e => maj(role, l.niveau, 'cash_cumule', e.target.value)} /></td>
                      <td className="py-1 pr-2"><input className={champ} inputMode="numeric" value={l.cash_moyen_3m} onChange={e => maj(role, l.niveau, 'cash_moyen_3m', e.target.value)} /></td>
                      <td className="py-1"><input className={champ} inputMode="numeric" value={l.mois_atteints} onChange={e => maj(role, l.niveau, 'mois_atteints', e.target.value)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          <div className="flex items-center gap-3">
            <button disabled={enCours} onClick={() => demarrer(async () => { try { await enregistrerNiveaux(lignes); setEtat('Enregistré'); router.refresh() } catch (e) { setEtat((e as Error).message) } })}
              className="rounded-full bg-gray-900 px-5 py-2 text-[13.5px] font-medium text-white disabled:opacity-50">Enregistrer les critères</button>
            {etat && <span className="text-[13px] text-gray-500">{etat}</span>}
          </div>
        </div>
      )}
    </section>
  )
}

export default function PaliersView({ voyage, progres, niveaux, peutModifier }: { voyage: EtatVoyage; progres: ProgresMembre[]; niveaux: NiveauConfig[]; peutModifier: boolean }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [ouverte, setOuverte] = useState<string | null>(null)
  const groupes = (['closer', 'setter'] as const).map(role => ({ role, liste: progres.filter(p => p.membre.role === role).sort((a, b) => b.niveau.niveau - a.niveau.niveau || b.cumul - a.cumul) }))

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-5 py-8 sm:px-8 sm:py-12">
      <h1 className="text-[32px] font-semibold tracking-tight text-gray-900">Paliers</h1>

      <VoyageHero v={voyage} peutModifier={peutModifier} />

      <section>
        <h2 className="text-[26px] font-semibold tracking-tight text-gray-900">Niveaux et Club</h2>
        <p className="mt-1 text-[14px] text-gray-500">Le niveau se regagne chaque année. Le Club compte le cash généré depuis le 1er janvier 2027. Clique sur une carte pour voir le détail.</p>
        {groupes.map(({ role, liste }) => {
          const p = liste.find(x => x.membre.id === ouverte)
          return (
            <div key={role} className="mt-7">
              <h3 className="mb-3 text-[17px] font-semibold text-gray-900">{role === 'closer' ? 'Closers' : 'Setters'}</h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {liste.map(x => <CarteNiveau key={x.membre.id} p={x} ouvert={ouverte === x.membre.id} ouvrir={() => setOuverte(ouverte === x.membre.id ? null : x.membre.id)} />)}
              </div>
              {p && (
                <div className="mt-4 space-y-3">
                  <p className="text-[17px] font-semibold text-gray-900">{p.membre.nom}</p>
                  <CarteCarriere p={p} toi={false} />
                  <div className="flex flex-wrap items-center gap-3">
                    {peutModifier && (
                      <button disabled={enCours} onClick={() => demarrer(async () => { await nommerLeader(p.membre.id, !p.nommeLeader); router.refresh() })}
                        className={cn('flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-medium disabled:opacity-50', p.nommeLeader ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200' : 'bg-gray-900 text-white')}>
                        <Crown className="h-3.5 w-3.5" /> {p.nommeLeader ? 'Retirer la nomination Leader' : 'Nommer Leader'}
                      </button>
                    )}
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

      {peutModifier && <Criteres niveaux={niveaux} />}
    </div>
  )
}
