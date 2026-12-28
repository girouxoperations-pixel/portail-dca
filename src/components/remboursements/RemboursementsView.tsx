'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'
import ExportCsvButton from '@/components/ui/ExportCsvButton'
import { CATEGORIES_REMBOURSEMENT, nomCategorie } from '@/lib/remboursementsCommun'
import type { DonneesRemb, Barre, Periode, LigneRemb } from '@/lib/remboursements'
import { classerRemboursement } from '@/app/(portal)/remboursements/actions'

const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const argent = (v: number | null) => (v === null ? '—' : `${Math.round(v).toLocaleString('fr-CA')} $`)
const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)} %`)
const date = (s: string | null) => (s ? new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z')) : '—')
const PERIODES: { cle: Periode; nom: string; avant: string }[] = [
  { cle: '30', nom: '30 jours', avant: 'les 30 jours précédents' }, { cle: '90', nom: '90 jours', avant: 'les 90 jours précédents' },
  { cle: 'annee', nom: 'Cette année', avant: 'la même durée avant' }, { cle: 'tout', nom: 'Tout', avant: '' },
]

/** Barres horizontales d'une seule couleur : la longueur dit la quantité, le texte dit le chiffre. */
function Barres({ items, valeur, etiquette }: { items: Barre[]; valeur: (b: Barre) => number; etiquette: (b: Barre) => string }) {
  const max = Math.max(1e-9, ...items.map(valeur))
  return (
    <ul className="space-y-2.5">
      {items.map(b => (
        <li key={b.cle} title={etiquette(b)}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[13.5px]">
            <span className={cn('truncate', b.cle === 'non_classe' ? 'text-gray-400' : 'text-gray-800')}>{b.nom}</span>
            <span className="shrink-0 tabular-nums text-gray-500">{etiquette(b)}</span>
          </div>
          <div className="h-2 rounded-full bg-black/[0.05]">
            <div className={cn('h-2 rounded-full', b.cle === 'non_classe' ? 'bg-gray-300' : 'bg-violet-500')} style={{ width: `${Math.max(valeur(b) > 0 ? 2 : 0, (valeur(b) / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

function Tuile({ titre, valeur, sous }: { titre: string; valeur: string; sous: string }) {
  return (
    <div className={cn(carte, 'p-4')}>
      <p className="text-[12.5px] font-medium text-gray-500">{titre}</p>
      <p className="mt-0.5 text-[24px] font-semibold tabular-nums tracking-tight text-gray-900">{valeur}</p>
      <p className="text-[12px] text-gray-500">{sous}</p>
    </div>
  )
}

function LigneListe({ l }: { l: LigneRemb }) {
  const router = useRouter()
  const [cat, setCat] = useState(l.categorie ?? '')
  const [enCours, demarrer] = useTransition()
  const [erreur, setErreur] = useState('')
  const changer = (v: string) => {
    const avant = cat
    setCat(v)
    demarrer(async () => {
      try { await classerRemboursement(l.id, v); setErreur(''); router.refresh() } catch (e) { setCat(avant); setErreur((e as Error).message) }
    })
  }
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-3 sm:grid-cols-[1.4fr_1fr_1fr_auto]">
      <div className="min-w-0">
        <Link href={`/fiche?nom=${encodeURIComponent(l.client)}`} className="block truncate text-[14.5px] font-medium text-gray-900 hover:text-violet-700">{l.client}</Link>
        <p className="truncate text-[12.5px] text-gray-500">{date(l.dateVente)} → {date(l.dateRemb)}{l.jours !== null ? ` · ${l.jours} jour${l.jours > 1 ? 's' : ''}` : ''} · closer {l.closer}</p>
      </div>
      <p className="order-3 col-span-2 text-[12.5px] text-gray-500 sm:order-none sm:col-span-1">{l.etape}</p>
      <div className="order-4 col-span-2 sm:order-none sm:col-span-1">
        <select value={cat} onChange={e => changer(e.target.value)} disabled={enCours}
          className={cn('w-full rounded-full border-0 px-3 py-1.5 text-[13px] font-medium', cat ? 'bg-black/[0.05] text-gray-800' : 'bg-amber-50 text-amber-800')}>
          <option value="">Choisir la raison…</option>
          {CATEGORIES_REMBOURSEMENT.map(c => <option key={c.cle} value={c.cle}>{c.nom}</option>)}
        </select>
        {l.raison && <p className="mt-1 truncate px-1 text-[12px] text-gray-400">{l.raison}</p>}
        {erreur && <p className="mt-1 px-1 text-[12px] text-rose-600">{erreur}</p>}
      </div>
      <div className="text-right">
        <p className="text-[14.5px] font-semibold tabular-nums text-rose-600">{l.montant !== null ? `−${argent(l.montant)}` : '—'}</p>
        {l.pctPrix !== null && <p className="text-[12px] tabular-nums text-gray-400">{pct(l.pctPrix)} du prix</p>}
      </div>
    </li>
  )
}

export default function RemboursementsView({ d }: { d: DonneesRemb }) {
  const [onglet, setOnglet] = useState<'closers' | 'setters' | 'sources' | 'methodes'>('closers')
  const [nonClassesSeulement, setNonClassesSeulement] = useState(false)
  const p = PERIODES.find(x => x.cle === d.periode)!
  const ecart = d.n - d.avant.n
  const maxMois = Math.max(1, ...d.mois.map(m => m.n))
  const chezQui = d[onglet]
  const liste = nonClassesSeulement ? d.lignes.filter(l => !l.categorie) : d.lignes
  const moisNom = (m: string) => new Intl.DateTimeFormat('fr-CA', { month: 'short', timeZone: 'UTC' }).format(new Date(m + '-01T00:00:00Z')).replace('.', '')

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-5 py-8 sm:px-8 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] font-semibold tracking-tight text-gray-900">Remboursements</h1>
        <div className="flex rounded-full bg-black/[0.05] p-1">
          {PERIODES.map(x => (
            <Link key={x.cle} href={`/remboursements?p=${x.cle}`} className={cn('rounded-full px-3.5 py-1.5 text-[13px] font-medium', x.cle === d.periode ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600')}>{x.nom}</Link>
          ))}
        </div>
      </div>

      {/* La réponse d'abord */}
      <div className="px-1">
        <p className="text-[26px] font-semibold leading-tight tracking-tight text-gray-900 sm:text-[30px]">
          {d.n} remboursement{d.n > 1 ? 's' : ''}, {argent(d.total)} remboursés avant taxes.
        </p>
        <p className="mt-1 text-[16px] text-gray-500">
          {d.taux !== null && <>{pct(d.taux)} des {d.ventes} ventes de la période ont été remboursées. </>}
          {d.periode !== 'tout' && (ecart === 0 ? `Autant que ${p.avant}.` : `${Math.abs(ecart)} de ${ecart > 0 ? 'plus' : 'moins'} que ${p.avant} (${d.avant.n}).`)}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tuile titre="Remboursement moyen" valeur={argent(d.moyenne)} sous="avant taxes" />
        <Tuile titre="Délai médian" valeur={d.medianeJours === null ? '—' : `${Math.round(d.medianeJours)} jours`} sous="entre l’achat et le remboursement" />
        <Tuile titre="Dans les 10 jours" valeur={pct(d.pctDix)} sous="remboursement complet prévu au contrat" />
        <Tuile titre="Part du prix remboursée" valeur={pct(d.pctPrix)} sous="en moyenne, par cliente" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className={cn(carte, 'p-5')}>
          <p className="text-[17px] font-semibold text-gray-900">Quand elles partent</p>
          <p className="mb-4 text-[13px] text-gray-500">Jours entre l’achat et le remboursement</p>
          <Barres items={d.delais} valeur={b => b.n} etiquette={b => `${b.n}`} />
        </div>
        <div className={cn(carte, 'p-5')}>
          <p className="text-[17px] font-semibold text-gray-900">À quelle étape</p>
          <p className="mb-4 text-[13px] text-gray-500">Dernière rencontre faite avant le remboursement</p>
          <Barres items={d.etapes} valeur={b => b.n} etiquette={b => `${b.n} · ${argent(b.montant ?? 0)}`} />
        </div>
      </div>

      <div className={cn(carte, 'p-5')}>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-[17px] font-semibold text-gray-900">Pourquoi</p>
            <p className="text-[13px] text-gray-500">Raison du remboursement, par catégorie</p>
          </div>
          {d.nonClasses > 0 && (
            <button onClick={() => { setNonClassesSeulement(true); document.getElementById('liste')?.scrollIntoView({ behavior: 'smooth' }) }}
              className="rounded-full bg-amber-50 px-3.5 py-1.5 text-[13px] font-medium text-amber-800">
              {d.nonClasses} à classer
            </button>
          )}
        </div>
        <Barres items={d.raisons} valeur={b => b.n} etiquette={b => `${b.n} · ${d.n ? Math.round((b.n / d.n) * 100) : 0} % · ${argent(b.montant ?? 0)}`} />
      </div>

      <div className={cn(carte, 'p-5')}>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[17px] font-semibold text-gray-900">Chez qui</p>
            <p className="text-[13px] text-gray-500">Part des ventes de la période remboursées à ce jour (3 ventes ou plus)</p>
          </div>
          <div className="flex rounded-full bg-black/[0.05] p-1">
            {([['closers', 'Closers'], ['setters', 'Setters'], ['sources', 'Source'], ['methodes', 'Paiement']] as const).map(([k, n]) => (
              <button key={k} onClick={() => setOnglet(k)} className={cn('rounded-full px-3 py-1 text-[13px] font-medium', onglet === k ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600')}>{n}</button>
            ))}
          </div>
        </div>
        {chezQui.length
          ? <Barres items={chezQui} valeur={b => b.taux ?? 0} etiquette={b => `${pct(b.taux ?? null)} · ${b.n} sur ${b.total}`} />
          : <p className="text-[13.5px] text-gray-500">Pas assez de ventes dans la période.</p>}
      </div>

      <div className={cn(carte, 'p-5')}>
        <p className="text-[17px] font-semibold text-gray-900">Sur 12 mois</p>
        <p className="mb-4 text-[13px] text-gray-500">Nombre de remboursements par mois</p>
        <div className="flex h-40 items-end gap-2">
          {d.mois.map(m => (
            <div key={m.mois} className="group relative flex flex-1 flex-col items-center gap-1" title={`${m.mois} · ${m.n} remboursement${m.n > 1 ? 's' : ''} · ${argent(m.montant)}${m.taux !== null ? ` · ${pct(m.taux)} des ventes du mois` : ''}`}>
              <span className="text-[11px] tabular-nums text-gray-500">{m.n || ''}</span>
              <span className="w-full rounded-t-[4px] bg-violet-500 transition-opacity group-hover:opacity-80" style={{ height: `${(m.n / maxMois) * 110}px` }} />
              <span className="text-[11px] text-gray-400">{moisNom(m.mois)}</span>
            </div>
          ))}
        </div>
      </div>

      <div id="liste" className={carte}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-2 pt-4">
          <p className="text-[17px] font-semibold text-gray-900">{nonClassesSeulement ? 'À classer' : 'Tous les remboursements'} <span className="font-normal text-gray-400">· {liste.length}</span></p>
          <div className="flex items-center gap-2">
            {d.nonClasses > 0 && (
              <button onClick={() => setNonClassesSeulement(v => !v)} className="rounded-full bg-black/[0.05] px-3 py-1 text-[13px] font-medium text-gray-700">
                {nonClassesSeulement ? 'Voir tout' : `Seulement les ${d.nonClasses} à classer`}
              </button>
            )}
            <ExportCsvButton filename={`remboursements-${d.debut}-${d.fin}`} data={liste.map(l => ({
              cliente: l.client, date_vente: l.dateVente ?? '', date_remboursement: l.dateRemb ?? '', jours: l.jours ?? '', etape: l.etape,
              montant_rembourse_avant_taxes: l.montant ?? '', part_du_prix: l.pctPrix === null ? '' : Math.round(l.pctPrix * 100), raison: nomCategorie(l.categorie), precision: l.raison ?? '', closer: l.closer, setter: l.setter,
            }))} />
          </div>
        </div>
        {liste.length
          ? <ul className="divide-y divide-black/[0.05]">{liste.map(l => <LigneListe key={l.id} l={l} />)}</ul>
          : <p className="px-5 py-10 text-center text-[14px] text-gray-500">Aucun remboursement dans la période.</p>}
      </div>
    </div>
  )
}
