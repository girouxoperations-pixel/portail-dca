'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, Pencil } from 'lucide-react'
import { cn } from '@/lib/utils'
import { RENCONTRES, type ObjectifsCsm, type Mesures, type TypeRencontre } from '@/lib/objectifsCsm'
import { enregistrerSemaineCsm, enregistrerMoisCsm, basculerTacheCsm, marquerRencontreCsm } from '@/app/(portal)/objectifs/csmActions'

const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
const MESURES: { cle: keyof Mesures; nom: string }[] = [
  { cle: 'cert_setter', nom: 'Certifications setter' }, { cle: 'cert_closer', nom: 'Certifications closer' }, { cle: 'placements', nom: 'Placements' },
]
const date = (s: string, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => new Intl.DateTimeFormat('fr-CA', { ...o, timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))

/** Une période (semaine ou mois) : réel sur objectif pour chaque mesure, avec modification pour les admins. */
function Periode({ titre, sous, cible, reel, modifiable, enregistrer }: {
  titre: string; sous: string; cible: Mesures; reel: Mesures; modifiable: boolean; enregistrer?: (m: Mesures) => Promise<void>
}) {
  const router = useRouter()
  const [edition, setEdition] = useState(false)
  const [valeurs, setValeurs] = useState<Mesures>(cible)
  const [enCours, demarrer] = useTransition()
  const [erreur, setErreur] = useState('')
  const sauver = () => demarrer(async () => {
    try { await enregistrer!(valeurs); setEdition(false); setErreur(''); router.refresh() } catch (e) { setErreur((e as Error).message) }
  })
  return (
    <div className="rounded-[18px] bg-gray-50 p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <p className="text-[14px] font-semibold text-gray-900">{titre}</p>
          <p className="text-[12px] text-gray-500">{sous}</p>
        </div>
        {modifiable && !edition && <button onClick={() => { setValeurs(cible); setEdition(true) }} className="inline-flex items-center gap-1 text-[12.5px] font-medium text-violet-700"><Pencil className="h-3.5 w-3.5" />Objectifs</button>}
      </div>
      <div className="space-y-3">
        {MESURES.map(m => {
          const r = reel[m.cle], c = cible[m.cle]
          const ok = c > 0 && r >= c
          return (
            <div key={m.cle}>
              <div className="mb-1 flex items-baseline justify-between text-[13px]">
                <span className="text-gray-700">{m.nom}</span>
                {edition
                  ? <input type="number" min={0} value={valeurs[m.cle]} onChange={e => setValeurs(v => ({ ...v, [m.cle]: Number(e.target.value) }))}
                      className="w-16 rounded-[10px] border border-black/[0.1] bg-white px-2 py-0.5 text-right text-[13px] tabular-nums" />
                  : <span className={cn('tabular-nums', ok ? 'font-semibold text-[#248a3d]' : 'text-gray-500')}>{r}{c > 0 ? ` / ${c}` : ''}</span>}
              </div>
              {!edition && (
                <div className="h-1.5 rounded-full bg-black/[0.06]">
                  <div className={cn('h-1.5 rounded-full', ok ? 'bg-[#34c759]' : 'bg-violet-600')} style={{ width: `${c > 0 ? Math.min(100, (r / c) * 100) : 0}%` }} />
                </div>
              )}
            </div>
          )
        })}
      </div>
      {edition && (
        <div className="mt-3 flex justify-end gap-2">
          <button onClick={() => setEdition(false)} className="rounded-full px-3 py-1 text-[13px] text-gray-500">Annuler</button>
          <button onClick={sauver} disabled={enCours} className="rounded-full bg-gray-900 px-3.5 py-1 text-[13px] font-medium text-white disabled:opacity-50">Enregistrer</button>
        </div>
      )}
      {erreur && <p className="mt-2 text-[12px] text-rose-600">{erreur}</p>}
    </div>
  )
}

/** Grille des rencontres à faire par jour de la semaine (admins). */
function Horaire({ o }: { o: ObjectifsCsm }) {
  const router = useRouter()
  const [taches, setTaches] = useState(o.taches)
  const [enCours, demarrer] = useTransition()
  const basculer = (jour: number, type: TypeRencontre) => {
    const v = !taches[jour][type]
    setTaches(t => ({ ...t, [jour]: { ...t[jour], [type]: v } }))
    demarrer(async () => {
      try { await basculerTacheCsm(o.userId, jour, type, v); router.refresh() }
      catch { setTaches(t => ({ ...t, [jour]: { ...t[jour], [type]: !v } })) }
    })
  }
  return (
    <div className="rounded-[18px] bg-gray-50 p-4">
      <p className="text-[14px] font-semibold text-gray-900">Chaque jour</p>
      <p className="mb-3 text-[12px] text-gray-500">Coche les rencontres qu’elle fait chaque jour de la semaine.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-center text-[12.5px]">
          <thead>
            <tr><th />{JOURS.map(j => <th key={j} className="pb-1.5 font-medium text-gray-500">{j}</th>)}</tr>
          </thead>
          <tbody>
            {RENCONTRES.map(r => (
              <tr key={r.cle}>
                <td className="whitespace-nowrap py-1 pr-2 text-left text-gray-700">{r.nom}</td>
                {JOURS.map((_, i) => {
                  const on = taches[i + 1][r.cle]
                  return (
                    <td key={i} className="py-1">
                      <button onClick={() => basculer(i + 1, r.cle)} disabled={enCours} aria-label={`${r.nom} ${JOURS[i]}`}
                        className={cn('inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors', on ? 'bg-violet-600 text-white' : 'bg-white ring-1 ring-black/[0.1] text-transparent hover:ring-violet-300')}>
                        <Check className="h-3.5 w-3.5" strokeWidth={3} />
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Section CSM de la page Objectifs (admins). */
export function ObjectifsCsmAdmin({ csms, moisLien }: { csms: ObjectifsCsm[]; moisLien: { courant: string; suivant: string; choisi: string } }) {
  if (!csms.length) return null
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">CSM</h2>
          <p className="text-[13px] text-gray-500">Certifications et placements par semaine et par mois, rencontres à faire chaque jour.</p>
        </div>
        <div className="flex rounded-full bg-black/[0.05] p-1">
          {[{ v: moisLien.courant, n: 'Ce mois' }, { v: moisLien.suivant, n: 'Mois prochain' }].map(x => (
            <Link key={x.v} href={`/objectifs?cm=${x.v}`} scroll={false}
              className={cn('rounded-full px-3 py-1 text-[13px] font-medium', moisLien.choisi === x.v ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600')}>{x.n}</Link>
          ))}
        </div>
      </div>
      {csms.map(o => (
        <div key={o.userId} className={cn(carte, 'p-5')}>
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[17px] font-semibold text-gray-900">{o.nom}</p>
            <p className="text-[13px] text-gray-500">
              Aujourd’hui : {o.journee.types.length ? `${o.journee.types.map(t => RENCONTRES.find(r => r.cle === t)!.nom).join(', ')} · ${o.journee.rencontres.filter(r => r.faite).length} sur ${o.journee.rencontres.length} faites` : 'aucune rencontre prévue'}
            </p>
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            <Periode key={`s-${o.userId}`} titre="Chaque semaine" sous={`Cette semaine : du ${date(o.semaine.debut)} au ${date(o.semaine.fin)}`} cible={o.semaine.cible} reel={o.semaine.reel}
              modifiable enregistrer={m => enregistrerSemaineCsm(o.userId, m)} />
            <Periode key={`m-${o.userId}-${o.mois.annee}-${o.mois.mois}`} titre={`${MOIS[o.mois.mois - 1][0].toUpperCase()}${MOIS[o.mois.mois - 1].slice(1)} ${o.mois.annee}`} sous="Objectif du mois" cible={o.mois.cible} reel={o.mois.reel}
              modifiable enregistrer={m => enregistrerMoisCsm(o.userId, o.mois.annee, o.mois.mois, m)} />
            <Horaire o={o} />
          </div>
        </div>
      ))}
    </section>
  )
}

/** Ma journée de CSM : les rencontres à faire aujourd'hui, à cocher, et mes objectifs. */
export function MaJourneeCsm({ o }: { o: ObjectifsCsm }) {
  const router = useRouter()
  const [faites, setFaites] = useState<Record<string, boolean>>(() => Object.fromEntries(o.journee.rencontres.map(r => [`${r.clientId}-${r.type}`, r.faite])))
  const [enCours, demarrer] = useTransition()
  const [erreur, setErreur] = useState('')
  const liste = o.journee.rencontres
  const nbFaites = liste.filter(r => faites[`${r.clientId}-${r.type}`]).length
  const basculer = (clientId: string, type: TypeRencontre) => {
    const k = `${clientId}-${type}`, v = !faites[k]
    setFaites(f => ({ ...f, [k]: v }))
    demarrer(async () => {
      try { await marquerRencontreCsm(clientId, type, v); setErreur(''); router.refresh() }
      catch (e) { setFaites(f => ({ ...f, [k]: !v })); setErreur((e as Error).message) }
    })
  }
  const nomType = (t: TypeRencontre) => RENCONTRES.find(r => r.cle === t)!.nom
  return (
    <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <div className={cn(carte, 'p-5')}>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[19px] font-semibold text-gray-900">Ma journée</p>
          {liste.length > 0 && <p className={cn('text-[14px] font-medium tabular-nums', nbFaites === liste.length ? 'text-[#248a3d]' : 'text-gray-500')}>{nbFaites} sur {liste.length} faites{nbFaites === liste.length ? ' 🎉' : ''}</p>}
        </div>
        <p className="text-[13px] text-gray-500">
          {o.journee.types.length ? `Aujourd’hui : ${o.journee.types.map(nomType).join(', ')}` : 'Aucune rencontre prévue dans ton horaire aujourd’hui.'}
        </p>
        {liste.length > 0 && (
          <div className="mt-3 h-1.5 rounded-full bg-black/[0.06]">
            <div className={cn('h-1.5 rounded-full transition-[width]', nbFaites === liste.length ? 'bg-[#34c759]' : 'bg-violet-600')} style={{ width: `${(nbFaites / liste.length) * 100}%` }} />
          </div>
        )}
        {o.journee.types.length > 0 && liste.length === 0 && <p className="mt-4 text-[13.5px] text-gray-500">Aucune cliente n’a de rencontre {o.journee.types.map(nomType).join(', ')} prévue aujourd’hui.</p>}
        <ul className="mt-3 divide-y divide-black/[0.05]">
          {liste.map(r => {
            const fait = faites[`${r.clientId}-${r.type}`]
            return (
              <li key={`${r.clientId}-${r.type}`} className="flex items-center gap-3 py-2.5">
                <button onClick={() => basculer(r.clientId, r.type)} disabled={enCours} aria-label={fait ? 'Marquer non faite' : 'Marquer faite'}
                  className={cn('inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-colors', fait ? 'bg-[#34c759] text-white' : 'ring-[1.5px] ring-black/[0.2] text-transparent hover:ring-violet-400')}>
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                </button>
                <Link href={`/csm/${r.clientId}`} className={cn('min-w-0 flex-1 truncate text-[14.5px]', fait ? 'text-gray-400 line-through' : 'font-medium text-gray-900')}>{r.nom}</Link>
                {r.enRetard && !fait && <span className="shrink-0 text-[12px] text-amber-700">prévue le {date(r.date)}</span>}
                <span className="shrink-0 rounded-full bg-black/[0.05] px-2.5 py-0.5 text-[12px] font-medium text-gray-700">{nomType(r.type)}</span>
              </li>
            )
          })}
        </ul>
        {erreur && <p className="mt-2 text-[12.5px] text-rose-600">{erreur}</p>}
      </div>
      <div className={cn(carte, 'grid gap-3 p-3')}>
        <Periode titre="Cette semaine" sous={`Du ${date(o.semaine.debut)} au ${date(o.semaine.fin)}`} cible={o.semaine.cible} reel={o.semaine.reel} modifiable={false} />
        <Periode titre={`${MOIS[o.mois.mois - 1][0].toUpperCase()}${MOIS[o.mois.mois - 1].slice(1)}`} sous="Ce mois-ci" cible={o.mois.cible} reel={o.mois.reel} modifiable={false} />
      </div>
    </div>
  )
}
