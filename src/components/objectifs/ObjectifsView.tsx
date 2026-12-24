'use client'

import React, { useEffect, useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight, Pencil, X, Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  libelleFenetre, decaler, DEBUT_JOUR_STANDARD,
  type BlocObjectif, type Cibles, type Periode, type RoleVente, type JourKPI,
} from '@/lib/objectifs'
import { enregistrerObjectif } from '@/app/(portal)/objectifs/actions'
import CalculateurActivite from './CalculateurActivite'
import CalculateurInvestissement, { type PlanInvestissement } from './CalculateurInvestissement'
import Anneaux, { type Anneau } from './Anneaux'
import Celebration from './Celebration'
import CartePlanSemaine from './CartePlanSemaine'
import type { PlanSemaine } from '@/lib/planSemaine'
import ObjectifsJourEquipe, { type ObjectifJourMembre } from './ObjectifsJourEquipe'
import type { Trophee, RecordPerso } from '@/lib/trophees'

// ── Types ─────────────────────────────────────────────────────────────

export interface Membre { id: string; nom: string; role: RoleVente }
export interface ResumeKPI { atteints: number; total: number; serie: number; meilleure: number }
export interface SuiviKPI { jours: JourKPI[]; mois: ResumeKPI; annee: ResumeKPI; moisDebut: string; moisFin: string }
export interface ApercuMembre { membre: Membre; blocs: BlocObjectif[]; kpi: SuiviKPI }
export interface Ratios {
  role: RoleVente
  jours: number
  appels: number; contacts: number; rdv: number; shows: number; pitchs: number; deals: number
  cashParDeal: number
}

export interface Gamification {
  action:   string | null
  trophees: Trophee[]
  records:  RecordPerso[]
  plan:     PlanInvestissement | null
  peutModifierPlan: boolean
  investissements: { id: string; date: string; montant: number; note: string | null }[]
  paieMois: number
}

interface Props {
  jeu:        Gamification | null
  plan:       PlanSemaine | null
  objectifsJour: ObjectifJourMembre[]
  isAdmin:    boolean
  membres:    Membre[]
  choisie:    Membre | null
  blocs:      BlocObjectif[]
  kpi:        SuiviKPI | null
  apercu:     ApercuMembre[]
  ratios:     Ratios | null
  reference:  string
  aujourdhui: string
  base?:      string            // page où on se trouve (Objectifs, ou Mon suivi des closers et setters)
  integre?:   boolean           // affiché dans Mon suivi : pas de marge ni de grand titre
  saisie?:    React.ReactNode   // carte « Ma journée » (Mon suivi)
  chiffres?:  React.ReactNode   // « Mes chiffres » : entonnoir, comparaisons, calendrier (Mon suivi)
  planJour?:  React.ReactNode   // « Mon plan » (Mon suivi)
  carriere?:  React.ReactNode   // « Ma carrière » : niveau et Club (Mon suivi)
}

// ── Format ────────────────────────────────────────────────────────────

const argent = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(n)
const nombre = (n: number) => new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 1 }).format(n)
const TITRES: Record<Periode, string> = { jour: 'Jour', semaine: 'Semaine', mois: 'Mois', annee: 'Année' }
const prenom = (nom: string) => nom.split(' ')[0]

// ── Rythme : où elle devrait être aujourd'hui ─────────────────────────

function rythme(b: BlocObjectif, reel: number, cible: number) {
  if (!cible) return null
  const attendu = cible * (b.fenetre.ecoules / b.fenetre.jours)
  if (b.fenetre.ecoules === 0) return { etat: 'avenir' as const, ecart: 0, attendu }
  if (reel >= cible) return { etat: 'atteint' as const, ecart: reel - cible, attendu }
  const ecart = reel - attendu
  return { etat: ecart >= 0 ? ('avance' as const) : ('retard' as const), ecart, attendu }
}

// ── Barre de progression avec repère du rythme attendu ────────────────

function Barre({ reel, cible, attendu, grande }: { reel: number; cible: number; attendu?: number; grande?: boolean }) {
  const pct = cible ? Math.min(100, (reel / cible) * 100) : 0
  const rep = cible && attendu !== undefined ? Math.min(100, (attendu / cible) * 100) : null
  const ok = cible && reel >= (attendu ?? cible)
  return (
    <div className={cn('relative w-full rounded-full bg-black/[0.06]', grande ? 'h-2.5' : 'h-1.5')}>
      <div
        className={cn('absolute inset-y-0 left-0 rounded-full transition-[width] duration-700', ok ? 'bg-[#34c759]' : 'bg-violet-600')}
        style={{ width: `${pct}%` }}
      />
      {rep !== null && rep > 0 && rep < 100 && (
        <div className="absolute -top-1 -bottom-1 w-[2px] rounded bg-gray-900/70" style={{ left: `calc(${rep}% - 1px)` }} title="Où tu devrais être aujourd'hui" />
      )}
    </div>
  )
}

// ── Carte d'une période ───────────────────────────────────────────────

function CartePeriode({ b, role }: { b: BlocObjectif; role: RoleVente }) {
  const r = rythme(b, b.reel.cash, b.cible.cash)
  const fini = b.fenetre.ecoules >= b.fenetre.jours
  const lignes: { label: string; reel: number; cible: number; fmt: (n: number) => string }[] = [
    { label: role === 'closer' ? 'Ventes fermées' : 'Ventes settées', reel: b.reel.ventes, cible: b.cible.ventes, fmt: nombre },
    ...(role === 'setter' ? [
      { label: 'Rendez-vous bookés', reel: b.reel.rdv, cible: b.cible.rdv, fmt: nombre },
      { label: 'Confirmations au webinaire', reel: b.reel.confirmations, cible: b.cible.confirmations, fmt: nombre },
    ] : []),
    { label: 'Paie gagnée', reel: b.reel.paie, cible: b.cible.paie, fmt: argent },
  ]

  return (
    <div className="rounded-[22px] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] flex flex-col">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] font-semibold text-gray-900">{TITRES[b.fenetre.periode]}</p>
        <p className="text-[12px] text-gray-500">{libelleFenetre(b.fenetre)}</p>
      </div>

      <p className="mt-5 text-[12px] font-medium uppercase tracking-[0.06em] text-gray-500">Cash collecté</p>
      <div className="mt-1 flex items-baseline gap-2 flex-wrap">
        <span className="text-[40px] leading-none font-semibold tracking-[-0.03em] tabular-nums text-gray-900">{argent(b.reel.cash)}</span>
        {b.cible.cash > 0 && <span className="text-[17px] text-gray-400 tabular-nums">/ {argent(b.cible.cash)}</span>}
      </div>

      {b.cible.cash > 0 ? (
        <>
          <div className="mt-4"><Barre reel={b.reel.cash} cible={b.cible.cash} attendu={fini ? undefined : r?.attendu} grande /></div>
          <div className="mt-3 flex items-center justify-between text-[13px]">
            <span className="tabular-nums text-gray-500">{Math.round((b.reel.cash / b.cible.cash) * 100)} % de l&apos;objectif</span>
            {r && r.etat === 'atteint' && <span className="font-medium text-[#248a3d]">Objectif atteint 🎉</span>}
            {r && r.etat === 'avance' && <span className="font-medium text-[#248a3d]">En avance de {argent(r.ecart)}</span>}
            {r && r.etat === 'retard' && <span className="font-medium text-[#c93400]">{fini ? 'Manqué de' : 'En retard de'} {argent(-r.ecart)}</span>}
            {r && r.etat === 'avenir' && <span className="text-gray-400">Pas encore commencé</span>}
          </div>
          {b.derive && <p className="mt-2 text-[11.5px] text-gray-400">Objectif calculé à partir de l&apos;objectif {b.fenetre.periode === 'semaine' ? 'du mois' : "de l'année"}.</p>}
        </>
      ) : (
        <p className="mt-4 text-[13px] text-gray-400">Aucun objectif fixé pour cette période.</p>
      )}

      <div className="mt-6 pt-5 border-t border-black/[0.06] space-y-4">
        {lignes.map(l => (
          <div key={l.label}>
            <div className="flex items-baseline justify-between text-[13px]">
              <span className="text-gray-600">{l.label}</span>
              <span className="tabular-nums">
                <span className="font-semibold text-gray-900">{l.fmt(l.reel)}</span>
                {l.cible > 0 && <span className="text-gray-400"> / {l.fmt(l.cible)}</span>}
              </span>
            </div>
            {l.cible > 0 && <div className="mt-2"><Barre reel={l.reel} cible={l.cible} /></div>}
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Carte du jour ─────────────────────────────────────────────────────
// Closers : deals fermés. Setters : confirmations au webinaire (lundi et mardi) et RDV bookés.

function CarteJour({ b, role }: { b: BlocObjectif; role: RoleVente }) {
  const jourSemaine = new Date(b.fenetre.debut + 'T00:00:00Z').getUTCDay() // 1 = lundi, 2 = mardi
  const jourWebi = jourSemaine === 1 || jourSemaine === 2
  const mesures = role === 'closer'
    ? [{ label: 'Deals fermés', reel: b.reel.ventes, cible: b.cible.ventes }]
    : [
        ...(jourWebi || b.reel.confirmations > 0 ? [{ label: 'Confirmations au webinaire', reel: b.reel.confirmations, cible: b.cible.confirmations }] : []),
        { label: 'Rendez-vous bookés', reel: b.reel.rdv, cible: b.cible.rdv },
      ]
  return (
    <div className="rounded-[22px] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] font-semibold text-gray-900">Jour</p>
        <p className="text-[12px] text-gray-500">{libelleFenetre(b.fenetre)}</p>
      </div>
      <div className={cn('mt-4 grid gap-6', mesures.length > 1 ? 'sm:grid-cols-2' : '')}>
        {mesures.map(m => {
          const atteint = m.cible > 0 && m.reel >= m.cible
          return (
            <div key={m.label}>
              <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-gray-500">{m.label}</p>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-[48px] leading-none font-semibold tracking-[-0.03em] tabular-nums text-gray-900">{nombre(m.reel)}</span>
                {m.cible > 0 && <span className="text-[20px] text-gray-400 tabular-nums">/ {nombre(m.cible)}</span>}
              </div>
              {m.cible > 0 ? (
                <>
                  <div className="mt-4"><Barre reel={m.reel} cible={m.cible} grande /></div>
                  <p className={cn('mt-2.5 text-[13px] font-medium', atteint ? 'text-[#248a3d]' : 'text-gray-500')}>
                    {atteint ? 'Objectif du jour atteint 🎉' : `Encore ${nombre(m.cible - m.reel)} pour l'objectif du jour`}
                  </p>
                </>
              ) : (
                <p className="mt-3 text-[13px] text-gray-400">Aucun objectif du jour fixé.</p>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Suivi : objectif du jour atteint ──────────────────────────────────

const MESURE: Record<JourKPI['mesure'], string> = { deals: 'deals', confirmations: 'confirmations', rdv: 'RDV' }
const JOURS_COURTS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']

function SectionKPI({ kpi }: { kpi: SuiviKPI }) {
  const parDate = new Map(kpi.jours.map(j => [j.date, j]))
  const debut = new Date(kpi.moisDebut + 'T00:00:00Z')
  const nbJours = new Date(kpi.moisFin + 'T00:00:00Z').getUTCDate()
  const decal = (debut.getUTCDay() + 6) % 7
  const cases: (string | null)[] = [...Array(decal).fill(null), ...Array.from({ length: nbJours }, (_, i) => `${kpi.moisDebut.slice(0, 8)}${String(i + 1).padStart(2, '0')}`)]
  const pct = (r: ResumeKPI) => (r.total ? Math.round((r.atteints / r.total) * 100) : 0)
  const nomMois = new Intl.DateTimeFormat('fr-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(debut)

  return (
    <section className="rounded-[22px] bg-white p-6 sm:p-8 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]">
      <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">Objectif du jour atteint</h2>
      <p className="text-[13px] text-gray-500">Chaque jour travaillé où l&apos;objectif du jour a été atteint (closers : deals ; setters : confirmations le lundi et mardi, RDV bookés les autres jours).</p>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-8">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 content-start">
          {[
            { label: 'Ce mois-ci', val: `${kpi.mois.atteints}`, sous: `sur ${kpi.mois.total} jours · ${pct(kpi.mois)} %` },
            { label: 'Cette année', val: `${kpi.annee.atteints}`, sous: `sur ${kpi.annee.total} jours · ${pct(kpi.annee)} %` },
            { label: 'Série en cours', val: `${kpi.annee.serie}`, sous: kpi.annee.serie > 1 ? 'jours de suite 🔥' : 'jour de suite' },
            { label: 'Meilleure série', val: `${kpi.annee.meilleure}`, sous: 'jours de suite cette année' },
          ].map(x => (
            <div key={x.label} className="rounded-[16px] bg-gray-50 px-4 py-4">
              <p className="text-[12px] text-gray-500">{x.label}</p>
              <p className="mt-1 text-[32px] leading-none font-semibold tracking-tight tabular-nums text-gray-900">{x.val}</p>
              <p className="mt-1.5 text-[12px] text-gray-500">{x.sous}</p>
            </div>
          ))}
        </div>

        <div>
          <p className="mb-2 text-[13px] font-medium text-gray-900 first-letter:uppercase">{nomMois}</p>
          <div className="grid grid-cols-7 gap-1.5 text-center">
            {JOURS_COURTS.map((j, i) => <span key={i} className="text-[11px] font-medium text-gray-400">{j}</span>)}
            {cases.map((date, i) => {
              if (!date) return <span key={i} />
              const j = parDate.get(date)
              const no = Number(date.slice(8))
              return (
                <span key={date}
                  title={j ? `${j.reel} ${MESURE[j.mesure]} sur ${j.cible}` : 'Non compté'}
                  className={cn('flex h-8 w-8 items-center justify-center rounded-full text-[12px] tabular-nums',
                    j?.atteint ? 'bg-[#34c759] text-white font-semibold'
                      : j ? 'bg-[#ff3b30]/10 text-[#c93400] font-medium ring-1 ring-[#ff3b30]/25'
                      : 'text-gray-300')}>
                  {no}
                </span>
              )
            })}
          </div>
          <div className="mt-3 flex items-center gap-4 text-[11.5px] text-gray-500">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#34c759]" /> Atteint</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#ff3b30]/30" /> Manqué</span>
          </div>
        </div>
      </div>
      {kpi.annee.total === 0 && <p className="mt-4 text-[13px] text-gray-400">Aucun jour compté : il faut un objectif du jour (bouton Modifier) et des stats entrées dans Mon suivi.</p>}
    </section>
  )
}

// ── Formulaire admin ──────────────────────────────────────────────────

function EditeurObjectifs({ membre, blocs, onFermer }: { membre: Membre; blocs: BlocObjectif[]; onFermer: () => void }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [erreur, setErreur] = useState<string | null>(null)
  const [valeurs, setValeurs] = useState<Record<Periode, Cibles>>(() =>
    Object.fromEntries(blocs.map(b => [b.fenetre.periode, b.derive ? { cash: 0, ventes: 0, rdv: 0, paie: 0, confirmations: 0 } : { ...b.cible }])) as Record<Periode, Cibles>,
  )
  const champsJour: { cle: keyof Cibles; label: string; unite: string }[] = membre.role === 'closer'
    ? [{ cle: 'ventes', label: 'Deals fermés', unite: '' }]
    : [{ cle: 'confirmations', label: 'Confirmations webi (lun. et mar.)', unite: '' }, { cle: 'rdv', label: 'Rendez-vous bookés', unite: '' }]
  const champs: { cle: keyof Cibles; label: string; unite: string }[] = [
    { cle: 'cash', label: 'Cash collecté', unite: '$' },
    { cle: 'ventes', label: membre.role === 'closer' ? 'Ventes fermées' : 'Ventes settées', unite: '' },
    ...(membre.role === 'setter' ? [
      { cle: 'rdv' as const, label: 'Rendez-vous bookés', unite: '' },
      { cle: 'confirmations' as const, label: 'Confirmations webi', unite: '' },
    ] : []),
    { cle: 'paie', label: 'Paie visée', unite: '$' },
  ]

  const enregistrer = () => demarrer(async () => {
    setErreur(null)
    try {
      for (const b of blocs) await enregistrerObjectif(membre.id, b.fenetre.periode, b.fenetre.periode === 'jour' ? DEBUT_JOUR_STANDARD : b.fenetre.debut, valeurs[b.fenetre.periode])
      router.refresh()
      onFermer()
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Erreur')
    }
  })

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-6">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-[2px]" onClick={onFermer} />
      <div className="relative w-full max-w-5xl rounded-t-[22px] sm:rounded-[22px] bg-white shadow-2xl">
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-black/[0.06]">
          <div>
            <h2 className="text-[17px] font-semibold text-gray-900">Objectifs de {prenom(membre.nom)}</h2>
            <p className="text-[12.5px] text-gray-500">Laisse à 0 la semaine ou le mois pour qu&apos;ils soient calculés à partir de l&apos;année.</p>
          </div>
          <button onClick={onFermer} aria-label="Fermer" className="rounded-full p-1.5 text-gray-400 hover:bg-black/[0.05] hover:text-gray-900"><X size={18} /></button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-5 p-6 max-h-[70vh] overflow-y-auto">
          {blocs.map(b => (
            <div key={b.fenetre.periode} className="space-y-3">
              <div>
                <p className="text-[13px] font-semibold text-gray-900">{TITRES[b.fenetre.periode]}</p>
                <p className="text-[12px] text-gray-500">{b.fenetre.periode === 'jour' ? 'Chaque jour' : libelleFenetre(b.fenetre)}</p>
              </div>
              {(b.fenetre.periode === 'jour' ? champsJour : champs).map(c => (
                <label key={c.cle} className="block">
                  <span className="text-[12px] text-gray-500">{c.label}</span>
                  <div className="mt-1 flex items-center rounded-[10px] bg-gray-50 ring-1 ring-black/[0.06] focus-within:ring-2 focus-within:ring-violet-500">
                    <input
                      type="number" min={0} inputMode="decimal"
                      value={valeurs[b.fenetre.periode][c.cle] || ''}
                      placeholder={b.derive && b.cible[c.cle] ? `${Math.round(b.cible[c.cle])} (calculé)` : '0'}
                      onChange={e => setValeurs(v => ({ ...v, [b.fenetre.periode]: { ...v[b.fenetre.periode], [c.cle]: Number(e.target.value) } }))}
                      className="w-full bg-transparent px-3 py-2 text-[14px] tabular-nums outline-none"
                    />
                    {c.unite && <span className="pr-3 text-[13px] text-gray-400">{c.unite}</span>}
                  </div>
                </label>
              ))}
            </div>
          ))}
        </div>
        <div className="flex items-center justify-end gap-3 px-6 pb-6">
          {erreur && <p className="mr-auto text-[13px] text-red-600">{erreur}</p>}
          <button onClick={onFermer} className="rounded-full px-4 py-2 text-[14px] font-medium text-gray-700 hover:bg-black/[0.05]">Annuler</button>
          <button onClick={enregistrer} disabled={enCours} className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-5 py-2 text-[14px] font-medium text-white hover:bg-violet-700 disabled:opacity-60">
            <Check size={15} /> {enCours ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Vue d'équipe (admin) ──────────────────────────────────────────────

function VueEquipe({ apercu, reference }: { apercu: ApercuMembre[]; reference: string }) {
  const groupes: { titre: string; role: RoleVente }[] = [{ titre: 'Closers', role: 'closer' }, { titre: 'Setters', role: 'setter' }]
  return (
    <div className="space-y-10">
      {groupes.map(g => (
        <section key={g.role}>
          <h2 className="mb-3 text-[20px] font-semibold tracking-tight text-gray-900">{g.titre}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {apercu.filter(a => a.membre.role === g.role).map(({ membre, blocs, kpi }) => (
              <Link key={membre.id} href={`/objectifs?u=${membre.id}&d=${reference}`}
                className="group rounded-[20px] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] hover:shadow-[0_2px_4px_rgba(0,0,0,0.05),0_10px_30px_rgba(0,0,0,0.08)] transition-shadow">
                <div className="flex items-center justify-between">
                  <p className="text-[15px] font-semibold text-gray-900">{membre.nom}</p>
                  <ChevronRight size={16} className="text-gray-300 group-hover:text-gray-500" />
                </div>
                <div className="mt-4 space-y-3.5">
                  {blocs.map(b => {
                    if (b.fenetre.periode === 'jour') {
                      const reel = membre.role === 'closer' ? b.reel.ventes : b.reel.rdv
                      const cible = membre.role === 'closer' ? b.cible.ventes : b.cible.rdv
                      return (
                        <div key="jour">
                          <div className="flex items-baseline justify-between text-[12.5px]">
                            <span className="text-gray-500">Aujourd&apos;hui · {membre.role === 'closer' ? 'deals' : 'RDV bookés'}</span>
                            <span className="tabular-nums"><span className="font-semibold text-gray-900">{nombre(reel)}</span>{cible > 0 && <span className="text-gray-400"> / {nombre(cible)}</span>}</span>
                          </div>
                          <div className="mt-1.5"><Barre reel={reel} cible={cible} /></div>
                        </div>
                      )
                    }
                    const r = rythme(b, b.reel.cash, b.cible.cash)
                    return (
                      <div key={b.fenetre.periode}>
                        <div className="flex items-baseline justify-between text-[12.5px]">
                          <span className="text-gray-500">{TITRES[b.fenetre.periode]}</span>
                          <span className="tabular-nums">
                            <span className="font-semibold text-gray-900">{argent(b.reel.cash)}</span>
                            {b.cible.cash > 0 && <span className="text-gray-400"> / {argent(b.cible.cash)}</span>}
                          </span>
                        </div>
                        <div className="mt-1.5"><Barre reel={b.reel.cash} cible={b.cible.cash} attendu={r?.attendu} /></div>
                      </div>
                    )
                  })}
                </div>
                {kpi.mois.total > 0 && (
                  <p className="mt-4 pt-3 border-t border-black/[0.06] text-[12.5px] text-gray-500">
                    Objectif du jour atteint : <span className="font-semibold text-gray-900 tabular-nums">{kpi.mois.atteints} / {kpi.mois.total}</span> jours ce mois
                    {kpi.annee.serie > 1 && <span> · série de {kpi.annee.serie} 🔥</span>}
                  </p>
                )}
                {blocs.every(b => !b.cible.cash && !b.cible.ventes && !b.cible.rdv) && <p className="mt-3 text-[12px] text-[#c93400]">Aucun objectif fixé</p>}
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

// ── Anneaux + prochaine action ────────────────────────────────────────

const COULEURS = {
  jour:    { couleur: '#FF2D55', fond: 'rgba(255,45,85,0.14)' },
  semaine: { couleur: '#A2E000', fond: 'rgba(162,224,0,0.18)' },
  mois:    { couleur: '#00C7BE', fond: 'rgba(0,199,190,0.16)' },
}

function anneauxDe(blocs: BlocObjectif[], role: RoleVente): Anneau[] {
  const res: Anneau[] = []
  const jour = blocs.find(b => b.fenetre.periode === 'jour')
  if (jour) {
    const dow = new Date(jour.fenetre.debut + 'T00:00:00Z').getUTCDay()
    const [reel, cible, mot] = role === 'closer'
      ? [jour.reel.ventes, jour.cible.ventes, 'deals']
      : dow === 1 || dow === 2 ? [jour.reel.confirmations, jour.cible.confirmations, 'confirmations'] : [jour.reel.rdv, jour.cible.rdv, 'RDV']
    res.push({ cle: 'jour', label: "Aujourd'hui", valeur: cible ? `${nombre(reel)} / ${nombre(cible)} ${mot}` : `${nombre(reel)} ${mot}`, pct: cible ? reel / cible : 0, ...COULEURS.jour })
  }
  for (const per of ['semaine', 'mois'] as const) {
    const b = blocs.find(x => x.fenetre.periode === per)
    if (!b) continue
    res.push({
      cle: per, label: per === 'semaine' ? 'Cette semaine' : 'Ce mois-ci',
      valeur: b.cible.cash ? `${argent(b.reel.cash)} / ${argent(b.cible.cash)}` : argent(b.reel.cash),
      pct: b.cible.cash ? b.reel.cash / b.cible.cash : 0, ...COULEURS[per],
    })
  }
  return res
}

function SectionAnneaux({ blocs, role, action, niveau }: { blocs: BlocObjectif[]; role: RoleVente; action: string | null; niveau?: string }) {
  const anneaux = anneauxDe(blocs, role)
  return (
    <section className="rounded-[22px] bg-white p-6 sm:p-8 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]">
      <div className="grid grid-cols-1 lg:grid-cols-[auto_1fr] items-center gap-8">
        <Anneaux anneaux={anneaux} taille={210} />
        <div className="lg:pl-8 lg:border-l border-black/[0.06]">
          <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-gray-500">Ta prochaine action</p>
          <p className="mt-2 text-[24px] sm:text-[28px] leading-snug font-semibold tracking-tight text-gray-900">
            {action ?? 'Aucun objectif fixé pour l’instant.'}
          </p>
          {niveau && <p className="mt-3 text-[13px] text-gray-500">{niveau}</p>}
        </div>
      </div>
    </section>
  )
}

// ── Trophées ──────────────────────────────────────────────────────────

const dateCourte = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))

function SectionTrophees({ trophees }: { trophees: Trophee[] }) {
  const obtenus = trophees.filter(t => t.obtenu).length
  return (
    <section className="rounded-[22px] bg-white p-6 sm:p-8 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">Trophées</h2>
        <p className="text-[13px] text-gray-500 tabular-nums">{obtenus} sur {trophees.length} débloqués</p>
      </div>
      <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {trophees.map(t => (
          <div key={t.cle} className={cn('rounded-[18px] px-4 py-5 text-center transition', t.obtenu ? 'bg-gradient-to-b from-[#fff8e6] to-white ring-1 ring-[#ffcc00]/40' : 'bg-gray-50')}>
            <div className={cn('mx-auto flex h-14 w-14 items-center justify-center rounded-full text-[28px]', t.obtenu ? 'bg-white shadow-[0_2px_10px_rgba(255,180,0,0.35)]' : 'bg-white/70 grayscale opacity-40')}>
              {t.icone}
            </div>
            <p className={cn('mt-3 text-[13px] font-semibold leading-tight', t.obtenu ? 'text-gray-900' : 'text-gray-500')}>{t.titre}</p>
            <p className="mt-1 text-[11.5px] leading-snug text-gray-500">{t.detail}</p>
            {t.obtenu && t.quand && <p className="mt-1.5 text-[11px] font-medium text-[#b58100]">{dateCourte(t.quand)}</p>}
            {!t.obtenu && t.progres !== undefined && t.progres > 0 && (
              <div className="mx-auto mt-3 h-1 w-16 rounded-full bg-black/[0.07]">
                <div className="h-1 rounded-full bg-gray-400" style={{ width: `${Math.round(t.progres * 100)}%` }} />
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}

// ── Records personnels ────────────────────────────────────────────────

function SectionRecords({ records }: { records: RecordPerso[] }) {
  if (!records.length) return null
  const libelle = (r: RecordPerso) => r.periode === 'jour' ? dateCourte(r.date)
    : r.periode === 'semaine' ? `semaine du ${dateCourte(r.date)}`
    : new Intl.DateTimeFormat('fr-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(r.date + 'T00:00:00Z'))
  return (
    <section className="rounded-[22px] bg-white p-6 sm:p-8 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]">
      <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">Tes records</h2>
      <p className="text-[13px] text-gray-500">Ta seule compétition, c&apos;est toi.</p>
      <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
        {records.map(r => (
          <div key={r.cle} className="rounded-[16px] bg-gray-50 px-4 py-4">
            <p className="text-[12px] text-gray-500">{r.titre}</p>
            {r.nouveau && <span className="mt-1 inline-block rounded-full bg-[#FF2D55] px-2 py-0.5 text-[10.5px] font-semibold text-white">Nouveau record</span>}
            <p className="mt-1 text-[26px] leading-none font-semibold tracking-tight tabular-nums text-gray-900">{r.format === 'argent' ? argent(r.valeur) : nombre(r.valeur)}</p>
            <p className="mt-1.5 text-[12px] text-gray-500 first-letter:uppercase">{libelle(r)}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

// ── Page ──────────────────────────────────────────────────────────────

export default function ObjectifsView({ jeu, plan, objectifsJour, isAdmin, membres, choisie, blocs, kpi, apercu, ratios, reference, aujourdhui, base = '/objectifs', integre, saisie, chiffres, planJour, carriere }: Props) {
  const router = useRouter()
  const [edition, setEdition] = useState(false)
  const [maj, setMaj] = useState(() => new Date())

  // Mise à jour automatique : on compare au réel à chaque minute
  useEffect(() => {
    const t = setInterval(() => { router.refresh(); setMaj(new Date()) }, 60_000)
    return () => clearInterval(t)
  }, [router])

  // Ce qui mérite une célébration (une seule fois chacun)
  const evenements = useMemo(() => {
    if (!jeu || !choisie || reference !== aujourdhui) return []
    const ev: { cle: string; message: string }[] = []
    for (const a of anneauxDe(blocs, choisie.role)) {
      if (a.pct < 1) continue
      const b = blocs.find(x => x.fenetre.periode === a.cle)!
      ev.push({ cle: `anneau-${a.cle}-${b.fenetre.debut}`, message: a.cle === 'jour' ? 'Anneau du jour fermé 🎉' : a.cle === 'semaine' ? 'Semaine fermée. Bravo 🎉' : 'Mois fermé. Énorme 🏆' })
    }
    for (const t of jeu.trophees) if (t.obtenu) ev.push({ cle: `trophee-${t.cle}-${t.quand ?? (t.cle === 'premier' ? aujourdhui.slice(0, 7) : aujourdhui.slice(0, 4))}`, message: `Trophée débloqué : ${t.titre} ${t.icone}` })
    for (const r of jeu.records) if (r.nouveau) ev.push({ cle: `record-${r.cle}-${r.date}-${Math.round(r.valeur)}`, message: `Nouveau record : ${r.titre.toLowerCase()} 🚀` })
    return ev
  }, [jeu, choisie, blocs, reference, aujourdhui])

  const lien = (d: string, u = choisie?.id) => `${base}?${u && isAdmin ? `u=${u}&` : ''}d=${d}`
  const estAujourdhui = reference === aujourdhui
  const titreDate = new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(reference + 'T00:00:00Z'))

  return (
    <div className={integre ? '' : 'mx-auto max-w-6xl px-5 sm:px-8 py-8 sm:py-12'}>
      {/* En-tête */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-gray-500 first-letter:uppercase">{titreDate}</p>
          <h1 className="mt-1 text-[34px] sm:text-[40px] leading-tight font-semibold tracking-[-0.03em] text-gray-900">
            {choisie ? (isAdmin ? `Objectifs de ${prenom(choisie.nom)}` : integre ? 'Mon tableau de bord' : 'Mes objectifs') : "Objectifs de l'équipe"}
          </h1>
          <p className="mt-1 text-[13px] text-gray-400">Mis à jour automatiquement · {maj.toLocaleTimeString('fr-CA', { hour: '2-digit', minute: '2-digit' })}</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-full bg-white p-1 shadow-[0_1px_2px_rgba(0,0,0,0.05)] ring-1 ring-black/[0.05]">
            <Link href={lien(decaler('jour', reference, -1))} aria-label="Jour précédent" className="rounded-full p-1.5 text-gray-500 hover:bg-black/[0.05] hover:text-gray-900"><ChevronLeft size={16} /></Link>
            <Link href={lien(aujourdhui)} className={cn('rounded-full px-3 py-1 text-[13px] font-medium', estAujourdhui ? 'text-gray-400' : 'text-gray-900 hover:bg-black/[0.05]')}>Aujourd&apos;hui</Link>
            <Link href={lien(decaler('jour', reference, 1))} aria-label="Jour suivant" className="rounded-full p-1.5 text-gray-500 hover:bg-black/[0.05] hover:text-gray-900"><ChevronRight size={16} /></Link>
          </div>
          {isAdmin && choisie && (
            <button onClick={() => setEdition(true)} className="inline-flex items-center gap-1.5 rounded-full bg-gray-900 px-4 py-2 text-[13px] font-medium text-white hover:bg-gray-800">
              <Pencil size={14} /> Modifier
            </button>
          )}
        </div>
      </div>

      {/* Choix de la membre (admin) */}
      {isAdmin && (
        <div className="mt-7 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" style={{ scrollbarWidth: 'none' }}>
          <Link href={`/objectifs?d=${reference}`}
            className={cn('shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors', !choisie ? 'bg-gray-900 text-white' : 'bg-white text-gray-700 ring-1 ring-black/[0.06] hover:bg-gray-100')}>
            Toute l&apos;équipe
          </Link>
          {membres.map(m => (
            <Link key={m.id} href={lien(reference, m.id)}
              className={cn('shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors', choisie?.id === m.id ? 'bg-gray-900 text-white' : 'bg-white text-gray-700 ring-1 ring-black/[0.06] hover:bg-gray-100')}>
              {prenom(m.nom)}
            </Link>
          ))}
        </div>
      )}

      <div className="mt-8">
        {choisie ? (
          <div className="space-y-10">
            {jeu && <SectionAnneaux blocs={blocs} role={choisie.role} action={jeu.action} />}
            {saisie}
            {chiffres}
            {planJour}
            {plan && (
              <section className="rounded-[22px] bg-white p-6 sm:p-8 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]">
                <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">{isAdmin ? 'Sa semaine' : 'Ta semaine'}</h2>
                <p className="mb-5 text-[13px] text-gray-500">Ce qu&apos;il reste à aller chercher en nouvelles ventes, une fois comptés le cash déjà encaissé et les versements récurrents attendus.</p>
                <CartePlanSemaine plan={plan} />
              </section>
            )}
            <div className="space-y-5">
              {blocs.filter(b => b.fenetre.periode === 'jour').map(b => <CarteJour key="jour" b={b} role={choisie.role} />)}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {blocs.filter(b => b.fenetre.periode !== 'jour').map(b => <CartePeriode key={b.fenetre.periode} b={b} role={choisie.role} />)}
              </div>
            </div>
            {kpi && <SectionKPI kpi={kpi} />}
            {carriere}
            {jeu && <SectionTrophees trophees={jeu.trophees} />}
            {jeu && <SectionRecords records={jeu.records} />}
            {ratios && (
              <CalculateurActivite
                ratios={ratios}
                objectifVentesSemaine={plan?.dealsNecessaires ?? blocs.find(b => b.fenetre.periode === 'semaine')?.cible.ventes ?? 0}
                objectifCashSemaine={plan && plan.objectif ? plan.reste : (blocs.find(b => b.fenetre.periode === 'semaine')?.cible.cash ?? 0)}
              />
            )}
            {jeu && <CalculateurInvestissement key={choisie.id} plan={jeu.plan} peutModifier={jeu.peutModifierPlan} paieMois={jeu.paieMois} investissements={jeu.investissements} aujourdhui={aujourdhui} />}
          </div>
        ) : (
          <div className="space-y-10">
            {isAdmin && objectifsJour.length > 0 && <ObjectifsJourEquipe key={reference} date={reference} membres={objectifsJour} />}
            <VueEquipe apercu={apercu} reference={reference} />
          </div>
        )}
      </div>

      {jeu && choisie && !isAdmin && <Celebration cleUtilisatrice={choisie.id} evenements={evenements} />}
      {edition && choisie && <EditeurObjectifs membre={choisie} blocs={blocs} onFermer={() => setEdition(false)} />}
    </div>
  )
}
