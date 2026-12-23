'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Gift, ChevronDown, Crown, Settings2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { nomPalier, type ProgresMembre, type NiveauConfig } from '@/lib/paliersCommun'
import { marquerRemis, nommerLeader, enregistrerNiveaux } from '@/app/(portal)/paliers/actions'
import CarteCarriere from './CarteCarriere'

const argent = (n: number) => `${Math.round(n).toLocaleString('fr-CA')} $`
const dateC = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const prenom = (n: string) => n.split(' ')[0]
const COULEUR = ['bg-gray-100 text-gray-600', 'bg-sky-50 text-sky-700', 'bg-violet-50 text-violet-700', 'bg-amber-50 text-amber-800']

function ARemettre({ progres, peutModifier }: { progres: ProgresMembre[]; peutModifier: boolean }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [cadeaux, setCadeaux] = useState<Record<string, string>>({})
  const liste = progres.flatMap(p => p.aRemettre.map(palier => ({ p, palier, quand: p.club.find(c => c.palier === palier)?.atteintLe ?? '' })))
    .sort((a, b) => b.quand.localeCompare(a.quand))
  if (!liste.length) return null
  return (
    <section className={cn(carte, 'p-6 sm:p-8')}>
      <h2 className="flex items-center gap-2 text-[22px] font-semibold tracking-tight text-gray-900"><Gift className="h-5 w-5 text-amber-600" /> Trophées à remettre</h2>
      <p className="mb-5 text-[13px] text-gray-500">Paliers du Club atteints dont le trophée et le cadeau n&apos;ont pas encore été remis.</p>
      <div className="divide-y divide-gray-100">
        {liste.map(({ p, palier, quand }) => {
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
    </section>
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
          <p className="text-[13px] text-gray-500">Une fille passe au niveau suivant quand elle remplit tous les critères. Le cash compté est le cash collecté sur ses ventes (closer) ou ses RDV (setter), récurrents compris, sans les ventes remboursées. L&apos;objectif du mois ne compte que pour les mois où un objectif a été fixé. Le niveau Leader est accordé par nomination.</p>
          {(['closer', 'setter'] as const).map(role => (
            <div key={role} className="overflow-x-auto">
              <h3 className="mb-2 text-[14px] font-semibold text-gray-900">{role === 'closer' ? 'Closers' : 'Setters'}</h3>
              <table className="w-full min-w-[620px] text-[13px]">
                <thead><tr className="text-left text-[11.5px] uppercase tracking-wide text-gray-400">
                  <th className="pb-2 pr-2 font-medium">Niveau</th><th className="pb-2 pr-2 font-medium">Ancienneté (mois)</th>
                  <th className="pb-2 pr-2 font-medium">Cash généré ($)</th><th className="pb-2 pr-2 font-medium">Moyenne / mois ($)</th><th className="pb-2 font-medium">Objectif atteint (sur 3)</th>
                </tr></thead>
                <tbody>
                  {lignes.filter(l => l.role === role && l.niveau > 1).map(l => (
                    <tr key={l.niveau}>
                      <td className="py-1 pr-2"><input className={champ} value={l.nom} onChange={e => maj(role, l.niveau, 'nom', e.target.value)} /></td>
                      <td className="py-1 pr-2"><input className={champ} inputMode="numeric" value={l.anciennete_mois} onChange={e => maj(role, l.niveau, 'anciennete_mois', e.target.value)} /></td>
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

export default function PaliersView({ progres, niveaux, peutModifier }: { progres: ProgresMembre[]; niveaux: NiveauConfig[]; peutModifier: boolean }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [ouverte, setOuverte] = useState<string | null>(null)
  const groupes = (['closer', 'setter'] as const).map(role => ({ role, liste: progres.filter(p => p.membre.role === role).sort((a, b) => b.niveau.niveau - a.niveau.niveau || b.cumul - a.cumul) }))

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-5 py-8 sm:px-8 sm:py-12">
      <div>
        <h1 className="text-[32px] font-semibold tracking-tight text-gray-900">Paliers</h1>
        <p className="text-[14px] text-gray-500">Le niveau de carrière de chaque fille, ce qu&apos;il lui manque pour monter, et le Club du cash généré depuis son arrivée.</p>
      </div>

      <ARemettre progres={progres} peutModifier={peutModifier} />

      {groupes.map(({ role, liste }) => (
        <section key={role} className={cn(carte, 'p-6 sm:p-8')}>
          <h2 className="mb-4 text-[22px] font-semibold tracking-tight text-gray-900">{role === 'closer' ? 'Closers' : 'Setters'}</h2>
          <div className="divide-y divide-gray-100">
            {liste.map(p => {
              const ouvert = ouverte === p.membre.id
              const manque = p.prochain?.criteres.filter(c => !c.ok) ?? []
              return (
                <div key={p.membre.id} className="py-3">
                  <button onClick={() => setOuverte(ouvert ? null : p.membre.id)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 text-left">
                    <span className="w-40 text-[15px] font-semibold text-gray-900">{p.membre.nom}</span>
                    <span className={cn('rounded-full px-2.5 py-0.5 text-[12px] font-semibold', COULEUR[p.niveau.niveau - 1])}>{p.niveau.nom}</span>
                    <span className="w-32 text-[13.5px] tabular-nums text-gray-700">{argent(p.cumul)}</span>
                    <span className="min-w-[160px] flex-1">
                      {p.prochainPalier && <>
                        <span className="block h-1.5 rounded-full bg-gray-100"><span className="block h-1.5 rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500" style={{ width: `${Math.max(2, p.prochainPalier.progres * 100)}%` }} /></span>
                        <span className="mt-1 block text-[12px] text-gray-500">{argent(p.prochainPalier.reste)} avant le Club {nomPalier(p.prochainPalier.palier)}</span>
                      </>}
                    </span>
                    <span className="w-56 text-[12.5px] text-gray-500">
                      {p.prochain ? (p.prochain.eligible ? <b className="font-semibold text-emerald-700">{p.prochain.nomination ? 'Éligible à Leader' : `Prête pour ${p.prochain.nom}`}</b> : `${p.prochain.nom} : ${manque.map(c => c.label.split(' (')[0].toLowerCase()).join(', ')}`) : 'Niveau maximum'}
                    </span>
                    <ChevronDown className={cn('h-4 w-4 text-gray-400 transition', ouvert && 'rotate-180')} />
                  </button>
                  {ouvert && (
                    <div className="mt-4 space-y-3">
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
          </div>
        </section>
      ))}

      {peutModifier && <Criteres niveaux={niveaux} />}
    </div>
  )
}
