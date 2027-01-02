'use client'
// La journée en un seul panneau : son état, quatre chiffres avec leur détail dessous, puis les mesures secondaires.
// Les appels restants et le rythme suivent l'heure sans recharger la page.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import type { Aujourdhui, Provenance } from '@/lib/aujourdhui'
import { partBookee } from '@/lib/habitudes'

const TZ = 'America/Toronto'
const argent = (n: number) => `${Math.round(n).toLocaleString('fr-CA')} $`
const s = (n: number) => (n > 1 ? 's' : '')
const heure = (iso: string) => new Intl.DateTimeFormat('fr-CA', { hour: 'numeric', minute: '2-digit', timeZone: TZ }).format(new Date(iso)).replace(/\s/g, '\u00a0')
const jourCourt = (j: string) => new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(j + 'T00:00:00Z'))
const COULEUR: Record<Provenance, string> = {
  'Nouvelles ventes, webinaire': 'bg-violet-700', 'Nouvelles ventes, VSL': 'bg-violet-400', 'Nouvelles ventes, autre': 'bg-gray-400',
  'Versements récurrents': 'bg-emerald-600', Alveo: 'bg-amber-500',
}
const COURT: Record<Provenance, string> = {
  'Nouvelles ventes, webinaire': 'Ventes webinaire', 'Nouvelles ventes, VSL': 'Ventes VSL', 'Nouvelles ventes, autre': 'Autres ventes',
  'Versements récurrents': 'Récurrents', Alveo: 'Alveo',
}

// ── État de la journée ────────────────────────────────────────────────
type Etat = 'bon' | 'moyen' | 'retard' | 'neutre'
const PASTILLE: Record<Etat, string> = { bon: 'bg-emerald-600', moyen: 'bg-amber-500', retard: 'bg-red-600', neutre: 'bg-gray-300' }
const TEXTE: Record<Etat, string> = { bon: 'text-emerald-700', moyen: 'text-amber-800', retard: 'text-red-700', neutre: 'text-gray-600' }

const heureDecimale = (t: number) => {
  const p = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TZ }).format(new Date(t)).split(':').map(Number)
  return p[0] + p[1] / 60
}
const moyenne = (n: number) => (Math.round(n * 10) / 10).toLocaleString('fr-CA')
/** RDV : une journée varie couramment de 20 % autour de sa moyenne. */
const etatRdvDe = (reel: number, attendu: number): Etat => (reel >= attendu * 0.8 || attendu - reel < 1.5 ? 'bon' : reel >= attendu * 0.55 || attendu - reel < 3 ? 'moyen' : 'retard')
/** Deals : peu nombreux, un seul de moins que d'habitude ne veut rien dire. */
const etatDealsDe = (reel: number, attendu: number): Etat => (attendu - reel < 1.3 ? 'bon' : attendu - reel < 2.6 ? 'moyen' : 'retard')

function Colonne({ titre, valeur, sur, etat, note, repere, children }: { titre: string; valeur: string; sur?: string; etat: Etat; note: string; repere?: string; children?: React.ReactNode }) {
  return (
    <div className="min-w-0 border-black/[0.07] px-5 py-5 max-md:border-t md:max-xl:[&:nth-child(even)]:border-l md:max-xl:[&:nth-child(n+3)]:border-t xl:border-l xl:first:border-l-0">
      <h3 className="text-[13px] font-medium text-gray-600">{titre}</h3>
      <p className="mt-1 flex items-baseline gap-1.5">
        <span className="text-[30px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-gray-900">{valeur}</span>
        {sur && <span className="text-[14px] tabular-nums text-gray-500">{sur}</span>}
      </p>
      <p className={cn('mt-2 flex items-center gap-1.5 text-[12.5px] font-medium', TEXTE[etat])}><span className={cn('h-2 w-2 shrink-0 rounded-full', PASTILLE[etat])} />{note}</p>
      {repere && <p className="mt-1 text-[12.5px] tabular-nums text-gray-600">{repere}</p>}
      {children && <div className="mt-4 border-t border-black/[0.06] pt-2">{children}</div>}
    </div>
  )
}

/** Les premières lignes, puis un bouton pour voir le reste. */
function Lignes<T>({ items, max, ligne }: { items: T[]; max: number; ligne: (x: T) => React.ReactNode }) {
  const [tout, setTout] = useState(false)
  return (
    <>
      <ul>{(tout ? items : items.slice(0, max)).map(ligne)}</ul>
      {items.length > max && <button type="button" onClick={() => setTout(!tout)} className="mt-1 text-[12.5px] font-medium text-violet-700 hover:underline">{tout ? 'Voir moins' : `Voir les ${items.length}`}</button>}
    </>
  )
}

export default function AujourdhuiView({ a }: { a: Aujourdhui }) {
  const [tic, setTic] = useState<number | null>(null)
  const [paiements, setPaiements] = useState(false)
  const [heures, setHeures] = useState(false)
  useEffect(() => { const t = setInterval(() => setTic(Date.now()), 20_000); return () => clearInterval(t) }, [])
  const maintenant = Math.max(tic ?? 0, Date.parse(a.maintenant))

  const sources = new Map<Provenance, { montant: number; nb: number }>()
  for (const p of a.cash.paiements) { const x = sources.get(p.provenance) ?? { montant: 0, nb: 0 }; sources.set(p.provenance, { montant: x.montant + p.montant, nb: x.nb + 1 }) }
  const parts = [...sources.entries()].sort((x, y) => y[1].montant - x[1].montant)

  const aVenir = a.appels.filter(x => Date.parse(x.debut) > maintenant)
  const restants = aVenir.filter(x => x.confirme)
  const nonConfirmes = aVenir.length - restants.length
  const passes = a.appels.length - aVenir.length
  // Par closer : RDV confirmés à venir, sur ses RDV de la journée, et l'heure du prochain
  const nomsClosers = [...a.closers, ...(a.appels.some(x => !x.closer) ? [null] : []), ...new Set(a.appels.map(x => x.closer).filter((c): c is string => !!c && !a.closers.includes(c)))]
  const parCloser = nomsClosers.map(c => {
    const siens = restants.filter(x => x.closer === c)
    return { nom: c ?? 'Sans closer', n: siens.length, total: a.appels.filter(x => x.closer === c).length, prochain: siens[0]?.debut ?? null }
  }).sort((x, y) => y.n - x.n || y.total - x.total || x.nom.localeCompare(y.nom, 'fr'))
  const absentes = a.appels.filter(x => x.absente).length
  const tot = (k: 'rdv' | 'cible' | 'appels' | 'contacts' | 'confirmations') => a.setters.reduce((t, x) => t + x[k], 0)
  const maxRdv = Math.max(1, ...a.setters.map(x => x.rdv))
  const attendu = a.attendus.reduce((t, x) => t + x.montant, 0)

  // La journée est comparée à une journée normale du même jour de la semaine, l'objectif reste affiché à côté.
  // RDV : ce qui est normalement booké à cette heure. Deals : selon la part des appels déjà passés.
  const h = a.habitudes
  const nomJour = new Intl.DateTimeFormat('fr-CA', { weekday: 'long', timeZone: 'UTC' }).format(new Date(a.jour + 'T00:00:00Z'))
  const rdvAttendus = h?.rdv && h.courbe ? h.rdv * partBookee(h.courbe, heureDecimale(maintenant)) : null
  const dealsAttendus = h?.deals && !a.closersEnConge ? h.deals * (a.appels.length ? passes / a.appels.length : 1) : null
  const etatRdv: Etat = rdvAttendus === null ? 'neutre' : etatRdvDe(tot('rdv'), rdvAttendus)
  const etatDeals: Etat = dealsAttendus === null || (!a.appels.length && !a.deals.length) ? 'neutre' : etatDealsDe(a.deals.length, dealsAttendus)
  const mot = (e: Etat, reel: number, attendu: number, marge: number) => (e === 'retard' ? 'Loin sous la normale' : e === 'moyen' ? 'Sous la normale' : reel >= attendu + marge ? 'Mieux que d’habitude' : 'Comme d’habitude')
  const juges = [{ n: 'deals', e: etatDeals }, { n: 'rendez-vous', e: etatRdv }].filter(x => x.e !== 'neutre')
  const pire: Etat = juges.some(x => x.e === 'retard') ? 'retard' : juges.some(x => x.e === 'moyen') ? 'moyen' : juges.length ? 'bon' : 'neutre'
  const quoi = juges.filter(x => x.e === pire).map(x => x.n).join(' et ')
  const bilan = pire === 'bon' ? 'La journée va bien' : pire === 'moyen' ? `À surveiller : ${quoi}` : pire === 'retard' ? `Journée faible : ${quoi}` : 'Journée calme'

  const petits: [string, string, string?][] = [
    ['Cash collecté des ventes', argent(a.deals.reduce((t, d) => t + d.paye, 0))],
    ['Appels des setters', tot('appels').toLocaleString('fr-CA'), `${tot('contacts')} contact${s(tot('contacts'))}`],
    ...(a.jourWebi ? [['Confirmations webinaire', String(tot('confirmations'))] as [string, string]] : []),
    ['Absentes', String(absentes), a.annules ? `${a.annules} annulé${s(a.annules)}` : undefined],
    ...(a.prochaine ? [['Prochains appels', `${a.prochaine.rdv} RDV`, jourCourt(a.prochaine.jour)] as [string, string, string]] : []),
  ]

  return (
    <section aria-label="Aujourd’hui" className="overflow-hidden rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-black/[0.07] px-5 py-3.5 max-md:border-b-0">
        <h2 className={cn('flex items-center gap-2 text-[15px] font-semibold', TEXTE[pire])}><span className={cn('h-2.5 w-2.5 rounded-full', PASTILLE[pire])} />{bilan}</h2>
        <p className="text-[12.5px] tabular-nums text-gray-500">{heure(new Date(maintenant).toISOString())}{a.agendaMaj && `, GHL à jour à ${heure(a.agendaMaj)}`}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4">
        <Colonne titre="Cash collecté" valeur={argent(a.cash.total)} etat={attendu ? 'neutre' : a.cash.total ? 'bon' : 'neutre'} note={attendu ? `${argent(attendu)} encore attendus` : a.cash.total ? 'Tous les versements reçus' : 'Rien de prévu'}>
          {(parts.length > 0 || a.attendus.length > 0) && (
            <>
              <ul>
                {parts.map(([p, x]) => (
                  <li key={p} className="flex items-center justify-between gap-2 py-1.5 text-[13px]">
                    <span className="flex min-w-0 items-center gap-2 text-gray-700"><span className={cn('h-2 w-2 shrink-0 rounded-full', COULEUR[p])} /><span className="truncate">{COURT[p]} ({x.nb})</span></span>
                    <span className="font-semibold tabular-nums text-gray-900">{argent(x.montant)}</span>
                  </li>
                ))}
              </ul>
              {paiements && (
                <ul className="mt-1 border-t border-black/[0.06] pt-1">
                  {a.cash.paiements.map(p => <li key={p.id} className="flex justify-between gap-2 py-1 text-[12.5px]"><span className="truncate text-gray-700">{p.client}</span><span className="tabular-nums text-gray-700">{argent(p.montant)}</span></li>)}
                  {a.attendus.map((x, i) => <li key={`a${i}`} className="flex justify-between gap-2 py-1 text-[12.5px]"><span className="truncate text-gray-500">{x.client} (attendu)</span><span className="tabular-nums text-gray-500">{argent(x.montant)}</span></li>)}
                </ul>
              )}
              <button type="button" aria-expanded={paiements} onClick={() => setPaiements(!paiements)} className="mt-1 text-[12.5px] font-medium text-violet-700 hover:underline">{paiements ? 'Cacher les noms' : 'Voir les noms'}</button>
            </>
          )}
        </Colonne>

        <Colonne titre="Deals closés" valeur={String(a.deals.length)} sur={a.cibleDeals ? `/ ${a.cibleDeals}` : undefined} etat={etatDeals}
          repere={h?.deals && !a.closersEnConge ? `Normal le ${nomJour} : ${dealsAttendus !== null && aVenir.length ? `${moyenne(dealsAttendus)} à ce stade, ` : ''}${moyenne(h.deals)} en tout` : undefined}
          note={etatDeals !== 'neutre' ? mot(etatDeals, a.deals.length, dealsAttendus ?? 0, 1.3) : a.closersEnConge ? 'Closers en congé' : a.appels.length || a.deals.length ? 'Total de la journée' : 'Aucun appel aujourd’hui'}>
          {a.deals.length > 0 && <Lignes items={a.deals} max={4} ligne={d => (
            <li key={d.id} className="py-1.5">
              <span className="flex items-baseline justify-between gap-2"><span className="truncate text-[13px] font-semibold text-gray-900">{d.client}</span><span className="shrink-0 text-[13px] font-semibold tabular-nums text-gray-900">{argent(d.valeur)}</span></span>
              <span className="block truncate text-[12px] text-gray-600">Closer {d.closer ?? 'à confirmer'}, setter {d.setter ?? 'à confirmer'}</span>
              {d.paye < d.valeur && <span className="block text-[12px] tabular-nums text-gray-600">{argent(d.paye)} payés</span>}
            </li>
          )} />}
        </Colonne>

        <Colonne titre="Rendez-vous bookés" valeur={String(tot('rdv'))} sur={tot('cible') ? `/ ${tot('cible')}` : undefined} etat={etatRdv}
          repere={h?.rdv && rdvAttendus !== null ? `Normal le ${nomJour} : ${Math.round(rdvAttendus)} à cette heure, ${Math.round(h.rdv)} en tout` : undefined}
          note={etatRdv !== 'neutre' ? mot(etatRdv, tot('rdv'), rdvAttendus ?? 0, Math.max(1.5, (rdvAttendus ?? 0) * 0.2)) : 'Total de la journée'}>
          <ul>
            {a.setters.map(x => (
              <li key={x.id} className="grid grid-cols-[74px_1fr_44px] items-center gap-2 py-1.5 text-[13px]" title={`${x.appels} appels, ${x.contacts} contacts${x.rebook ? `, ${x.rebook} rebooks` : ''}`}>
                <span className="truncate text-gray-800">{x.nom}</span>
                <span className="h-1.5 overflow-hidden rounded-full bg-gray-100" aria-hidden><span className={cn('block h-full rounded-full', x.cible && x.rdv >= x.cible ? 'bg-emerald-600' : 'bg-violet-600')} style={{ width: `${Math.min(1, x.rdv / (x.cible || maxRdv)) * 100}%` }} /></span>
                <span className="text-right tabular-nums text-gray-500"><b className="font-semibold text-gray-900">{x.rdv}</b>{x.cible > 0 && ` / ${x.cible}`}</span>
              </li>
            ))}
          </ul>
        </Colonne>

        <Colonne titre="RDV confirmés restants" valeur={String(restants.length)} sur={a.appels.length ? `/ ${a.appels.length}` : undefined} etat={nonConfirmes ? 'moyen' : 'neutre'}
          note={!a.appels.length ? 'Rien à l’agenda aujourd’hui' : nonConfirmes ? `${nonConfirmes} à confirmer, ${passes} passé${s(passes)}` : aVenir.length ? `${passes} déjà passé${s(passes)}` : 'Tous les appels sont passés'}>
          {aVenir.length > 0 ? (
            <>
              <ul>
                {parCloser.map(x => (
                  <li key={x.nom} className="grid grid-cols-[1fr_auto_44px] items-baseline gap-3 py-1.5 text-[13px]">
                    <span className={cn('truncate', x.n ? 'text-gray-900' : 'text-gray-500')}>{x.nom}</span>
                    <span className="text-[12px] tabular-nums text-gray-500">{x.prochain ? `à ${heure(x.prochain)}` : x.total ? 'terminé' : ''}</span>
                    <span className="text-right tabular-nums text-gray-500"><b className={cn('font-semibold', x.n ? 'text-gray-900' : 'text-gray-500')}>{x.n}</b>{x.total > 0 && ` / ${x.total}`}</span>
                  </li>
                ))}
              </ul>
              {heures && (
                <ul className="mt-1 border-t border-black/[0.06] pt-1">
                  {aVenir.map(r => (
                    <li key={r.id} className="flex items-baseline gap-2 py-1 text-[12.5px]" title={r.setter ? `Setter : ${r.setter}` : undefined}>
                      <span className="w-[52px] shrink-0 font-semibold tabular-nums text-gray-900">{heure(r.debut)}</span>
                      <span className="min-w-0 flex-1 truncate text-gray-700">{r.prospect}{!r.confirme && ' (à confirmer)'}</span>
                      <span className="shrink-0 text-gray-600">{r.closer ?? '?'}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-1 flex gap-4 text-[12.5px] font-medium text-violet-700">
                <button type="button" aria-expanded={heures} onClick={() => setHeures(!heures)} className="hover:underline">{heures ? 'Cacher les heures' : 'Voir les heures'}</button>
                <Link href="/plan" className="hover:underline">Plan du jour</Link>
              </p>
            </>
          ) : a.prochaine ? (
            <>
              <p className="py-1.5 text-[13px] text-gray-700"><span className="first-letter:uppercase inline-block">{jourCourt(a.prochaine.jour)}</span> : <b className="font-semibold text-gray-900">{a.prochaine.rdv} RDV confirmé{s(a.prochaine.rdv)}</b></p>
              <ul>{a.prochaine.parCloser.map(x => <li key={x.nom} className="flex justify-between py-1 text-[13px]"><span className={x.rdv ? 'text-gray-900' : 'text-gray-500'}>{x.nom}</span><span className={cn('font-semibold tabular-nums', x.rdv ? 'text-gray-900' : 'text-gray-500')}>{x.rdv}</span></li>)}</ul>
            </>
          ) : null}
        </Colonne>
      </div>

      <dl className="flex flex-wrap gap-x-8 gap-y-2 border-t border-black/[0.07] bg-gray-50/70 px-5 py-3 text-[13px]">
        {petits.map(([l, v, d]) => (
          <div key={l} className="flex items-baseline gap-1.5">
            <dt className="text-gray-600">{l}</dt>
            <dd className="tabular-nums text-gray-500"><b className="font-semibold text-gray-900">{v}</b>{d && ` (${d})`}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
