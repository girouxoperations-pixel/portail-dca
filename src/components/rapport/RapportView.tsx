'use client'

import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ChevronLeft, ChevronRight, ShoppingBag, RefreshCw, Landmark, Undo2, Inbox, Banknote, Flag, PencilLine,
  CircleAlert, CheckCircle2, ExternalLink,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import ExportCsvButton from '@/components/ui/ExportCsvButton'
import { argent, type Rapport, type Categorie, type Evenement } from '@/lib/rapport'
import { marquerRapportVu } from '@/app/(portal)/rapport/actions'

const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const plus = (s: string, n: number) => { const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const jourLong = (s: string) => new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
const jourCourt = (s: string) => new Intl.DateTimeFormat('fr-CA', { weekday: 'narrow', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z')).toUpperCase()
const heure = (iso: string | null) => iso ? new Intl.DateTimeFormat('fr-CA', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Toronto' }).format(new Date(iso)) : ''
const k = (v: number) => (v >= 1000 ? `${(v / 1000).toLocaleString('fr-CA', { maximumFractionDigits: 1 })} k$` : `${Math.round(v)} $`)

const CATS: Record<Categorie, { nom: string; icon: typeof ShoppingBag; couleur: string }> = {
  vente:         { nom: 'Ventes',              icon: ShoppingBag, couleur: 'bg-emerald-50 text-emerald-600' },
  recurrent:     { nom: 'Récurrents',          icon: RefreshCw,   couleur: 'bg-sky-50 text-sky-600' },
  alveo:         { nom: 'Alveo',               icon: Landmark,    couleur: 'bg-indigo-50 text-indigo-600' },
  paiement:      { nom: 'Paiements reçus',     icon: Inbox,       couleur: 'bg-teal-50 text-teal-600' },
  paie:          { nom: 'Paie',                icon: Banknote,    couleur: 'bg-violet-50 text-violet-600' },
  remboursement: { nom: 'Remboursements',      icon: Undo2,       couleur: 'bg-rose-50 text-rose-600' },
  verif:         { nom: 'Signalements',        icon: Flag,        couleur: 'bg-amber-50 text-amber-600' },
  modif:         { nom: 'Modifications',       icon: PencilLine,  couleur: 'bg-gray-100 text-gray-600' },
}
const ORDRE: Categorie[] = ['vente', 'recurrent', 'alveo', 'paiement', 'paie', 'remboursement', 'verif', 'modif']

function Ligne({ e }: { e: Evenement }) {
  const c = CATS[e.cat]
  const Icone = c.icon
  return (
    <li className="flex gap-3.5 px-5 py-3.5">
      <span className={cn('mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full', c.couleur)}><Icone className="h-4 w-4" /></span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <p className="text-[14.5px] font-medium text-gray-900">
            {e.titre}
            {e.lien && <Link href={e.lien} className="ml-1.5 inline-flex align-middle text-gray-300 hover:text-violet-600" aria-label="Ouvrir"><ExternalLink className="h-3.5 w-3.5" /></Link>}
          </p>
          {e.montant !== undefined && e.montant !== 0 && (
            <span className={cn('shrink-0 text-[14.5px] font-semibold tabular-nums', e.signe === '+' ? 'text-emerald-700' : e.signe === '-' ? 'text-rose-600' : 'text-gray-900')}>
              {e.signe === '-' ? '−' : e.signe === '+' ? '+' : ''}{argent(e.montant)}
            </span>
          )}
        </div>
        {e.detail && <p className="mt-0.5 text-[13px] leading-snug text-gray-500">{e.detail}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-gray-400">
          {e.le && <span className="tabular-nums">{heure(e.le)}</span>}
          {e.qui && <span>{e.qui}</span>}
          {e.aVerifier && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-700"><CircleAlert className="h-3 w-3" />{e.aVerifier}</span>}
        </div>
      </div>
    </li>
  )
}

export default function RapportView({ r, aujourdhui }: { r: Rapport; aujourdhui: string }) {
  const router = useRouter()
  const [filtre, setFiltre] = useState<Categorie | 'tout' | 'verifier'>('tout')
  const [note, setNote] = useState(r.vu?.note ?? '')
  const [enCours, demarrer] = useTransition()
  const [erreur, setErreur] = useState('')
  const lien = (d: string) => `/rapport?d=${d}`
  const t = r.totaux

  const comptes = useMemo(() => {
    const m = new Map<Categorie, number>()
    for (const e of r.evenements) m.set(e.cat, (m.get(e.cat) ?? 0) + 1)
    return m
  }, [r.evenements])
  const liste = r.evenements.filter(e => filtre === 'tout' ? true : filtre === 'verifier' ? !!e.aVerifier : e.cat === filtre)
  const max = Math.max(1, ...r.jours.map(j => j.cash))

  const marquer = (vu: boolean) => demarrer(async () => {
    setErreur('')
    try { await marquerRapportVu(r.jour, vu, note); router.refresh() } catch (e) { setErreur((e as Error).message) }
  })

  const tuiles = [
    { titre: 'Cash entré', valeur: argent(t.cash), sous: 'ventes, récurrents et Alveo' },
    { titre: 'Ventes', valeur: String(t.ventes.n), sous: `${argent(t.ventes.collecte)} collecté · ${argent(t.ventes.vendu)} vendu` },
    { titre: 'Récurrents reçus', valeur: String(t.recurrents.n), sous: argent(t.recurrents.montant) },
    { titre: 'Dépôts Alveo', valeur: argent(t.alveo.montant), sous: `${t.alveo.n} dépôt${t.alveo.n > 1 ? 's' : ''}` },
    { titre: 'Remboursements', valeur: argent(t.remboursements.montant), sous: `${t.remboursements.n} remboursement${t.remboursements.n > 1 ? 's' : ''}`, rouge: t.remboursements.n > 0 },
    { titre: 'Ajouté à la paie', valeur: argent(t.paie.montant), sous: `${t.paie.n} ligne${t.paie.n > 1 ? 's' : ''} de commission ou bonus` },
  ]

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-5 py-8 sm:px-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-semibold tracking-tight text-gray-900">Rapport du jour</h1>
          <p className="text-[14px] text-gray-500 first-letter:uppercase">{jourLong(r.jour)}{r.jour === aujourdhui ? ' · en cours' : ''}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Link href={lien(plus(r.jour, -1))} className="rounded-full bg-white p-2 shadow-sm ring-1 ring-black/[0.06]" aria-label="Jour précédent"><ChevronLeft className="h-4 w-4" /></Link>
          <input type="date" value={r.jour} max={aujourdhui} onChange={e => e.target.value && router.push(lien(e.target.value))}
            className="rounded-full bg-white px-3.5 py-1.5 text-[13px] font-medium shadow-sm ring-1 ring-black/[0.06]" />
          {r.jour !== aujourdhui && <Link href={lien(aujourdhui)} className="rounded-full bg-white px-3.5 py-1.5 text-[13px] font-medium shadow-sm ring-1 ring-black/[0.06]">Aujourd&apos;hui</Link>}
          {r.jour < aujourdhui && <Link href={lien(plus(r.jour, 1))} className="rounded-full bg-white p-2 shadow-sm ring-1 ring-black/[0.06]" aria-label="Jour suivant"><ChevronRight className="h-4 w-4" /></Link>}
        </div>
      </div>

      {/* Les 14 derniers jours : cash entré par jour, un clic ouvre la journée */}
      <div className={cn(carte, 'px-5 pb-3 pt-4')}>
        <p className="mb-2 text-[12px] font-medium text-gray-500">Cash entré, 14 derniers jours</p>
        <div className="flex h-24 items-end gap-1.5">
          {r.jours.map(j => (
            <Link key={j.jour} href={lien(j.jour)} title={`${j.jour} · ${argent(j.cash)}`} className="group flex flex-1 flex-col items-center gap-1">
              <span className={cn('hidden text-[10px] tabular-nums sm:block', j.jour === r.jour ? 'font-semibold text-gray-900' : 'text-gray-400')}>{j.cash ? k(j.cash) : ''}</span>
              <span className={cn('w-full rounded-md transition-colors', j.jour === r.jour ? 'bg-violet-600' : 'bg-violet-200 group-hover:bg-violet-300')} style={{ height: `${Math.max(3, (j.cash / max) * 60)}px` }} />
              <span className={cn('text-[10px]', j.jour === r.jour ? 'font-semibold text-gray-900' : 'text-gray-400')}>{jourCourt(j.jour)}</span>
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {tuiles.map(x => (
          <div key={x.titre} className={cn(carte, 'p-5')}>
            <p className="text-[13px] font-medium text-gray-500">{x.titre}</p>
            <p className={cn('mt-1 text-[26px] font-semibold tabular-nums tracking-tight', x.rouge ? 'text-rose-600' : 'text-gray-900')}>{x.valeur}</p>
            <p className="mt-0.5 text-[12.5px] text-gray-500">{x.sous}</p>
          </div>
        ))}
      </div>

      {/* Vérification de la journée */}
      <div className={cn(carte, 'flex flex-wrap items-center gap-3 p-4 pl-5')}>
        {r.vu ? (
          <>
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <p className="flex-1 text-[14px] text-gray-700">
              Journée vérifiée par <span className="font-medium">{r.vu.par}</span> à {heure(r.vu.le)}{r.vu.note ? <> · <span className="text-gray-500">{r.vu.note}</span></> : null}
            </p>
            <button onClick={() => marquer(false)} disabled={enCours} className="rounded-full px-3.5 py-1.5 text-[13px] font-medium text-gray-500 hover:bg-gray-100">Retirer</button>
          </>
        ) : (
          <>
            {t.aVerifier > 0
              ? <span className="inline-flex items-center gap-1.5 text-[14px] font-medium text-amber-700"><CircleAlert className="h-4 w-4" />{t.aVerifier} élément{t.aVerifier > 1 ? 's' : ''} à vérifier</span>
              : <span className="text-[14px] text-gray-500">Rien d&apos;inhabituel aujourd&apos;hui.</span>}
            <input value={note} onChange={e => setNote(e.target.value)} placeholder="Note (facultatif)"
              className="min-w-[160px] flex-1 rounded-[12px] border border-black/[0.1] px-3 py-1.5 text-[13.5px]" />
            <button onClick={() => marquer(true)} disabled={enCours} className="rounded-full bg-gray-900 px-4 py-1.5 text-[13px] font-medium text-white disabled:opacity-50">
              {enCours ? '…' : 'Marquer la journée vérifiée'}
            </button>
          </>
        )}
        {erreur && <p className="w-full text-[13px] text-rose-600">{erreur}</p>}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => setFiltre('tout')} className={cn('rounded-full px-3.5 py-1.5 text-[13px] font-medium', filtre === 'tout' ? 'bg-gray-900 text-white' : 'bg-black/[0.05] text-gray-700')}>Tout · {r.evenements.length}</button>
          {t.aVerifier > 0 && <button onClick={() => setFiltre('verifier')} className={cn('rounded-full px-3.5 py-1.5 text-[13px] font-medium', filtre === 'verifier' ? 'bg-amber-600 text-white' : 'bg-amber-50 text-amber-800')}>À vérifier · {t.aVerifier}</button>}
          {ORDRE.filter(c => comptes.get(c)).map(c => (
            <button key={c} onClick={() => setFiltre(c)} className={cn('rounded-full px-3.5 py-1.5 text-[13px] font-medium', filtre === c ? 'bg-gray-900 text-white' : 'bg-black/[0.05] text-gray-700')}>
              {CATS[c].nom} · {comptes.get(c)}
            </button>
          ))}
        </div>
        <ExportCsvButton filename={`rapport-${r.jour}`} data={liste.map(e => ({
          heure: heure(e.le), categorie: CATS[e.cat].nom, titre: e.titre, detail: e.detail, montant: e.montant ?? '', sens: e.signe ?? '', par: e.qui ?? '', a_verifier: e.aVerifier ?? '',
        }))} />
      </div>

      <div className={carte}>
        {liste.length === 0
          ? <p className="px-5 py-12 text-center text-[14px] text-gray-500">Aucune activité{filtre === 'tout' ? ' cette journée.' : ' dans cette catégorie.'}</p>
          : <ul className="divide-y divide-black/[0.05]">{liste.map(e => <Ligne key={e.cle} e={e} />)}</ul>}
      </div>

      <p className="text-[12px] text-gray-400">
        Les ventes, récurrents et dépôts Alveo sont classés selon leur date de transaction. Les ajouts à la paie, validations, signalements et modifications
        sont classés selon le moment où ils ont été faits. Les modifications et suppressions sont notées depuis le 28 décembre 2026.
      </p>
    </div>
  )
}
