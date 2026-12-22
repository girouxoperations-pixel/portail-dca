'use client'

import { useEffect, useState, useTransition } from 'react'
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

interface Props {
  isAdmin:    boolean
  membres:    Membre[]
  choisie:    Membre | null
  blocs:      BlocObjectif[]
  kpi:        SuiviKPI | null
  apercu:     ApercuMembre[]
  ratios:     Ratios | null
  reference:  string
  aujourdhui: string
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

// ── Page ──────────────────────────────────────────────────────────────

export default function ObjectifsView({ isAdmin, membres, choisie, blocs, kpi, apercu, ratios, reference, aujourdhui }: Props) {
  const router = useRouter()
  const [edition, setEdition] = useState(false)
  const [maj, setMaj] = useState(() => new Date())

  // Mise à jour automatique : on compare au réel à chaque minute
  useEffect(() => {
    const t = setInterval(() => { router.refresh(); setMaj(new Date()) }, 60_000)
    return () => clearInterval(t)
  }, [router])

  const lien = (d: string, u = choisie?.id) => `/objectifs?${u && isAdmin ? `u=${u}&` : ''}d=${d}`
  const estAujourdhui = reference === aujourdhui
  const titreDate = new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(reference + 'T00:00:00Z'))

  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8 py-8 sm:py-12">
      {/* En-tête */}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-gray-500 first-letter:uppercase">{titreDate}</p>
          <h1 className="mt-1 text-[34px] sm:text-[40px] leading-tight font-semibold tracking-[-0.03em] text-gray-900">
            {choisie ? (isAdmin ? `Objectifs de ${prenom(choisie.nom)}` : 'Mes objectifs') : "Objectifs de l'équipe"}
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
            <div className="space-y-5">
              {blocs.filter(b => b.fenetre.periode === 'jour').map(b => <CarteJour key="jour" b={b} role={choisie.role} />)}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {blocs.filter(b => b.fenetre.periode !== 'jour').map(b => <CartePeriode key={b.fenetre.periode} b={b} role={choisie.role} />)}
              </div>
            </div>
            {kpi && <SectionKPI kpi={kpi} />}
            {ratios && (
              <CalculateurActivite
                ratios={ratios}
                objectifVentesSemaine={blocs.find(b => b.fenetre.periode === 'semaine')?.cible.ventes ?? 0}
                objectifCashSemaine={blocs.find(b => b.fenetre.periode === 'semaine')?.cible.cash ?? 0}
              />
            )}
          </div>
        ) : (
          <VueEquipe apercu={apercu} reference={reference} />
        )}
      </div>

      {edition && choisie && <EditeurObjectifs membre={choisie} blocs={blocs} onFermer={() => setEdition(false)} />}
    </div>
  )
}
