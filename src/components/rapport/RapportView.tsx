'use client'

import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ChevronLeft, ChevronRight, ChevronDown, ShoppingBag, RefreshCw, Landmark, Undo2, Inbox, Banknote, Flag, PencilLine,
  Check, CheckCircle2, ArrowUpRight,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import ExportCsvButton from '@/components/ui/ExportCsvButton'
import { argent, plus, type Rapport, type Categorie, type Evenement } from '@/lib/rapport'
import { reglerElement, annulerReglement } from '@/app/(portal)/rapport/actions'

const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const fmt = (s: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-CA', { ...o, timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
const heure = (iso: string | null) => iso ? new Intl.DateTimeFormat('fr-CA', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Toronto' }).format(new Date(iso)) : ''
const maj = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const CATS: Record<Categorie, { nom: string; icon: typeof ShoppingBag; couleur: string }> = {
  vente:         { nom: 'Ventes',          icon: ShoppingBag, couleur: 'bg-emerald-50 text-emerald-600' },
  recurrent:     { nom: 'Récurrents',      icon: RefreshCw,   couleur: 'bg-sky-50 text-sky-600' },
  alveo:         { nom: 'Alveo',           icon: Landmark,    couleur: 'bg-indigo-50 text-indigo-600' },
  paiement:      { nom: 'Paiements reçus', icon: Inbox,       couleur: 'bg-teal-50 text-teal-600' },
  paie:          { nom: 'Paie',            icon: Banknote,    couleur: 'bg-violet-50 text-violet-600' },
  remboursement: { nom: 'Remboursements',  icon: Undo2,       couleur: 'bg-rose-50 text-rose-600' },
  verif:         { nom: 'Signalements',    icon: Flag,        couleur: 'bg-amber-50 text-amber-600' },
  modif:         { nom: 'Modifications',   icon: PencilLine,  couleur: 'bg-gray-100 text-gray-600' },
}
const ORDRE: Categorie[] = ['vente', 'recurrent', 'alveo', 'paiement', 'paie', 'remboursement', 'verif', 'modif']
const LIBELLE_ACTION = { ok: 'C’est voulu', commission: 'Créer la commission', signalement: 'Réglé' } as const

function Montant({ e }: { e: Evenement }) {
  if (!e.montant) return null
  return (
    <span className={cn('shrink-0 text-[14.5px] font-semibold tabular-nums', e.signe === '+' ? 'text-emerald-700' : e.signe === '-' ? 'text-rose-600' : 'text-gray-900')}>
      {e.signe === '-' ? '−' : e.signe === '+' ? '+' : ''}{argent(e.montant)}
    </span>
  )
}

/** Une ligne courte : le nom, un mot-clé et le montant. Le détail s'ouvre au toucher. */
function Ligne({ e, enAttente, children }: { e: Evenement; enAttente?: boolean; children?: React.ReactNode }) {
  const [ouvert, setOuvert] = useState(false)
  const c = CATS[e.cat]
  const Icone = c.icon
  return (
    <li className="px-5 py-3">
      <button onClick={() => setOuvert(o => !o)} className="flex w-full items-center gap-3 text-left">
        <span className={cn('inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full', c.couleur)}><Icone className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14.5px] font-medium text-gray-900">{e.nom}</span>
          <span className="block truncate text-[12.5px] text-gray-500">
            {enAttente && e.aRegler ? <span className="font-medium text-amber-700">{e.aRegler.raison}</span> : e.motCle}{e.paie ? ` · ${e.paie}` : ''}
          </span>
        </span>
        <Montant e={e} />
      </button>
      {ouvert && (
        <div className="ml-11 mt-2 space-y-1.5 text-[13px] text-gray-600">
          {e.detail && <p>{e.detail}</p>}
          <p className="text-[12px] text-gray-400">{[e.motCle, heure(e.le), e.qui].filter(Boolean).join(' · ')}</p>
          {e.regle && !enAttente && <p className="text-[12px] text-emerald-700">Réglé par {e.regle.par} à {heure(e.regle.le)}</p>}
          {e.lien && <Link href={e.lien} className="inline-flex items-center gap-0.5 text-[12.5px] font-medium text-violet-700">Ouvrir <ArrowUpRight className="h-3.5 w-3.5" /></Link>}
        </div>
      )}
      {children}
    </li>
  )
}

/** Un groupe repliable : « Récurrents · 4 · +3 850 $ ». */
function Groupe({ cat, items, ouvertParDefaut }: { cat: Categorie; items: Evenement[]; ouvertParDefaut: boolean }) {
  const [ouvert, setOuvert] = useState(ouvertParDefaut)
  const c = CATS[cat]
  const Icone = c.icon
  const somme = (f: (e: Evenement) => boolean) => items.filter(f).reduce((s, e) => s + (e.montant ?? 0), 0)
  const entrees = somme(e => e.signe === '+'), sorties = somme(e => e.signe === '-'), neutres = somme(e => !e.signe)
  const total = entrees ? `+${argent(entrees)}` : sorties ? `−${argent(sorties)}` : neutres ? argent(neutres) : ''
  return (
    <div className="border-t border-black/[0.05] first:border-t-0">
      <button onClick={() => setOuvert(o => !o)} className="flex w-full items-center gap-3 px-5 py-3.5 text-left">
        <span className={cn('inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full', c.couleur)}><Icone className="h-4 w-4" /></span>
        <span className="flex-1 text-[15px] font-semibold text-gray-900">{c.nom} <span className="font-normal text-gray-400">· {items.length}</span></span>
        <span className={cn('text-[14.5px] font-semibold tabular-nums', entrees ? 'text-emerald-700' : sorties ? 'text-rose-600' : 'text-gray-900')}>{total}</span>
        <ChevronDown className={cn('h-4 w-4 text-gray-400 transition-transform', ouvert && 'rotate-180')} />
      </button>
      {ouvert && <ul className="divide-y divide-black/[0.04] bg-[#fafafa]">{items.map(e => <Ligne key={e.cle} e={e} />)}</ul>}
    </div>
  )
}

export default function RapportView({ r, jour }: { r: Rapport; jour: string }) {
  const router = useRouter()
  const [faits, setFaits] = useState<Set<string>>(new Set())
  const [defaits, setDefaits] = useState<Set<string>>(new Set())
  const [enCours, demarrer] = useTransition()
  const [erreur, setErreur] = useState('')
  const [chiffres, setChiffres] = useState(false)
  const [historique, setHistorique] = useState(false)
  const [voirRegles, setVoirRegles] = useState(false)

  const lien = (d: string, f = r.fin) => `/rapport?f=${f}&d=${d}`
  const ouvert = (e: Evenement) => !!e.aRegler && ((!e.regle && !faits.has(e.cle)) || defaits.has(e.cle))
  const aRegler = r.evenements.filter(ouvert)
  const regles = r.evenements.filter(e => e.aRegler && !ouvert(e))
  const ouvertsPar = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of aRegler) m.set(e.jour, (m.get(e.jour) ?? 0) + 1)
    return m
  }, [aRegler])
  const joursARegler = [...ouvertsPar.keys()].sort().reverse()

  const t = r.totaux[jour]
  const hab = r.habituel[jour]
  const estAujourdhui = jour === r.aujourdhui
  const estHier = jour === plus(r.aujourdhui, -1)
  const nomJour = estAujourdhui ? 'Aujourd’hui' : estHier ? 'Hier' : maj(fmt(jour, { weekday: 'long', day: 'numeric', month: 'long' }))
  const semaineJour = fmt(jour, { weekday: 'long' })
  let comparaison = ''
  if (hab && !estAujourdhui) {
    const delta = (t.cash - hab) / hab
    comparaison = Math.abs(delta) < 0.1 ? `Comme un ${semaineJour} habituel.` : `${Math.round(Math.abs(delta) * 100)} % de ${delta > 0 ? 'plus' : 'moins'} qu’un ${semaineJour} habituel (${argent(Math.round(hab))}).`
  } else if (hab) comparaison = `Un ${semaineJour} habituel finit autour de ${argent(Math.round(hab))}.`

  const duJour = r.evenements.filter(e => e.jour === jour)
  const groupes = ORDRE.map(c => ({ cat: c, items: duJour.filter(e => e.cat === c) })).filter(g => g.items.length)

  const regler = (e: Evenement) => demarrer(async () => {
    setErreur('')
    setFaits(s => new Set(s).add(e.cle)); setDefaits(s => { const n = new Set(s); n.delete(e.cle); return n })
    try { await reglerElement(e.cle, e.jour, e.aRegler!.action, e.aRegler!.id); router.refresh() }
    catch (x) { setFaits(s => { const n = new Set(s); n.delete(e.cle); return n }); setErreur((x as Error).message) }
  })
  const annuler = (e: Evenement) => demarrer(async () => {
    setErreur('')
    setDefaits(s => new Set(s).add(e.cle)); setFaits(s => { const n = new Set(s); n.delete(e.cle); return n })
    try { await annulerReglement(e.cle); router.refresh() } catch (x) { setErreur((x as Error).message) }
  })

  const tuiles = [
    { titre: 'Ventes', valeur: String(t.ventes.n), sous: `${argent(t.ventes.collecte)} collecté · ${argent(t.ventes.vendu)} vendu` },
    { titre: 'Récurrents reçus', valeur: String(t.recurrents.n), sous: argent(t.recurrents.montant) },
    { titre: 'Dépôts Alveo', valeur: argent(t.alveo.montant), sous: `${t.alveo.n} dépôt${t.alveo.n > 1 ? 's' : ''}` },
    { titre: 'Remboursements', valeur: argent(t.remboursements.montant), sous: `${t.remboursements.n} remboursement${t.remboursements.n > 1 ? 's' : ''}`, rouge: t.remboursements.n > 0 },
    { titre: 'Ajouté à la paie', valeur: argent(t.paie.montant), sous: `${t.paie.n} commission${t.paie.n > 1 ? 's' : ''} ou bonus` },
  ]
  const finSuivante = plus(r.fin, 7) > r.aujourdhui ? r.aujourdhui : plus(r.fin, 7)

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-5 py-8 sm:px-8 sm:py-12">
      {/* Les 7 jours : chaque journée devient verte quand tout est réglé */}
      <div className="flex items-center gap-1">
        <Link href={lien(plus(r.debut, -1), plus(r.fin, -7))} className="rounded-full p-1.5 text-gray-500 hover:bg-black/[0.05]" aria-label="Semaine précédente"><ChevronLeft className="h-4 w-4" /></Link>
        <div className="grid flex-1 grid-cols-7 gap-1">
          {r.jours.map(j => {
            const n = ouvertsPar.get(j) ?? 0
            const choisi = j === jour
            return (
              <Link key={j} href={lien(j)} className={cn('flex flex-col items-center rounded-2xl py-2 transition-colors', choisi ? 'bg-gray-900 text-white' : 'hover:bg-black/[0.04]')}>
                <span className={cn('text-[11px] font-medium uppercase', choisi ? 'text-white/70' : 'text-gray-400')}>{fmt(j, { weekday: 'short' }).replace('.', '')}</span>
                <span className="text-[17px] font-semibold tabular-nums">{Number(j.slice(8))}</span>
                <span className="mt-0.5 flex h-4 items-center">
                  {n > 0
                    ? <span className="rounded-full bg-amber-500 px-1.5 text-[10px] font-semibold leading-4 text-white">{n}</span>
                    : j === r.aujourdhui
                      ? <span className={cn('h-1.5 w-1.5 rounded-full', choisi ? 'bg-white/60' : 'bg-gray-300')} />
                      : <Check className={cn('h-3.5 w-3.5', choisi ? 'text-emerald-300' : 'text-emerald-600')} strokeWidth={3} />}
                </span>
              </Link>
            )
          })}
        </div>
        {r.fin < r.aujourdhui
          ? <Link href={lien(finSuivante, finSuivante)} className="rounded-full p-1.5 text-gray-500 hover:bg-black/[0.05]" aria-label="Semaine suivante"><ChevronRight className="h-4 w-4" /></Link>
          : <span className="w-7" />}
      </div>

      {/* La réponse d'abord */}
      <div className="px-1 pt-2">
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-gray-900 sm:text-[34px]">
          {nomJour}{estAujourdhui ? ', jusqu’ici' : ''}, {argent(t.cash)} {t.cash ? 'sont entrés' : 'entré'}.
        </h1>
        {comparaison && <p className="mt-1 text-[16px] text-gray-500">{comparaison}</p>}
        <button onClick={() => setChiffres(c => !c)} className="mt-2 inline-flex items-center gap-1 text-[14px] font-medium text-violet-700">
          {chiffres ? 'Masquer les chiffres' : 'Voir les chiffres'} <ChevronDown className={cn('h-4 w-4 transition-transform', chiffres && 'rotate-180')} />
        </button>
      </div>
      {chiffres && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {tuiles.map(x => (
            <div key={x.titre} className={cn(carte, 'p-4')}>
              <p className="text-[12.5px] font-medium text-gray-500">{x.titre}</p>
              <p className={cn('mt-0.5 text-[22px] font-semibold tabular-nums tracking-tight', x.rouge ? 'text-rose-600' : 'text-gray-900')}>{x.valeur}</p>
              <p className="text-[12px] text-gray-500">{x.sous}</p>
            </div>
          ))}
        </div>
      )}

      {/* À régler : sur tous les jours pas encore verts */}
      {aRegler.length === 0 ? (
        <div className={cn(carte, 'flex items-center gap-3 p-5')}>
          <CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-600" />
          <div>
            <p className="text-[17px] font-semibold text-gray-900">Tout est en ordre</p>
            <p className="text-[13.5px] text-gray-500">Rien à régler sur ces 7 jours.</p>
          </div>
        </div>
      ) : (
        <div className={carte}>
          <div className="px-5 pb-1 pt-4">
            <p className="text-[19px] font-semibold text-gray-900">{aRegler.length} chose{aRegler.length > 1 ? 's' : ''} à régler</p>
            {joursARegler.length > 1 && <p className="text-[13.5px] text-gray-500">sur {joursARegler.length} jours pas encore vérifiés</p>}
          </div>
          {joursARegler.map(j => (
            <div key={j}>
              {joursARegler.length > 1 && <p className="px-5 pb-0.5 pt-3 text-[12px] font-semibold uppercase tracking-wide text-gray-400">{j === r.aujourdhui ? 'Aujourd’hui' : j === plus(r.aujourdhui, -1) ? 'Hier' : fmt(j, { weekday: 'long', day: 'numeric', month: 'long' })}</p>}
              <ul className="divide-y divide-black/[0.05]">
                {aRegler.filter(e => e.jour === j).map(e => (
                  <Ligne key={e.cle} e={e} enAttente>
                    <div className="ml-11 mt-2 flex flex-wrap gap-2">
                      <button onClick={() => regler(e)} disabled={enCours} className="rounded-full bg-gray-900 px-3.5 py-1.5 text-[13px] font-medium text-white disabled:opacity-50">
                        {e.aRegler!.bouton ?? LIBELLE_ACTION[e.aRegler!.action]}
                      </button>
                      {e.aRegler!.lien && <Link href={e.aRegler!.lien} className="rounded-full bg-black/[0.05] px-3.5 py-1.5 text-[13px] font-medium text-gray-700">{e.aRegler!.libelleLien ?? 'Ouvrir'}</Link>}
                    </div>
                  </Ligne>
                ))}
              </ul>
            </div>
          ))}
          <div className="h-2" />
        </div>
      )}
      {erreur && <p className="px-1 text-[13px] text-rose-600">{erreur}</p>}
      {regles.length > 0 && (
        <div className="px-1">
          <button onClick={() => setVoirRegles(v => !v)} className="inline-flex items-center gap-1 text-[13px] font-medium text-gray-500">
            {regles.length} réglé{regles.length > 1 ? 's' : ''} sur ces 7 jours <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', voirRegles && 'rotate-180')} />
          </button>
          {voirRegles && (
            <ul className={cn(carte, 'mt-2 divide-y divide-black/[0.05]')}>
              {regles.map(e => (
                <Ligne key={e.cle} e={e}>
                  {e.aRegler!.action === 'ok' && <button onClick={() => annuler(e)} disabled={enCours} className="ml-11 mt-1 text-[12.5px] font-medium text-gray-500">Remettre à régler</button>}
                </Ligne>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Tout ce qui s'est passé, replié */}
      <div className={carte}>
        <button onClick={() => setHistorique(h => !h)} className="flex w-full items-center justify-between px-5 py-4 text-left">
          <span>
            <span className="block text-[17px] font-semibold text-gray-900">Tout ce qui s’est passé</span>
            <span className="block text-[13px] text-gray-500">{duJour.length ? `${duJour.length} activité${duJour.length > 1 ? 's' : ''} · ${estAujourdhui ? 'aujourd’hui' : estHier ? 'hier' : fmt(jour, { day: 'numeric', month: 'long' })}` : 'Aucune activité'}</span>
          </span>
          <ChevronDown className={cn('h-5 w-5 text-gray-400 transition-transform', historique && 'rotate-180')} />
        </button>
        {historique && duJour.length > 0 && (
          <div className="border-t border-black/[0.05]">
            {groupes.map(g => <Groupe key={g.cat} cat={g.cat} items={g.items} ouvertParDefaut={g.cat === 'vente'} />)}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between px-1">
        <p className="text-[12px] text-gray-400">Modifications notées depuis le 28 décembre 2026.</p>
        <ExportCsvButton filename={`rapport-${jour}`} data={duJour.map(e => ({
          heure: heure(e.le), categorie: CATS[e.cat].nom, nom: e.nom, quoi: e.motCle, detail: e.detail, paie: e.paie ?? '', montant: e.montant ?? '', sens: e.signe ?? '', par: e.qui ?? '', a_regler: e.aRegler && !e.regle ? e.aRegler.raison : '',
        }))} />
      </div>
    </div>
  )
}
