'use client'
// Les chiffres de la journée, en haut du Dashboard. Les appels restants suivent l'heure sans recharger la page.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import type { Aujourdhui, Provenance } from '@/lib/aujourdhui'

const TZ = 'America/Toronto'
const argent = (n: number) => `${Math.round(n).toLocaleString('fr-CA')} $`
const s = (n: number) => (n > 1 ? 's' : '')
const heure = (iso: string) => new Intl.DateTimeFormat('fr-CA', { hour: 'numeric', minute: '2-digit', timeZone: TZ }).format(new Date(iso))
const jourLong = (j: string) => new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(j + 'T00:00:00Z'))
const carte = 'rounded-[22px] bg-white p-6 sm:p-7 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const COULEUR: Record<Provenance, string> = {
  'Nouvelles ventes, webinaire': 'bg-violet-700', 'Nouvelles ventes, VSL': 'bg-violet-400', 'Nouvelles ventes, autre': 'bg-gray-400',
  'Versements récurrents': 'bg-emerald-600', Alveo: 'bg-amber-500',
}

/** Liste courte : les premières lignes, puis un bouton pour voir le reste. */
function Liste<T>({ items, max, vide, ligne }: { items: T[]; max: number; vide: string; ligne: (x: T) => React.ReactNode }) {
  const [tout, setTout] = useState(false)
  if (!items.length) return <p className="mt-5 text-[14px] text-gray-500">{vide}</p>
  return (
    <>
      <ul className="mt-4 divide-y divide-black/[0.05]">{(tout ? items : items.slice(0, max)).map(ligne)}</ul>
      {items.length > max && <button type="button" onClick={() => setTout(!tout)} className="mt-2 text-[13px] font-medium text-violet-700 hover:underline">{tout ? 'Voir moins' : `Voir les ${items.length}`}</button>}
    </>
  )
}

function Chiffre({ titre, valeur, suite, lien }: { titre: string; valeur: string; suite?: string; lien?: { href: string; label: string } }) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[15px] font-semibold text-gray-700">{titre}</h3>
        {lien && <Link href={lien.href} className="shrink-0 text-[13px] font-medium text-violet-700 hover:underline">{lien.label}</Link>}
      </div>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2.5">
        <span className="text-[48px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-gray-900 sm:text-[56px]">{valeur}</span>
        {suite && <span className="text-[16px] tabular-nums text-gray-500">{suite}</span>}
      </p>
    </>
  )
}

export default function AujourdhuiView({ a }: { a: Aujourdhui }) {
  const [tic, setTic] = useState<number | null>(null)
  useEffect(() => { const t = setInterval(() => setTic(Date.now()), 20_000); return () => clearInterval(t) }, [])
  const maintenant = Math.max(tic ?? 0, Date.parse(a.maintenant))

  const sources = new Map<Provenance, { montant: number; nb: number }>()
  for (const p of a.cash.paiements) { const x = sources.get(p.provenance) ?? { montant: 0, nb: 0 }; sources.set(p.provenance, { montant: x.montant + p.montant, nb: x.nb + 1 }) }
  const parts = [...sources.entries()].sort((x, y) => y[1].montant - x[1].montant)

  const restants = a.appels.filter(x => Date.parse(x.debut) > maintenant)
  const passes = a.appels.length - restants.length
  const absentes = a.appels.filter(x => x.absente).length
  const parCloser = [...new Set(restants.map(x => x.closer ?? 'Sans closer'))].map(c => ({ c, n: restants.filter(x => (x.closer ?? 'Sans closer') === c).length })).sort((x, y) => y.n - x.n)

  const tot = (k: 'rdv' | 'cible' | 'appels' | 'contacts' | 'confirmations' | 'rebook') => a.setters.reduce((t, x) => t + x[k], 0)
  const maxRdv = Math.max(1, ...a.setters.map(x => x.rdv))
  const attendu = a.attendus.reduce((t, x) => t + x.montant, 0)
  const valeur = a.deals.reduce((t, d) => t + d.valeur, 0)

  const petits: { l: string; v: string; d: string }[] = [
    { l: 'Versements encore attendus', v: argent(attendu), d: a.attendus.length ? a.attendus.map(x => x.client).join(', ') : 'Rien d’autre de prévu aujourd’hui' },
    { l: 'Valeur vendue', v: argent(valeur), d: a.deals.length ? `${argent(a.deals.reduce((t, d) => t + d.paye, 0))} déjà payés` : 'Aucune vente pour l’instant' },
    { l: 'Appels des setters', v: tot('appels').toLocaleString('fr-CA'), d: `${tot('contacts')} contact${s(tot('contacts'))}` },
    ...(a.jourWebi ? [{ l: 'Confirmations au webinaire', v: String(tot('confirmations')), d: a.setters.filter(x => x.confirmations).map(x => `${x.nom} ${x.confirmations}`).join(', ') || 'Aucune pour l’instant' }] : []),
    { l: 'Absentes et annulations', v: String(absentes + a.annules), d: `${absentes} absente${s(absentes)}, ${a.annules} annulé${s(a.annules)}` },
    ...(a.prochaine ? [{ l: 'Prochaine journée d’appels', v: `${a.prochaine.rdv} RDV`, d: jourLong(a.prochaine.jour) }] : []),
  ]

  return (
    <section aria-label="Aujourd’hui" className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className={carte}>
          <Chiffre titre="Cash collecté" valeur={argent(a.cash.total)} suite={`${a.cash.paiements.length} paiement${s(a.cash.paiements.length)}, avant taxes`} lien={{ href: '/cash', label: 'Cash' }} />
          {a.cash.total > 0 && parts.length > 0 && (
            <>
              <div className="mt-5 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>{parts.map(([p, x]) => <span key={p} className={COULEUR[p]} style={{ width: `${(x.montant / a.cash.total) * 100}%` }} />)}</div>
              <ul className="mt-3 space-y-1.5">
                {parts.map(([p, x]) => (
                  <li key={p} className="flex items-center justify-between gap-3 text-[14px]">
                    <span className="flex items-center gap-2 text-gray-700"><span className={cn('h-2.5 w-2.5 rounded-full', COULEUR[p])} />{p} <span className="text-gray-500">({x.nb})</span></span>
                    <span className="font-semibold tabular-nums text-gray-900">{argent(x.montant)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <Liste items={a.cash.paiements} max={4} vide="Aucun paiement reçu pour l’instant." ligne={p => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0"><span className="block truncate text-[14px] font-medium text-gray-900">{p.client}</span><span className="block truncate text-[12.5px] text-gray-500">{[p.provenance, p.closer && `closer ${p.closer}`].filter(Boolean).join(', ')}</span></span>
              <span className="shrink-0 text-[14px] tabular-nums text-gray-700">{argent(p.montant)}</span>
            </li>
          )} />
        </div>

        <div className={carte}>
          <Chiffre titre="Deals closés" valeur={String(a.deals.length)} suite={a.cibleDeals ? `sur ${a.cibleDeals} visés` : undefined} />
          <Liste items={a.deals} max={6} vide="Aucun deal closé pour l’instant." ligne={d => (
            <li key={d.id} className="flex items-start justify-between gap-3 py-3">
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold text-gray-900">{d.client}</span>
                <span className="block text-[13px] text-gray-600">Closer : <b className="font-semibold text-gray-900">{d.closer ?? 'à confirmer'}</b> · Setter : <b className="font-semibold text-gray-900">{d.setter ?? 'à confirmer'}</b></span>
              </span>
              <span className="shrink-0 text-right"><span className="block text-[15px] font-semibold tabular-nums text-gray-900">{argent(d.valeur)}</span><span className="block text-[12.5px] tabular-nums text-gray-500">{argent(d.paye)} payés{d.source ? `, ${d.source}` : ''}</span></span>
            </li>
          )} />
        </div>

        <div className={carte}>
          <Chiffre titre="Rendez-vous bookés" valeur={String(tot('rdv'))} suite={tot('cible') ? `sur ${tot('cible')} visés` : undefined} />
          <ul className="mt-5 space-y-4">
            {a.setters.map(x => {
              const ok = x.cible > 0 && x.rdv >= x.cible
              return (
                <li key={x.id}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[15px] font-semibold text-gray-900">{x.nom}</span>
                    <span className="text-[14px] tabular-nums text-gray-500"><b className="text-[19px] font-semibold text-gray-900">{x.rdv}</b>{x.cible > 0 && ` / ${x.cible}`}</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-100" aria-hidden><div className={cn('h-full rounded-full', ok ? 'bg-emerald-600' : 'bg-violet-600')} style={{ width: `${Math.min(1, x.rdv / (x.cible || maxRdv)) * 100}%` }} /></div>
                  <p className="mt-1 text-[12.5px] tabular-nums text-gray-500">{x.appels} appel{s(x.appels)}, {x.contacts} contact{s(x.contacts)}{x.rebook > 0 && `, ${x.rebook} rebook${s(x.rebook)}`}</p>
                </li>
              )
            })}
          </ul>
        </div>

        <div className={carte}>
          <Chiffre titre="Appels de vente restants" valeur={String(restants.length)} suite={a.appels.length ? `sur ${a.appels.length} aujourd’hui` : undefined} lien={{ href: '/plan', label: 'Plan du jour' }} />
          {a.appels.length > 0 && (
            <>
              <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-gray-100" aria-hidden><div className="h-full rounded-full bg-violet-600" style={{ width: `${(passes / a.appels.length) * 100}%` }} /></div>
              <p className="mt-2 text-[13px] text-gray-600">{passes} déjà commencé{s(passes)} ou passé{s(passes)}{parCloser.length > 0 && `. À venir : ${parCloser.map(x => `${x.c} ${x.n}`).join(', ')}`}</p>
            </>
          )}
          <Liste items={restants} max={5} vide={a.appels.length ? 'Les appels de la journée sont tous passés.' : 'Aucun appel à l’agenda aujourd’hui.'} ligne={r => (
            <li key={r.id} className="flex items-center gap-4 py-2.5">
              <span className="w-[62px] shrink-0 text-[15px] font-semibold tabular-nums text-gray-900">{heure(r.debut)}</span>
              <span className="min-w-0"><span className="block truncate text-[14px] font-medium text-gray-900">{r.prospect}</span><span className="block truncate text-[12.5px] text-gray-500">{[r.closer && `closer ${r.closer}`, r.setter && `setter ${r.setter}`].filter(Boolean).join(', ')}</span></span>
            </li>
          )} />
          {restants.length === 0 && a.prochaine && <p className="mt-3 text-[15px] text-gray-700">Prochaine journée d&apos;appels : <b className="font-semibold text-gray-900">{jourLong(a.prochaine.jour)}, {a.prochaine.rdv} RDV</b></p>}
          {a.agendaMaj && <p className="mt-4 text-[12.5px] text-gray-500">Agenda GHL mis à jour à {heure(a.agendaMaj)}</p>}
        </div>
      </div>

      <dl className={cn(carte, 'grid grid-cols-2 gap-x-6 gap-y-6 md:grid-cols-3', petits.length > 5 ? 'xl:grid-cols-6' : 'xl:grid-cols-5')}>
        {petits.map(x => (
          <div key={x.l} className="min-w-0">
            <dt className="text-[13px] text-gray-600">{x.l}</dt>
            <dd className="mt-1 text-[22px] font-semibold tracking-tight tabular-nums text-gray-900">{x.v}</dd>
            <dd className="mt-0.5 line-clamp-2 text-[12.5px] text-gray-500" title={x.d}>{x.d}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
