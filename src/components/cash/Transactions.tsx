'use client'

// Transactions (Cash / Stats) : trois vues qui répondent chacune à une question.
//   Ventes        : les contrats signés (le vrai revenu)
//   Encaissements : tout l'argent entré (le cash collect)
//   Alveo         : les ventes financées et les dépôts d'Alveo, suivis à part
// Un clic sur une ligne ouvre son détail. « À vérifier » regroupe ce qui cloche. Chaque mois se clôture.

import { useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { X, Lock, CircleAlert, ChevronDown, ExternalLink, Pencil, Undo2, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Sante } from '@/lib/sante'
import {
  detailEntree, creerCommissionManquante, ignorerVerification, reglerSignalement, donneesCloture, cloturerMois, rouvrirMois,
  type DetailEntree, type DonneesCloture,
} from '@/app/(portal)/cash/transactions'

export interface EntreeTx {
  id: string
  entry_date: string
  client_name: string | null
  montant_courant: number
  collected: number
  a_collecter: number
  methode: string | null
  close_type: string | null
  set_by: string | null
  closed_by: string | null
  csm_id: string | null
  notes: string | null
  source_type: 'webi' | 'vsl' | null
  is_refunded: boolean | null
  refunded_at: string | null
}
export interface Cloture { mois: string; cash: number; depots: number | null; le: string }

type Vue = 'ventes' | 'encaissements' | 'alveo'
type Groupe = 'jour' | 'semaine' | 'mois'
type Type = 'vente' | 'recurrent' | 'financement' | 'alveo' | 'remboursee'

const carte = 'rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const argent = (n: number, dec = false) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: dec ? 2 : 0, maximumFractionDigits: dec ? 2 : 0 }).format(n)
const dateC = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(s.slice(0, 10) + 'T00:00:00Z'))
const dateL = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(s.slice(0, 10) + 'T00:00:00Z'))
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const nomMois = (k: string) => `${MOIS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`
const lundi = (s: string) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10) }
const moisPrec = (k: string) => { const d = new Date(k + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7) }
const initiales = (n: string) => n.split(' ').map(x => x[0]).join('').slice(0, 2).toUpperCase()
const norm = (s: string | null) => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

const PASTILLE: Record<Type, { l: string; c: string }> = {
  vente: { l: 'Vente', c: 'bg-violet-50 text-violet-700' },
  recurrent: { l: 'Récurrent', c: 'bg-sky-50 text-sky-700' },
  financement: { l: 'Financée Alveo', c: 'bg-amber-50 text-amber-800' },
  alveo: { l: 'Dépôt Alveo', c: 'bg-amber-50 text-amber-800' },
  remboursee: { l: 'Remboursée', c: 'bg-rose-50 text-rose-700' },
}

interface Verif { id: string; type: string; titre: string; detail: string; corriger?: 'commission'; signalement?: string; sansVente?: boolean }
export interface Signalement { id: string; cashId: string | null; par: string; date: string; message: string }

export default function Transactions({
  entrees, toutes, recurringIds, profileMap, provenance, payeIds, ignorees, signalements = [], clotures, snapshots, objectifsMois, objectifsAnnee,
  isAdmin, onEdit, onRefund, onDelete, filtreActif, occurrences, onAnnulerRecu, moisFiges, sante, moisInitial,
}: {
  entrees: EntreeTx[]                 // entrées filtrées (période, closer, setter, source, recherche)
  toutes: EntreeTx[]                  // toutes les entrées (pour la clôture et les comparaisons)
  recurringIds: Set<string>
  profileMap: Map<string, string>
  provenance: Record<string, string>
  payeIds: string[]
  ignorees: string[]
  signalements?: Signalement[]
  clotures: Cloture[]
  snapshots: Map<string, number>
  objectifsMois: Record<string, number>
  objectifsAnnee: Record<string, number>
  isAdmin: boolean
  onEdit: (id: string) => void
  onRefund: (id: string) => void
  onDelete: (id: string) => void
  filtreActif: boolean
  occurrences: Record<string, string>
  onAnnulerRecu: (occId: string) => void
  moisFiges: { k: string; cash: number }[]
  sante: Sante
  moisInitial: string | null
}) {
  const router = useRouter()
  const [vue, setVue] = useState<Vue>('ventes')
  const [groupe, setGroupe] = useState<Groupe>('mois')
  const [ouverte, setOuverte] = useState<EntreeTx | null>(null)
  const [mois, setMoisEtat] = useState<string | null>(moisInitial)
  const setMois = (m: string | null) => {
    setMoisEtat(m)
    try { const u = new URL(window.location.href); if (m) u.searchParams.set('mois', m); else u.searchParams.delete('mois'); window.history.replaceState(null, '', u) } catch { /* rien */ }
  }
  // Mois choisi : on montre seulement ses transactions (toutes, sans le filtre de dates)
  const vues = useMemo(() => (mois ? toutes.filter(e => e.entry_date.slice(0, 7) === mois) : entrees), [mois, toutes, entrees])
  const [cloture, setCloture] = useState<string | null>(null)
  const [verifOuvert, setVerifOuvert] = useState(true)
  const [enCours, demarrer] = useTransition()
  const payes = useMemo(() => new Set(payeIds), [payeIds])
  const ign = useMemo(() => new Set(ignorees), [ignorees])
  const clos = useMemo(() => new Map(clotures.map(c => [c.mois, c])), [clotures])
  const today = new Date().toISOString().slice(0, 10)

  const typeDe = (e: EntreeTx): Type => {
    if (norm(e.client_name).startsWith('alveo')) return 'alveo'
    if (e.is_refunded || e.close_type === 'refund') return 'remboursee'
    if (recurringIds.has(e.id) || e.close_type === 'recurring' || e.notes?.startsWith('Récurrent') || e.notes?.startsWith('Versement')) return 'recurrent'
    if (e.close_type === 'financement' || norm(e.methode) === 'financement') return 'financement'
    return 'vente'
  }

  // Lignes de la vue
  const lignes = useMemo(() => {
    const avec = vues.map(e => ({ e, t: typeDe(e) }))
    if (vue === 'ventes') return avec.filter(x => x.t === 'vente' || x.t === 'remboursee').map(x => ({ ...x, montant: Number(x.e.montant_courant) || 0 }))
    if (vue === 'alveo') return avec.filter(x => x.t === 'financement' || x.t === 'alveo').map(x => ({ ...x, montant: x.t === 'alveo' ? Number(x.e.collected) : Number(x.e.montant_courant) }))
    return avec.filter(x => Number(x.e.collected) > 0 && x.t !== 'remboursee').map(x => ({ ...x, montant: Number(x.e.collected) }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vues, vue, recurringIds])

  // Groupes (jour, semaine ou mois)
  const groupes = useMemo(() => {
    const cle = (d: string) => groupe === 'jour' ? d : groupe === 'semaine' ? lundi(d) : d.slice(0, 7)
    const m = new Map<string, typeof lignes>()
    for (const l of lignes) { const k = cle(l.e.entry_date); m.set(k, [...(m.get(k) ?? []), l]) }
    return [...m.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([k, ls]) => ({ k, ls: ls.sort((a, b) => b.e.entry_date.localeCompare(a.e.entry_date)) }))
  }, [lignes, groupe])

  // Chiffres d'un mois (toutes les entrées, sans filtre) : nouvelles ventes, cash collecté
  const chiffresMois = (k: string) => {
    let ventes = 0, nVentes = 0, cashVentes = 0, nRec = 0, cashRec = 0, cash = 0, alveo = 0, nRemb = 0, remb = 0
    for (const e of toutes) {
      if (e.refunded_at?.slice(0, 7) === k) { nRemb++; remb += Number(e.montant_courant) || 0 }
      if (e.entry_date.slice(0, 7) !== k) continue
      if (typeDe(e) === 'alveo') alveo += Number(e.collected) || 0
      const t = typeDe(e)
      if (t === 'vente' || t === 'financement') { ventes += Number(e.montant_courant) || 0; nVentes++; cashVentes += Number(e.collected) || 0 }
      if (t === 'recurrent') { nRec++; cashRec += Number(e.collected) || 0 }
      if (!e.is_refunded) cash += Number(e.collected) || 0
    }
    return { ventes, nVentes, cashVentes, nRec, cashRec, alveo, nRemb, remb, cash: snapshots.get(k) ?? cash, cashDetail: cash }
  }

  // À vérifier (sur la période affichée)
  const verifs = useMemo(() => {
    const v: Verif[] = []
    // Signalements des closers et setters : toujours affichés, peu importe la période
    for (const s of signalements) {
      const e = s.cashId ? toutes.find(x => x.id === s.cashId) : null
      v.push({
        id: s.cashId ?? s.id, type: 'signalement:' + s.id, signalement: s.id, sansVente: !s.cashId,
        titre: s.cashId ? `${s.par.split(' ')[0]} signale une erreur : ${e?.client_name ?? 'vente'}` : `${s.par.split(' ')[0]} signale une vente manquante`,
        detail: `« ${s.message} » · journée du ${dateC(s.date)}`,
      })
    }
    const vus = new Map<string, EntreeTx>()
    for (const e of vues) {
      const t = typeDe(e)
      const ok = (type: string) => !ign.has(`${e.id}|${type}`)
      if (Number(e.collected) > 0 && !e.is_refunded) {
        const k = `${norm(e.client_name)}|${Number(e.collected).toFixed(2)}|${e.entry_date}`
        const autre = vus.get(k)
        if (autre && ok('doublon')) v.push({ id: e.id, type: 'doublon', titre: `Doublon possible : ${e.client_name}`, detail: `Deux entrées de ${argent(Number(e.collected))} le ${dateC(e.entry_date)}.` })
        else vus.set(k, e)
      }
      if (t === 'vente' && !e.is_refunded) {
        if (e.closed_by && !e.set_by && ok('sans_setter')) v.push({ id: e.id, type: 'sans_setter', titre: `Vente sans setter : ${e.client_name}`, detail: `${dateC(e.entry_date)} · closer ${profileMap.get(e.closed_by)?.split(' ')[0] ?? ''}` })
        if (!e.source_type && ok('sans_source')) v.push({ id: e.id, type: 'sans_source', titre: `Vente sans source : ${e.client_name}`, detail: `${dateC(e.entry_date)} · webi ou VSL ?` })
        if (Number(e.montant_courant) > 5000 && ok('prix')) v.push({ id: e.id, type: 'prix', titre: `Montant plus élevé que le prix : ${e.client_name}`, detail: `${argent(Number(e.montant_courant))} pour un programme à 5 000 $ hors taxes.` })
      }
      if ((t === 'vente' || t === 'recurrent') && Number(e.collected) > 0 && !e.is_refunded && (e.closed_by || e.set_by) && !payes.has(e.id) && ok('sans_commission'))
        v.push({ id: e.id, type: 'sans_commission', titre: `Paiement sans commission : ${e.client_name}`, detail: `${argent(Number(e.collected))} encaissés le ${dateC(e.entry_date)}, aucune commission créée.`, corriger: 'commission' })
      if (t === 'recurrent' && !recurringIds.has(e.id) && e.closed_by && ok('sans_plan'))
        v.push({ id: e.id, type: 'sans_plan', titre: `Récurrent sans plan de paiement : ${e.client_name}`, detail: `${argent(Number(e.collected))} le ${dateC(e.entry_date)} : aucun plan dans Récurrents n'est relié à ce versement.` })
    }
    return v
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vues, ign, payes, recurringIds, profileMap, signalements, toutes])

  const totalVue = lignes.reduce((t, l) => t + l.montant, 0)
  const resumeAlveo = vue === 'alveo' ? {
    ventes: lignes.filter(l => l.t === 'financement').reduce((t, l) => t + l.montant, 0),
    nVentes: lignes.filter(l => l.t === 'financement').length,
    depots: lignes.filter(l => l.t === 'alveo').reduce((t, l) => t + l.montant, 0),
    nDepots: lignes.filter(l => l.t === 'alveo').length,
  } : null
  const ouvrirId = (id: string) => { const e = entrees.find(x => x.id === id) ?? toutes.find(x => x.id === id); if (e) setOuverte(e) }

  return (
    <div className="space-y-6">
      <BandeMois chiffresMois={chiffresMois} mois={mois} setMois={setMois} today={today} />
      {mois && <ResumeMois k={mois} chiffres={chiffresMois(mois)} prec={chiffresMois(moisPrec(mois))} toutes={toutes} typeDe={typeDe}
        profileMap={profileMap} sante={sante} objectif={objectifsMois[mois] ?? (objectifsAnnee[mois.slice(0, 4)] ? objectifsAnnee[mois.slice(0, 4)] / 12 : 0)}
        cloture={clos.get(mois) ?? null} fige={snapshots.has(mois)} nbVerifs={verifs.length} />}

      {/* Choix de la vue et du regroupement */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-full bg-gray-100 p-1">
          {([['ventes', 'Ventes'], ['encaissements', 'Encaissements'], ['alveo', 'Alveo']] as [Vue, string][]).map(([v, l]) => (
            <button key={v} onClick={() => setVue(v)} className={cn('rounded-full px-4 py-1.5 text-[13.5px] font-medium transition', vue === v ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>{l}</button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <p className="text-[13px] text-gray-500">
            {vue === 'ventes' ? 'Contrats signés : la valeur de chaque vente.' : vue === 'encaissements' ? 'Tout l\'argent entré : ventes, récurrents et dépôts Alveo.' : 'Ventes financées par Alveo et dépôts reçus d\'Alveo.'}
          </p>
          <div className="flex rounded-full bg-gray-100 p-1">
            {([['jour', 'Jour'], ['semaine', 'Semaine'], ['mois', 'Mois']] as [Groupe, string][]).map(([g, l]) => (
              <button key={g} onClick={() => setGroupe(g)} className={cn('rounded-full px-3 py-1 text-[12.5px] font-medium transition', groupe === g ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>{l}</button>
            ))}
          </div>
        </div>
      </div>

      {/* Résumé de la vue */}
      <div className={cn(carte, 'grid grid-cols-2 gap-px overflow-hidden bg-gray-100 sm:grid-cols-4')}>
        {(resumeAlveo ? [
          ['Ventes financées', `${resumeAlveo.nVentes}`],
          ['Valeur des ventes financées', argent(resumeAlveo.ventes)],
          ['Dépôts reçus d\'Alveo', argent(resumeAlveo.depots)],
          ['Nombre de dépôts', `${resumeAlveo.nDepots}`],
        ] : vue === 'ventes' ? [
          ['Ventes', `${lignes.filter(l => l.t === 'vente').length}`],
          ['Revenu (valeur des contrats)', argent(lignes.filter(l => l.t === 'vente').reduce((t, l) => t + l.montant, 0))],
          ['Encaissé à la vente', argent(lignes.filter(l => l.t === 'vente').reduce((t, l) => t + Number(l.e.collected), 0))],
          ['Remboursées', `${lignes.filter(l => l.t === 'remboursee').length}`],
        ] : [
          ['Cash collecté', argent(totalVue)],
          ['Nouvelles ventes', argent(lignes.filter(l => l.t === 'vente').reduce((t, l) => t + l.montant, 0))],
          ['Récurrents', argent(lignes.filter(l => l.t === 'recurrent').reduce((t, l) => t + l.montant, 0))],
          ['Dépôts Alveo', argent(lignes.filter(l => l.t === 'alveo').reduce((t, l) => t + l.montant, 0))],
        ]).map(([l, v]) => <div key={l} className="bg-white p-4"><p className="text-[12px] text-gray-500">{l}</p><p className="mt-0.5 text-[20px] font-semibold tabular-nums text-gray-900">{v}</p></div>)}
      </div>
      {vue === 'alveo' && (
        <p className="-mt-3 text-[12.5px] text-gray-500">Le suivi des paiements d&apos;Alveo par élève, les commissions Alveo et les créances sont dans l&apos;onglet <Link href="/alveo" className="font-medium text-violet-700">Alveo</Link>.</p>
      )}

      {/* À vérifier */}
      {verifs.length > 0 && (
        <section className={cn(carte, 'overflow-hidden')}>
          <button onClick={() => setVerifOuvert(!verifOuvert)} className="flex w-full items-center justify-between px-5 py-4 text-left">
            <span className="flex items-center gap-2 text-[15px] font-semibold text-gray-900"><CircleAlert className="h-4 w-4 text-amber-600" /> À vérifier <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[12px] text-amber-800">{verifs.length}</span></span>
            <ChevronDown className={cn('h-4 w-4 text-gray-400 transition', verifOuvert && 'rotate-180')} />
          </button>
          {verifOuvert && (
            <div className="divide-y divide-gray-100 border-t border-gray-100">
              {verifs.map(v => (
                <div key={v.id + v.type} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <div className="min-w-[220px] flex-1"><p className="text-[14px] font-medium text-gray-900">{v.titre}</p><p className="text-[12.5px] text-gray-500">{v.detail}</p></div>
                  {!v.sansVente && <button onClick={() => ouvrirId(v.id)} className="rounded-full px-3 py-1.5 text-[13px] font-medium text-gray-700 ring-1 ring-black/[0.08] hover:bg-gray-50">Ouvrir</button>}
                  {v.corriger === 'commission' && isAdmin && (
                    <button disabled={enCours} onClick={() => demarrer(async () => { await creerCommissionManquante(v.id); router.refresh() })} className="rounded-full bg-gray-900 px-3 py-1.5 text-[13px] font-medium text-white disabled:opacity-50">Créer la commission</button>
                  )}
                  {v.signalement
                    ? <button disabled={enCours} onClick={() => demarrer(async () => { await reglerSignalement(v.signalement!); router.refresh() })} className="rounded-full bg-gray-900 px-3 py-1.5 text-[13px] font-medium text-white disabled:opacity-50">Réglé</button>
                    : <button disabled={enCours} onClick={() => demarrer(async () => { await ignorerVerification(v.id, v.type); router.refresh() })} className="rounded-full px-3 py-1.5 text-[13px] font-medium text-gray-500 hover:bg-gray-100">C&apos;est normal</button>}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Groupes */}
      {groupes.length === 0 && <p className="py-16 text-center text-[14px] text-gray-500">Aucune transaction sur cette période.</p>}
      {groupes.map(({ k, ls }) => {
        const total = ls.reduce((t, l) => t + l.montant, 0)
        const estMois = groupe === 'mois'
        const c = estMois ? clos.get(k) : undefined
        const fige = estMois && snapshots.has(k)
        const chiffres = estMois ? chiffresMois(k) : null
        const prec = estMois ? chiffresMois(moisPrec(k)) : null
        const obj = estMois ? (objectifsMois[k] ?? (objectifsAnnee[k.slice(0, 4)] ? objectifsAnnee[k.slice(0, 4)] / 12 : 0)) : 0
        const passe = estMois && k < today.slice(0, 7)
        const modifie = c && chiffres && Math.abs(chiffres.cashDetail - c.cash) > 1 ? chiffres.cashDetail - c.cash : 0
        return (
          <section key={k} className={cn(carte, 'overflow-hidden')}>
            <div className="flex flex-wrap items-end justify-between gap-4 px-5 pt-5 sm:px-6">
              <div>
                <h3 className="flex items-center gap-2 text-[18px] font-semibold capitalize tracking-tight text-gray-900">
                  {estMois ? nomMois(k) : groupe === 'semaine' ? `Semaine du ${dateC(k)}` : dateL(k)}
                  {(c || fige) && <Lock className="h-3.5 w-3.5 text-gray-400" />}
                </h3>
                <p className="text-[12.5px] text-gray-500">
                  {ls.length} transaction{ls.length > 1 ? 's' : ''} · {argent(total)}
                  {c && <> · clôturé le {dateC(c.le)}</>}
                  {modifie !== 0 && <span className="ml-1 font-medium text-amber-700">· modifié depuis la clôture ({modifie > 0 ? '+' : '−'}{argent(Math.abs(modifie))})</span>}
                </p>
              </div>
              {estMois && chiffres && !filtreActif && (
                <div className="flex flex-wrap items-end gap-6">
                  {[
                    { l: `Nouvelles ventes · ${chiffres.nVentes}`, v: chiffres.ventes, p: prec?.ventes, s: `${argent(chiffres.cashVentes)} encaissés` },
                    { l: `Récurrents · ${chiffres.nRec}`, v: chiffres.cashRec, p: prec?.cashRec, s: 'encaissés' },
                    { l: 'Cash collecté', v: chiffres.cash, p: prec?.cash, s: null },
                  ].map(x => {
                    const d = x.p ? (x.v - x.p) / x.p : null
                    return (
                      <div key={x.l} className="text-right">
                        <p className="text-[11.5px] text-gray-500">{x.l}</p>
                        <p className="text-[16px] font-semibold tabular-nums text-gray-900">{argent(x.v)}</p>
                        {x.s && <p className="text-[11.5px] tabular-nums text-gray-400">{x.s}</p>}
                        {d !== null && <p className={cn('text-[11.5px] tabular-nums', d >= 0 ? 'text-emerald-700' : 'text-rose-600')}>{d >= 0 ? '▲' : '▼'} {Math.abs(Math.round(d * 100))} % vs {MOIS[Number(moisPrec(k).slice(5, 7)) - 1]}</p>}
                      </div>
                    )
                  })}
                  {obj > 0 && (
                    <div className="w-36">
                      <p className="text-[11.5px] text-gray-500">Objectif {argent(obj)}</p>
                      <div className="mt-1.5 h-1.5 rounded-full bg-gray-100"><div className={cn('h-1.5 rounded-full', chiffres.cash >= obj ? 'bg-emerald-500' : 'bg-violet-500')} style={{ width: `${Math.min(100, (chiffres.cash / obj) * 100)}%` }} /></div>
                      <p className="mt-0.5 text-[11.5px] tabular-nums text-gray-500">{Math.round((chiffres.cash / obj) * 100)} %</p>
                    </div>
                  )}
                  {isAdmin && passe && !fige && (
                    c ? <button onClick={() => setCloture(k)} className="rounded-full px-3 py-1.5 text-[12.5px] font-medium text-gray-500 ring-1 ring-black/[0.08] hover:bg-gray-50">Clôture</button>
                      : <button onClick={() => setCloture(k)} className="rounded-full bg-gray-900 px-3.5 py-1.5 text-[12.5px] font-medium text-white">Clôturer {MOIS[Number(k.slice(5, 7)) - 1]}</button>
                  )}
                </div>
              )}
            </div>
            <div className="mt-4 hidden grid-cols-[84px_minmax(180px,1fr)_120px_110px_110px_80px] gap-3 border-b border-gray-100 px-6 pb-2 text-[11px] font-medium uppercase tracking-wide text-gray-400 sm:grid">
              <span>Date</span><span>Cliente</span><span>Type</span><span className="text-right">Valeur</span><span className="text-right">Cash collecté</span><span className="text-right">Équipe</span>
            </div>
            <div>
              {(vue === 'encaissements'
                ? [
                    { titre: 'Nouvelles ventes', ls: ls.filter(x => x.t === 'vente' || x.t === 'financement') },
                    { titre: 'Récurrents', ls: ls.filter(x => x.t === 'recurrent') },
                    { titre: 'Dépôts Alveo', ls: ls.filter(x => x.t === 'alveo') },
                  ].filter(sg => sg.ls.length)
                : [{ titre: '', ls }]
              ).map(sg => (
                <div key={sg.titre || 'tout'}>
                  {sg.titre && (
                    <div className="flex items-baseline justify-between border-t border-gray-100 bg-gray-50/70 px-5 py-2 sm:px-6">
                      <span className="text-[12px] font-semibold uppercase tracking-wide text-gray-600">{sg.titre} · {sg.ls.length}</span>
                      <span className="text-[13px] font-semibold tabular-nums text-gray-900">{argent(sg.ls.reduce((t, x) => t + Number(x.e.collected), 0))}</span>
                    </div>
                  )}
                  {sg.ls.map(({ e, t }) => (
                <button key={e.id} onClick={() => setOuverte(e)} className="grid w-full grid-cols-[1fr_auto] items-center gap-3 border-t border-gray-50 px-5 py-3 text-left transition first:border-t-0 hover:bg-gray-50/70 sm:grid-cols-[84px_minmax(180px,1fr)_120px_110px_110px_80px] sm:px-6">
                  <span className="hidden text-[13px] tabular-nums text-gray-500 sm:block">{dateC(e.entry_date)}</span>
                  <span className="min-w-0">
                    <span className={cn('block truncate text-[14px] font-medium', t === 'remboursee' ? 'text-gray-400 line-through' : 'text-gray-900')}>{e.client_name}</span>
                    <span className="block truncate text-[11.5px] text-gray-400"><span className="sm:hidden">{dateC(e.entry_date)} · </span>{provenance[e.id] ?? ''}</span>
                    <span className="block text-[11.5px] tabular-nums text-gray-500 sm:hidden">{Number(e.montant_courant) > 0 ? `Valeur ${argent(Number(e.montant_courant))} · ` : ''}Cash collecté {argent(Number(e.collected))}</span>
                  </span>
                  <span className="hidden sm:block"><span className={cn('rounded-full px-2 py-0.5 text-[11.5px] font-medium', PASTILLE[t].c)}>{PASTILLE[t].l}</span></span>
                  <span className={cn('hidden text-right text-[13.5px] tabular-nums sm:block', t === 'remboursee' ? 'text-gray-400' : Number(e.montant_courant) > 0 ? 'text-gray-700' : 'text-gray-300')}>{Number(e.montant_courant) > 0 ? argent(Number(e.montant_courant)) : '—'}</span>
                  <span className={cn('text-right text-[14px] font-semibold tabular-nums', t === 'remboursee' ? 'text-gray-400' : Number(e.collected) > 0 ? 'text-gray-900' : 'text-gray-300')}>{argent(Number(e.collected))}</span>
                  <span className="hidden justify-end gap-1 sm:flex">
                    {[e.closed_by, e.set_by].filter((x): x is string => !!x).map((id, i) => (
                      <span key={id + i} title={`${i === 0 && e.closed_by ? 'Closer' : 'Setter'} : ${profileMap.get(id) ?? ''}`} className={cn('flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold', i === 0 && e.closed_by ? 'bg-violet-100 text-violet-700' : 'bg-sky-100 text-sky-700')}>{initiales(profileMap.get(id) ?? '?')}</span>
                    ))}
                  </span>
                </button>
                  ))}
                </div>
              ))}
            </div>
          </section>
        )
      })}

      {groupe === 'mois' && vue === 'encaissements' && moisFiges.length > 0 && (
        <section className={cn(carte, 'divide-y divide-gray-100 overflow-hidden')}>
          {moisFiges.sort((a, b) => b.k.localeCompare(a.k)).map(m => (
            <div key={m.k} className="flex items-center justify-between px-6 py-4">
              <span className="flex items-center gap-2 text-[15px] font-semibold capitalize text-gray-900">{nomMois(m.k)} <Lock className="h-3.5 w-3.5 text-gray-400" /></span>
              <span className="text-right"><span className="block text-[16px] font-semibold tabular-nums text-gray-900">{argent(m.cash)}</span><span className="block text-[11.5px] text-gray-500">Montant figé, avant le détail dans le portail</span></span>
            </div>
          ))}
        </section>
      )}

      {ouverte && <Panneau e={ouverte} type={typeDe(ouverte)} provenance={provenance[ouverte.id] ?? ''} profileMap={profileMap} verrouille={clos.has(ouverte.entry_date.slice(0, 7)) || snapshots.has(ouverte.entry_date.slice(0, 7))} isAdmin={isAdmin}
        onFermer={() => setOuverte(null)} onEdit={() => { const id = ouverte.id; setOuverte(null); onEdit(id) }} onRefund={() => { const id = ouverte.id; setOuverte(null); onRefund(id) }} onDelete={() => { const id = ouverte.id; setOuverte(null); onDelete(id) }}
        onAnnulerRecu={occurrences[ouverte.id] ? () => { const o = occurrences[ouverte.id]; setOuverte(null); onAnnulerRecu(o) } : undefined} />}
      {cloture && <FeuilleCloture mois={cloture} existante={clos.get(cloture) ?? null} onFermer={() => setCloture(null)} />}
    </div>
  )
}

function Ligne({ l, v, fort }: { l: string; v: React.ReactNode; fort?: boolean }) {
  return <div className="flex items-baseline justify-between gap-4 py-2 text-[13.5px]"><span className="text-gray-500">{l}</span><span className={cn('text-right tabular-nums', fort ? 'font-semibold text-gray-900' : 'text-gray-900')}>{v}</span></div>
}

function Panneau({ e, type, provenance, profileMap, verrouille, isAdmin, onFermer, onEdit, onRefund, onDelete, onAnnulerRecu }: {
  e: EntreeTx; type: Type; provenance: string; profileMap: Map<string, string>; verrouille: boolean; isAdmin: boolean
  onFermer: () => void; onEdit: () => void; onRefund: () => void; onDelete: () => void; onAnnulerRecu?: () => void
}) {
  const [d, setD] = useState<DetailEntree | null>(null)
  const [erreur, setErreur] = useState('')
  useEffect(() => { let vivant = true; detailEntree(e.id).then(x => { if (vivant) setD(x) }).catch(x => setErreur((x as Error).message)); return () => { vivant = false } }, [e.id])
  const nom = (id: string | null) => (id ? profileMap.get(id) ?? '—' : '—')
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/20 backdrop-blur-[2px]" onClick={onFermer}>
      <div className="flex h-full w-full max-w-[560px] flex-col bg-[#fbfbfd] shadow-2xl" onClick={x => x.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-gray-200/70 px-6 py-3.5">
          <span className={cn('rounded-full px-2.5 py-0.5 text-[12px] font-medium', PASTILLE[type].c)}>{PASTILLE[type].l}</span>
          <button onClick={onFermer} className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100" aria-label="Fermer"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex-1 space-y-7 overflow-y-auto px-6 py-6">
          <div>
            <p className="text-[13px] text-gray-500">{dateL(e.entry_date)}</p>
            <h2 className="mt-0.5 text-[24px] font-semibold tracking-tight text-gray-900">{e.client_name}</h2>
            <p className="mt-1 text-[12.5px] text-gray-500">{provenance}{d?.creePar && !provenance.startsWith('Entrée par') ? ` · entrée par ${d.creePar.split(' ')[0]}` : ''}</p>
            {e.client_name && <Link href={`/fiche?nom=${encodeURIComponent(e.client_name)}`} className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-violet-700">Voir sa fiche cliente <ExternalLink className="h-3.5 w-3.5" /></Link>}
          </div>

          <section>
            <h3 className="border-b border-gray-200 pb-2 text-[14px] font-semibold text-gray-900">Montants</h3>
            <div className="divide-y divide-gray-100">
              {type !== 'recurrent' && type !== 'alveo' && <Ligne l="Valeur du contrat" v={argent(Number(e.montant_courant), true)} />}
              <Ligne l="Encaissé" v={argent(Number(e.collected), true)} fort />
              {Number(e.a_collecter) > 0 && <Ligne l="Reste à collecter" v={argent(Number(e.a_collecter), true)} />}
              {e.methode && <Ligne l="Méthode" v={e.methode} />}
              {e.source_type && <Ligne l="Source" v={e.source_type === 'webi' ? 'Webinaire' : 'VSL'} />}
              {e.is_refunded && <Ligne l="Remboursée le" v={e.refunded_at ? dateL(e.refunded_at) : 'Oui'} />}
            </div>
          </section>

          <section>
            <h3 className="border-b border-gray-200 pb-2 text-[14px] font-semibold text-gray-900">Équipe</h3>
            <div className="divide-y divide-gray-100">
              <Ligne l="Closer" v={nom(e.closed_by)} />
              <Ligne l="Setter" v={nom(e.set_by)} />
              {e.csm_id && <Ligne l="CSM" v={nom(e.csm_id)} />}
            </div>
          </section>

          {erreur && <p className="text-[13px] text-rose-600">{erreur}</p>}
          {!d && !erreur && <p className="text-[13px] text-gray-400">Chargement du détail…</p>}
          {d && (
            <>
              <section>
                <h3 className="border-b border-gray-200 pb-2 text-[14px] font-semibold text-gray-900">Commissions</h3>
                {d.commissions.length ? (
                  <div className="divide-y divide-gray-100">
                    {d.commissions.map((c, i) => <Ligne key={i} l={`${c.nom} · ${c.role}`} v={<span>{argent(c.montant, true)}<span className="block text-[11.5px] text-gray-400">{c.periode} · {c.statut}</span></span>} />)}
                  </div>
                ) : <p className="py-2 text-[13px] text-gray-500">{type === 'financement' ? 'Les commissions des ventes Alveo sont versées au fil des paiements d\'Alveo (onglet Alveo).' : 'Aucune commission pour ce paiement.'}</p>}
              </section>

              {d.paiement && (
                <section>
                  <h3 className="border-b border-gray-200 pb-2 text-[14px] font-semibold text-gray-900">Paiement reçu</h3>
                  <div className="divide-y divide-gray-100">
                    <Ligne l={`${d.paiement.source ?? 'Interac'} · ${d.paiement.compte ?? ''}`} v={argent(d.paiement.ttc, true) + ' taxes incluses'} />
                    <Ligne l="Reçu le" v={dateL(d.paiement.date)} />
                    {d.paiement.qbo && <Ligne l="Facture QuickBooks" v={`#${d.paiement.qbo}`} />}
                  </div>
                </section>
              )}

              {d.plan && (
                <section>
                  <h3 className="border-b border-gray-200 pb-2 text-[14px] font-semibold text-gray-900">Plan de paiement{d.plan.annule ? ' (annulé)' : ''}</h3>
                  <div className="divide-y divide-gray-100">
                    {d.plan.versements.map((v, i) => (
                      <div key={i} className="flex items-center justify-between py-2 text-[13.5px]">
                        <span className="flex items-center gap-2 text-gray-700">
                          <span className={cn('h-2 w-2 rounded-full', v.recu ? 'bg-emerald-500' : v.date < new Date().toISOString().slice(0, 10) ? 'bg-rose-500' : 'bg-gray-300')} />
                          {dateC(v.date)}
                        </span>
                        <span className="tabular-nums text-gray-900">{argent(v.montantRecu ?? v.montant, true)} <span className="text-[11.5px] text-gray-400">{v.recu ? 'reçu' : v.date < new Date().toISOString().slice(0, 10) ? 'en retard' : 'à venir'}</span></span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {d.alveo && (
                <section>
                  <h3 className="border-b border-gray-200 pb-2 text-[14px] font-semibold text-gray-900">Alveo</h3>
                  <div className="divide-y divide-gray-100">
                    <Ligne l="Statut" v={d.alveo.statut ?? '—'} />
                    <Ligne l="Montant financé" v={argent(d.alveo.montant, true)} />
                    <Ligne l="Fonds reçus d'Alveo" v={d.alveo.fonds ? 'Oui' : 'Pas encore'} />
                    {d.alveo.enCollection && <Ligne l="En collection" v="Oui" />}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2 border-t border-gray-200/70 bg-white px-6 py-4">
            {verrouille
              ? <span className="flex items-center gap-1.5 text-[12.5px] text-gray-500"><Lock className="h-3.5 w-3.5" /> Mois clôturé : seule une remise en remboursement est possible.</span>
              : <button onClick={onEdit} className="flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium text-gray-700 ring-1 ring-black/[0.08] hover:bg-gray-50"><Pencil className="h-3.5 w-3.5" /> Modifier</button>}
            {!e.is_refunded && type !== 'alveo' && <button onClick={onRefund} className="flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium text-gray-700 ring-1 ring-black/[0.08] hover:bg-gray-50"><Undo2 className="h-3.5 w-3.5" /> Rembourser</button>}
            {!verrouille && onAnnulerRecu && <button onClick={onAnnulerRecu} className="flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium text-gray-700 ring-1 ring-black/[0.08] hover:bg-gray-50">Annuler le reçu</button>}
            {!verrouille && <button onClick={onDelete} className="ml-auto flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium text-rose-600 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" /> Supprimer</button>}
          </div>
        )}
      </div>
    </div>
  )
}

function FeuilleCloture({ mois, existante, onFermer }: { mois: string; existante: Cloture | null; onFermer: () => void }) {
  const router = useRouter()
  const [d, setD] = useState<DonneesCloture | null>(null)
  const [depots, setDepots] = useState(existante?.depots != null ? String(existante.depots) : '')
  const [note, setNote] = useState('')
  const [erreur, setErreur] = useState('')
  const [enCours, demarrer] = useTransition()
  useEffect(() => { donneesCloture(mois).then(setD).catch(x => setErreur((x as Error).message)) }, [mois])
  const nb = (s: string) => (s.trim() ? Number(s.replace(/\s/g, '').replace(',', '.')) : null)
  const ecartInterac = d ? d.interacPortail - d.interacRecus : 0
  const dep = nb(depots)
  const ecartBanque = d && dep !== null ? d.cash - dep : null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[2px]" onClick={onFermer}>
      <div className="w-full max-w-[520px] rounded-[22px] bg-white p-6 shadow-2xl" onClick={x => x.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[13px] text-gray-500">{existante ? 'Clôture' : 'Clôturer le mois'}</p>
            <h2 className="text-[22px] font-semibold capitalize tracking-tight text-gray-900">{nomMois(mois)}</h2>
          </div>
          <button onClick={onFermer} className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100" aria-label="Fermer"><X className="h-4 w-4" /></button>
        </div>
        {!d && !erreur && <p className="py-8 text-center text-[13px] text-gray-400">Calcul du mois…</p>}
        {d && (
          <div className="mt-5 space-y-5">
            <div>
              <p className="text-[12px] text-gray-500">Cash collecté dans le portail</p>
              <p className="text-[32px] font-semibold tabular-nums tracking-tight text-gray-900">{argent(d.cash, true)}</p>
              <div className="mt-2 divide-y divide-gray-100">
                {d.parMethode.map(m => <Ligne key={m.methode} l={`${m.methode} · ${m.n}`} v={argent(m.montant, true)} />)}
              </div>
            </div>
            <div className="rounded-[14px] bg-gray-50 p-4">
              <p className="text-[13px] font-semibold text-gray-900">Interac : portail comparé aux virements reçus</p>
              <div className="mt-1 divide-y divide-gray-200/60">
                <Ligne l="Interac dans le portail" v={argent(d.interacPortail, true)} />
                <Ligne l={`Virements Interac reçus (${d.nbRecus}, hors taxes)`} v={argent(d.interacRecus, true)} />
                <Ligne l="Écart" v={<span className={Math.abs(ecartInterac) < 1 ? 'text-emerald-700' : 'text-amber-700'}>{Math.abs(ecartInterac) < 1 ? 'Aucun' : argent(ecartInterac, true)}</span>} fort />
              </div>
              {d.nonAssocies > 0 && <p className="mt-2 text-[12px] text-amber-700">{d.nonAssocies} virement{d.nonAssocies > 1 ? 's' : ''} reçu{d.nonAssocies > 1 ? 's' : ''} pas encore associé{d.nonAssocies > 1 ? 's' : ''} à une vente : à régler dans « À déposer ».</p>}
              <p className="mt-2 text-[11.5px] text-gray-500">Un écart peut venir d&apos;un récurrent entré à la main ou d&apos;un virement reçu un autre mois que la vente.</p>
            </div>
            <label className="block">
              <span className="text-[12.5px] font-medium text-gray-700">Dépôts du mois selon QuickBooks (hors taxes, facultatif)</span>
              <input value={depots} onChange={x => setDepots(x.target.value)} inputMode="decimal" placeholder="ex. 345 000"
                className="mt-1 w-full rounded-[10px] bg-gray-50 px-3 py-2 text-[14px] tabular-nums ring-1 ring-black/[0.06] outline-none focus:ring-2 focus:ring-violet-500" />
              {ecartBanque !== null && <span className={cn('mt-1 block text-[12.5px]', Math.abs(ecartBanque) < 1 ? 'text-emerald-700' : 'text-amber-700')}>{Math.abs(ecartBanque) < 1 ? 'Le portail et QuickBooks concordent.' : `Écart de ${argent(ecartBanque, true)} entre le portail et QuickBooks.`}</span>}
            </label>
            <input value={note} onChange={x => setNote(x.target.value)} placeholder="Note (facultatif)"
              className="w-full rounded-[10px] bg-gray-50 px-3 py-2 text-[14px] ring-1 ring-black/[0.06] outline-none focus:ring-2 focus:ring-violet-500" />
            <div className="flex flex-wrap items-center gap-2">
              <button disabled={enCours} onClick={() => demarrer(async () => { try { await cloturerMois(mois, dep, note); onFermer(); router.refresh() } catch (x) { setErreur((x as Error).message) } })}
                className="rounded-full bg-gray-900 px-5 py-2.5 text-[14px] font-medium text-white disabled:opacity-50">{existante ? 'Mettre à jour la clôture' : `Clôturer ${MOIS[Number(mois.slice(5, 7)) - 1]}`}</button>
              {existante && <button disabled={enCours} onClick={() => demarrer(async () => { try { await rouvrirMois(mois); onFermer(); router.refresh() } catch (x) { setErreur((x as Error).message) } })}
                className="rounded-full px-4 py-2.5 text-[14px] font-medium text-gray-600 hover:bg-gray-100">Rouvrir le mois</button>}
            </div>
            <p className="text-[11.5px] text-gray-500">Une fois clôturé, les entrées du mois ne peuvent plus être modifiées ni supprimées. Un remboursement reste possible : il apparaîtra comme « modifié depuis la clôture ».</p>
          </div>
        )}
        {erreur && <p className="mt-3 text-[13px] text-rose-600">{erreur}</p>}
      </div>
    </div>
  )
}

type Chiffres = { ventes: number; nVentes: number; cashVentes: number; nRec: number; cashRec: number; alveo: number; nRemb: number; remb: number; cash: number; cashDetail: number }
const COURT = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc']

/** Bande des 12 derniers mois : une barre par mois (cash collecté), un clic choisit le mois. */
function BandeMois({ chiffresMois, mois, setMois, today }: { chiffresMois: (k: string) => Chiffres; mois: string | null; setMois: (m: string | null) => void; today: string }) {
  const liste = useMemo(() => {
    const l: string[] = []
    let k = today.slice(0, 7)
    for (let i = 0; i < 12; i++) { l.unshift(k); k = moisPrec(k) }
    return l.map(m => ({ k: m, cash: chiffresMois(m).cash }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today, chiffresMois])
  const max = Math.max(1, ...liste.map(m => m.cash))
  const i = mois ? liste.findIndex(m => m.k === mois) : -1
  useEffect(() => {
    const f = (ev: KeyboardEvent) => {
      const cible = ev.target as HTMLElement
      if (!mois || ['INPUT', 'TEXTAREA', 'SELECT'].includes(cible?.tagName)) return
      if (ev.key === 'ArrowLeft' && i > 0) setMois(liste[i - 1].k)
      if (ev.key === 'ArrowRight' && i >= 0 && i < liste.length - 1) setMois(liste[i + 1].k)
      if (ev.key === 'Escape') setMois(null)
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [mois, i, liste, setMois])
  return (
    <section className={cn(carte, 'p-5 sm:p-6')}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold text-gray-900">{mois ? nomMois(mois).replace(/^./, c => c.toUpperCase()) : 'Choisis un mois'}</h2>
          <p className="text-[12.5px] text-gray-500">{mois ? 'Flèches ← → pour changer de mois, Échap pour revenir à toute la période.' : 'Cash collecté des 12 derniers mois. Clique sur un mois pour voir son résumé.'}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button disabled={i <= 0} onClick={() => setMois(i > 0 ? liste[i - 1].k : liste[liste.length - 1].k)} className="rounded-full bg-gray-50 p-2 ring-1 ring-black/[0.06] disabled:opacity-30" aria-label="Mois précédent"><ChevronDown className="h-4 w-4 rotate-90" /></button>
          <button disabled={i < 0 || i >= liste.length - 1} onClick={() => setMois(liste[i + 1].k)} className="rounded-full bg-gray-50 p-2 ring-1 ring-black/[0.06] disabled:opacity-30" aria-label="Mois suivant"><ChevronDown className="h-4 w-4 -rotate-90" /></button>
          {mois && <button onClick={() => setMois(null)} className="rounded-full bg-gray-900 px-3.5 py-1.5 text-[12.5px] font-medium text-white">Toute la période</button>}
        </div>
      </div>
      <div className="grid h-28 grid-cols-12 items-end gap-1.5 sm:gap-2.5">
        {liste.map(m => {
          const actif = m.k === mois
          return (
            <button key={m.k} onClick={() => setMois(actif ? null : m.k)} title={`${nomMois(m.k)} : ${argent(m.cash)}`} className="group flex h-full flex-col items-center justify-end gap-1.5">
              <span className={cn('hidden text-[10.5px] tabular-nums sm:block', actif ? 'font-semibold text-gray-900' : 'text-transparent group-hover:text-gray-500')}>{Math.round(m.cash / 1000)} k</span>
              <span className={cn('w-full rounded-t-[6px] transition-all', actif ? 'bg-violet-600' : mois ? 'bg-gray-200 group-hover:bg-violet-300' : 'bg-violet-200 group-hover:bg-violet-400')} style={{ height: `${Math.max(4, (m.cash / max) * 100)}%` }} />
              <span className={cn('text-[11px]', actif ? 'font-semibold text-gray-900' : 'text-gray-500')}>{COURT[Number(m.k.slice(5, 7)) - 1]}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

/** Résumé d'un mois : tout sur un seul écran. */
function ResumeMois({ k, chiffres, prec, toutes, typeDe, profileMap, sante, objectif, cloture, fige, nbVerifs }: {
  k: string; chiffres: Chiffres; prec: Chiffres; toutes: EntreeTx[]; typeDe: (e: EntreeTx) => Type; profileMap: Map<string, string>
  sante: Sante; objectif: number; cloture: Cloture | null; fige: boolean; nbVerifs: number
}) {
  const ecart = (v: number, p: number) => (p ? (v - p) / p : null)
  const tuiles = [
    { l: 'Cash collecté', v: argent(chiffres.cash), d: ecart(chiffres.cash, prec.cash), s: null as string | null },
    { l: `Nouvelles ventes · ${chiffres.nVentes}`, v: argent(chiffres.ventes), d: ecart(chiffres.ventes, prec.ventes), s: `${argent(chiffres.cashVentes)} encaissés` },
    { l: `Récurrents · ${chiffres.nRec}`, v: argent(chiffres.cashRec), d: ecart(chiffres.cashRec, prec.cashRec), s: 'encaissés' },
    { l: 'Dépôts Alveo', v: argent(chiffres.alveo), d: null, s: null },
    { l: `Remboursements · ${chiffres.nRemb}`, v: argent(chiffres.remb), d: null, s: 'valeur des ventes remboursées', mauvais: true },
  ]
  // Classement du mois
  const top = (role: 'closed_by' | 'set_by') => {
    const m = new Map<string, number>()
    for (const e of toutes) if (e.entry_date.slice(0, 7) === k && !e.is_refunded && e[role] && typeDe(e) !== 'alveo') m.set(e[role]!, (m.get(e[role]!) ?? 0) + Number(e.collected))
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
  }
  // Taux du mois (onglet Santé)
  const iS = sante.mois.indexOf(k)
  const indic = new Map(sante.groupes.flatMap(g => g.indicateurs).map(x => [x.cle, x]))
  const val = (cle: string) => { const x = indic.get(cle); return x && iS >= 0 ? x.serie[iS] : null }
  const pctF = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)} %`)
  const taux = [
    { l: 'Taux de show', v: pctF(val('show')) },
    { l: 'Taux de closing', v: pctF(val('close')) },
    { l: 'Cash à la vente', v: pctF(val('avance')) },
  ]
  const pub = val('pub')
  return (
    <section className={cn(carte, 'space-y-6 p-5 sm:p-6')}>
      <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
        {cloture ? <span className="flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-gray-600"><Lock className="h-3 w-3" /> Clôturé le {dateC(cloture.le)}</span>
          : fige ? <span className="flex items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1 text-gray-600"><Lock className="h-3 w-3" /> Montant figé</span>
          : <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-800">Pas encore clôturé</span>}
        {nbVerifs > 0 && <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-800">{nbVerifs} point{nbVerifs > 1 ? 's' : ''} à vérifier</span>}
      </div>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[16px] bg-gray-100 sm:grid-cols-5">
        {tuiles.map(t => (
          <div key={t.l} className="bg-white p-4">
            <p className="text-[12px] text-gray-500">{t.l}</p>
            <p className={cn('mt-0.5 text-[20px] font-semibold tabular-nums', t.mauvais && chiffres.nRemb ? 'text-rose-600' : 'text-gray-900')}>{t.v}</p>
            {t.s && <p className="text-[11.5px] text-gray-400">{t.s}</p>}
            {t.d !== null && <p className={cn('text-[11.5px] tabular-nums', t.d >= 0 ? 'text-emerald-700' : 'text-rose-600')}>{t.d >= 0 ? '▲' : '▼'} {Math.abs(Math.round(t.d * 100))} % vs {MOIS[Number(moisPrec(k).slice(5, 7)) - 1]}</p>}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div>
          <p className="mb-2 text-[13px] font-semibold text-gray-900">Objectif du mois</p>
          {objectif > 0 ? (
            <>
              <div className="h-2.5 rounded-full bg-gray-100"><div className={cn('h-2.5 rounded-full', chiffres.cash >= objectif ? 'bg-emerald-500' : 'bg-violet-500')} style={{ width: `${Math.min(100, (chiffres.cash / objectif) * 100)}%` }} /></div>
              <p className="mt-1.5 text-[12.5px] tabular-nums text-gray-500">{Math.round((chiffres.cash / objectif) * 100)} % de {argent(objectif)}</p>
            </>
          ) : <p className="text-[12.5px] text-gray-400">Aucun objectif entré pour ce mois.</p>}
          <p className="mb-2 mt-5 text-[13px] font-semibold text-gray-900">Taux du mois</p>
          <div className="space-y-1.5">{taux.map(t => <div key={t.l} className="flex justify-between text-[13px]"><span className="text-gray-500">{t.l}</span><span className="font-medium tabular-nums text-gray-900">{t.v}</span></div>)}</div>
        </div>
        {([['Closers', top('closed_by')], ['Setters', top('set_by')]] as [string, [string, number][]][]).map(([titre, l]) => (
          <div key={titre}>
            <p className="mb-2 text-[13px] font-semibold text-gray-900">Meilleures {titre.toLowerCase()}</p>
            {l.length ? l.map(([id, c], n) => (
              <div key={id} className="flex items-center justify-between py-1.5 text-[13.5px]">
                <span className="flex items-center gap-2"><span className="w-4 text-[12px] font-semibold text-gray-400">{n + 1}</span>{profileMap.get(id) ?? '—'}</span>
                <span className="tabular-nums font-medium text-gray-900">{argent(c)}</span>
              </div>
            )) : <p className="text-[12.5px] text-gray-400">Pas de détail pour ce mois.</p>}
          </div>
        ))}
      </div>
      {pub !== null && pub > 0 && (
        <div className="flex flex-wrap gap-6 border-t border-gray-100 pt-4 text-[13px]">
          <span><span className="text-gray-500">Dépense pub </span><b className="font-semibold tabular-nums text-gray-900">{argent(pub)}</b></span>
          <span><span className="text-gray-500">Coût par vente </span><b className="font-semibold tabular-nums text-gray-900">{val('cac') !== null ? argent(val('cac')!) : '—'}</b></span>
          <span><span className="text-gray-500">Retour sur la pub </span><b className="font-semibold tabular-nums text-gray-900">{val('roas') !== null ? `${val('roas')!.toFixed(1)} x` : '—'}</b></span>
        </div>
      )}
    </section>
  )
}
