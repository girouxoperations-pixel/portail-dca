'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight, ChevronDown, ArrowUpRight, Presentation } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { BlocObjectif, Fenetre, RoleVente } from '@/lib/objectifs'
import type { PlanSemaine } from '@/lib/planSemaine'
import AujourdhuiView from '@/components/dashboard/AujourdhuiView'
import type { Aujourdhui } from '@/lib/aujourdhui'
import CartePlanSemaine from '@/components/objectifs/CartePlanSemaine'

export interface LigneMembre {
  membre:     { id: string; nom: string; role: RoleVente }
  mois:       BlocObjectif
  kpi:        { atteints: number; total: number; serie: number; meilleure: number }
  projection: number
  plan:       PlanSemaine | null
  jour:       { reel: number; cible: number; mot: string } | null
}

export interface AFaire { ton: 'rouge' | 'orange' | 'gris'; titre: string; detail: string; lien?: string; action: string }

function SectionAFaire({ items }: { items: AFaire[] }) {
  return (
    <section className={cn(carte, 'px-5 py-4')}>
      <h2 className="text-[15px] font-semibold text-gray-900">À faire aujourd&apos;hui</h2>
      {items.length === 0 ? <p className="mt-2 text-[14px] text-gray-500">Rien ne demande ton attention. Tout roule. ✨</p> : (
        <ul className="mt-1 divide-y divide-black/[0.05]">
          {items.map((x, i) => (
            <li key={i} className="flex items-start gap-3 py-2.5">
              <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', x.ton === 'rouge' ? 'bg-[#ff3b30]' : x.ton === 'orange' ? 'bg-[#ff9500]' : 'bg-gray-400')} />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-gray-900">{x.titre}</p>
                <p className="text-[12.5px] text-gray-600 line-clamp-2">{x.detail}</p>
              </div>
              {x.lien
                ? <Link href={x.lien} className="shrink-0 rounded-full bg-gray-900 px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-gray-800">{x.action}</Link>
                : <span className="shrink-0 rounded-full bg-gray-100 px-3.5 py-1.5 text-[12.5px] font-medium text-gray-600">{x.action}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export interface Prevision {
  jours: number; joursTravail: number
  rdv: number; capacite: number; ventes: number; cash: number
  resteSemaine: number; resteMois: number
  parCloser: { id: string; nom: string; rdv: number; capacite: number; ventes: number; cash: number }[]
}

function SectionPrevision({ p }: { p: Prevision }) {
  const util = p.capacite ? p.rdv / p.capacite : null
  const etatUtil = util === null ? null
    : util >= 0.9 ? { t: 'Agendas presque pleins : la demande dépasse la capacité. Il faut plus de closers.', c: 'text-[#c93400]' }
    : util >= 0.65 ? { t: 'Bonne utilisation des agendas.', c: 'text-[#248a3d]' }
    : { t: 'Agendas peu remplis : le frein est en amont (leads, setters).', c: 'text-[#b25000]' }
  const couverture = p.resteSemaine > 0 ? p.cash / p.resteSemaine : null
  return (
    <section className={cn(carte, 'p-6 sm:p-8')}>
      <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">Les 7 prochains jours</h2>
      <p className="text-[13px] text-gray-500">Selon les RDV déjà à l&apos;agenda des closers (GHL) et leurs taux de show et de closing des 90 derniers jours.</p>
      <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-[16px] bg-gray-50 px-4 py-4"><p className="text-[12px] text-gray-500">RDV à l&apos;agenda</p><p className="mt-1 text-[28px] leading-none font-semibold tabular-nums text-gray-900">{p.rdv}</p><p className="mt-1.5 text-[12px] text-gray-500">{p.joursTravail} jours de travail</p></div>
        <div className="rounded-[16px] bg-gray-50 px-4 py-4"><p className="text-[12px] text-gray-500">Ventes prévues</p><p className="mt-1 text-[28px] leading-none font-semibold tabular-nums text-gray-900">{Math.round(p.ventes)}</p><p className="mt-1.5 text-[12px] text-gray-500">si les taux habituels tiennent</p></div>
        <div className="rounded-[16px] bg-gray-50 px-4 py-4"><p className="text-[12px] text-gray-500">Cash prévu</p><p className="mt-1 text-[28px] leading-none font-semibold tabular-nums text-gray-900">{argent(p.cash)}</p>
          <p className={cn('mt-1.5 text-[12px]', couverture === null ? 'text-gray-500' : couverture >= 1 ? 'text-[#248a3d]' : 'text-[#c93400]')}>{couverture === null ? 'objectif de la semaine couvert' : `couvre ${Math.round(couverture * 100)} % de ce qu'il reste cette semaine (${court(p.resteSemaine)})`}</p></div>
        <div className="rounded-[16px] bg-gray-50 px-4 py-4"><p className="text-[12px] text-gray-500">Capacité utilisée</p><p className="mt-1 text-[28px] leading-none font-semibold tabular-nums text-gray-900">{util === null ? '—' : `${Math.round(util * 100)} %`}</p><p className="mt-1.5 text-[12px] text-gray-500">{p.rdv} RDV sur ~{Math.round(p.capacite)} places</p></div>
      </div>
      {etatUtil && <p className={cn('mt-3 text-[13px] font-medium', etatUtil.c)}>{etatUtil.t}</p>}
      <div className="mt-5 space-y-2.5">
        {[...p.parCloser].sort((a, b) => (b.capacite ? b.rdv / b.capacite : 0) - (a.capacite ? a.rdv / a.capacite : 0)).map(c => {
          const u = c.capacite ? c.rdv / c.capacite : 0
          return (
            <div key={c.id} className="grid grid-cols-[90px_1fr_auto] items-center gap-3 text-[13px]">
              <span className="font-medium text-gray-900">{prenom(c.nom)}</span>
              <div className="relative h-2 rounded-full bg-black/[0.06]"><div className={cn('absolute inset-y-0 left-0 rounded-full', u >= 0.9 ? 'bg-[#ff3b30]' : u >= 0.65 ? 'bg-[#34c759]' : 'bg-[#ffcc00]')} style={{ width: `${Math.min(100, u * 100)}%` }} /></div>
              <span className="whitespace-nowrap text-right tabular-nums text-gray-500">{c.rdv} RDV / ~{Math.round(c.capacite)} places · {c.ventes.toLocaleString('fr-CA', { maximumFractionDigits: 1 })} ventes · {court(c.cash)}</span>
            </div>
          )
        })}
      </div>
      <p className="mt-4 text-[11.5px] text-gray-400">Capacité d&apos;une closer = le nombre de RDV qu&apos;elle a tenus dans ses journées les plus chargées (90e centile) × les jours de travail. Mis à jour toutes les 15 minutes.</p>
    </section>
  )
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const argent = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(Math.round(n))
const court = (n: number) => n >= 1_000_000 ? `${(n / 1e6).toLocaleString('fr-CA', { maximumFractionDigits: 2 })} M$` : n >= 10_000 ? `${Math.round(n / 1000)} k$` : argent(n)
const prenom = (n: string) => n.split(' ')[0]
const decaleMois = (m: string, n: number) => { const d = new Date(m + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7) }
const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'

function Barre({ reel, cible, attendu, grande }: { reel: number; cible: number; attendu?: number; grande?: boolean }) {
  const pct = cible ? Math.min(100, (reel / cible) * 100) : 0
  const rep = cible && attendu !== undefined ? Math.min(100, (attendu / cible) * 100) : null
  const ok = cible > 0 && reel >= (attendu ?? cible)
  return (
    <div className={cn('relative w-full rounded-full bg-black/[0.06]', grande ? 'h-3' : 'h-1.5')}>
      <div className={cn('absolute inset-y-0 left-0 rounded-full transition-[width] duration-700', ok ? 'bg-[#34c759]' : 'bg-violet-600')} style={{ width: `${pct}%` }} />
      {rep !== null && rep > 0 && rep < 100 && <div className="absolute -top-1 -bottom-1 w-[2px] rounded bg-gray-900/70" style={{ left: `calc(${rep}% - 1px)` }} title="Où on devrait être aujourd'hui" />}
    </div>
  )
}

function Rythme({ b }: { b: BlocObjectif }) {
  const { cible, reel, fenetre: f } = b
  if (!cible.cash) return <span className="text-[12px] text-gray-400">Pas d&apos;objectif</span>
  if (reel.cash >= cible.cash) return <span className="rounded-full bg-[#34c759]/12 px-2 py-0.5 text-[12px] font-medium text-[#248a3d]">Atteint</span>
  const fini = f.ecoules >= f.jours
  const attendu = cible.cash * (f.ecoules / f.jours)
  const ecart = reel.cash - attendu
  if (fini) return <span className="rounded-full bg-[#ff3b30]/10 px-2 py-0.5 text-[12px] font-medium text-[#c93400]">Manqué de {court(-ecart)}</span>
  return ecart >= 0
    ? <span className="rounded-full bg-[#34c759]/12 px-2 py-0.5 text-[12px] font-medium text-[#248a3d]">+{court(ecart)} d&apos;avance</span>
    : <span className="rounded-full bg-[#ff9500]/12 px-2 py-0.5 text-[12px] font-medium text-[#b25000]">{court(-ecart)} de retard</span>
}

function Tableau({ titre, lignes, courant }: { titre: string; lignes: LigneMembre[]; courant: boolean }) {
  if (!lignes.length) return null
  const role = lignes[0].membre.role
  const tri = [...lignes].sort((a, b) => (b.mois.cible.cash ? b.mois.reel.cash / b.mois.cible.cash : -1) - (a.mois.cible.cash ? a.mois.reel.cash / a.mois.cible.cash : -1))
  return (
    <section className={cn(carte, 'overflow-hidden')}>
      <div className="px-6 pt-6 pb-3 sm:px-8">
        <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">{titre}</h2>
        <p className="text-[13px] text-gray-500">Classées selon le pourcentage de leur objectif de cash du mois.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-[13px]">
          <thead>
            <tr className="border-b border-black/[0.06] text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-gray-400 whitespace-nowrap [&>th]:px-2">
              <th className="py-2.5 !pl-6 sm:!pl-8 w-12">#</th>
              <th className="py-2.5">Membre</th>
              <th className="py-2.5 w-[28%]">Cash du mois</th>
              <th className="py-2.5">Rythme</th>
              <th className="py-2.5 text-right">{role === 'closer' ? 'Ventes' : 'Ventes settées'}</th>
              {role === 'setter' && <th className="py-2.5 text-right">RDV</th>}
              {courant && <th className="py-2.5 text-right">Aujourd&apos;hui</th>}
              <th className="py-2.5 text-right" title="Jours où l'objectif du jour a été atteint ce mois-ci">Jours atteints</th>
              <th className="py-2.5 !pr-6 sm:!pr-8 text-right">{courant ? 'Projection' : 'Final'}</th>
            </tr>
          </thead>
          <tbody>
            {tri.map((l, i) => {
              const b = l.mois
              const attendu = b.cible.cash * (b.fenetre.ecoules / b.fenetre.jours)
              const pct = b.cible.cash ? Math.round((b.reel.cash / b.cible.cash) * 100) : null
              return (
                <tr key={l.membre.id} className="group border-b border-black/[0.04] last:border-0 hover:bg-gray-50/70 whitespace-nowrap [&>td]:px-2">
                  <td className="py-3.5 !pl-6 sm:!pl-8 text-gray-400 tabular-nums">{i + 1}</td>
                  <td className="py-3.5">
                    <Link href={`/objectifs?u=${l.membre.id}`} className="inline-flex items-center gap-1 font-semibold text-gray-900 hover:text-violet-700">
                      {prenom(l.membre.nom)}<ArrowUpRight size={13} className="opacity-0 group-hover:opacity-60" />
                    </Link>
                  </td>
                  <td className="py-3.5 !pr-6">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="tabular-nums"><span className="font-semibold text-gray-900">{argent(b.reel.cash)}</span>{b.cible.cash > 0 && <span className="text-gray-400"> / {court(b.cible.cash)}</span>}</span>
                      {pct !== null && <span className="text-[12px] font-medium tabular-nums text-gray-500">{pct} %</span>}
                    </div>
                    <div className="mt-1.5"><Barre reel={b.reel.cash} cible={b.cible.cash} attendu={courant ? attendu : undefined} /></div>
                  </td>
                  <td className="py-3.5"><Rythme b={b} /></td>
                  <td className="py-3.5 text-right tabular-nums"><span className="font-semibold text-gray-900">{b.reel.ventes}</span>{b.cible.ventes > 0 && <span className="text-gray-400"> / {Math.round(b.cible.ventes)}</span>}</td>
                  {role === 'setter' && <td className="py-3.5 text-right tabular-nums"><span className="font-semibold text-gray-900">{b.reel.rdv}</span>{b.cible.rdv > 0 && <span className="text-gray-400"> / {Math.round(b.cible.rdv)}</span>}</td>}
                  {courant && (
                    <td className="py-3.5 text-right tabular-nums">
                      {l.jour && l.jour.cible > 0
                        ? <span className={cn('font-semibold', l.jour.reel >= l.jour.cible ? 'text-[#248a3d]' : 'text-gray-900')}>{l.jour.reel} / {l.jour.cible} <span className="font-normal text-gray-400">{l.jour.mot}</span></span>
                        : <span className="text-gray-300">—</span>}
                    </td>
                  )}
                  <td className="py-3.5 text-right tabular-nums">
                    {l.kpi.total ? <><span className="font-semibold text-gray-900">{l.kpi.atteints}</span><span className="text-gray-400"> / {l.kpi.total}</span>{l.kpi.serie > 1 && <span className="ml-1">🔥{l.kpi.serie}</span>}</> : <span className="text-gray-300">—</span>}
                  </td>
                  <td className={cn('py-3.5 !pr-6 sm:!pr-8 text-right tabular-nums font-medium', b.cible.cash && l.projection >= b.cible.cash ? 'text-[#248a3d]' : 'text-gray-900')}>{b.cible.cash || !courant ? court(l.projection) : '—'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Semaine({ lignes, semaine }: { lignes: LigneMembre[]; semaine: { debut: string; fin: string } }) {
  const [ouverte, setOuverte] = useState<string | null>(null)
  const fmt = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
  const groupes: { titre: string; role: RoleVente }[] = [{ titre: 'Closers', role: 'closer' }, { titre: 'Setters', role: 'setter' }]
  return (
    <section className={cn(carte, 'overflow-hidden')}>
      <div className="px-6 pt-6 pb-3 sm:px-8">
        <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">Cette semaine</h2>
        <p className="text-[13px] text-gray-500">Du {fmt(semaine.debut)} au {fmt(semaine.fin)} · objectif − déjà encaissé − récurrents à recevoir = ce qu&apos;il reste à aller chercher en nouvelles ventes.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] text-[13px]">
          <thead>
            <tr className="border-b border-black/[0.06] text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-gray-400 whitespace-nowrap [&>th]:px-2">
              <th className="py-2.5 !pl-6 sm:!pl-8">Membre</th>
              <th className="py-2.5 text-right">Objectif</th>
              <th className="py-2.5 text-right">Encaissé</th>
              <th className="py-2.5 text-right">Récurrents à recevoir</th>
              <th className="py-2.5 text-right">À aller chercher</th>
              <th className="py-2.5 !pr-6 sm:!pr-8 text-right">Nouvelles ventes nécessaires</th>
            </tr>
          </thead>
          {groupes.map(g => {
            const ls = lignes.filter(l => l.membre.role === g.role && l.plan)
            if (!ls.length) return null
            return (
              <tbody key={g.role}>
                <tr><td colSpan={6} className="bg-gray-50/80 py-1.5 !pl-6 sm:!pl-8 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-gray-500">{g.titre}</td></tr>
                {ls.map(l => {
                  const p = l.plan!
                  const ouvert = ouverte === l.membre.id
                  return [
                    <tr key={l.membre.id} className="cursor-pointer border-b border-black/[0.04] hover:bg-gray-50/70 whitespace-nowrap [&>td]:px-2" onClick={() => setOuverte(ouvert ? null : l.membre.id)}>
                      <td className="py-3 !pl-6 sm:!pl-8 font-semibold text-gray-900"><ChevronDown size={14} className={cn('mr-1 inline text-gray-400 transition-transform', ouvert && 'rotate-180')} />{prenom(l.membre.nom)}</td>
                      <td className="py-3 text-right tabular-nums">{p.objectif ? argent(p.objectif) : <span className="text-gray-300">—</span>}</td>
                      <td className="py-3 text-right tabular-nums">{argent(p.encaisse)}</td>
                      <td className="py-3 text-right tabular-nums">{p.aRecevoir ? argent(p.aRecevoir) : <span className="text-gray-300">0 $</span>}</td>
                      <td className="py-3 text-right tabular-nums font-medium">{p.objectif ? argent(p.reste) : '—'}</td>
                      <td className="py-3 !pr-6 sm:!pr-8 text-right">
                        {!p.objectif ? <span className="text-gray-300">—</span>
                          : p.reste === 0 ? <span className="rounded-full bg-[#34c759]/12 px-2 py-0.5 text-[12px] font-medium text-[#248a3d]">Couvert ✓</span>
                          : <span className="text-[17px] font-semibold tabular-nums text-gray-900">{p.dealsNecessaires ?? '?'}</span>}
                      </td>
                    </tr>,
                    ouvert && (
                      <tr key={l.membre.id + '-d'} className="border-b border-black/[0.04] bg-gray-50/40">
                        <td colSpan={6} className="px-6 py-4 sm:px-8"><CartePlanSemaine plan={p} /></td>
                      </tr>
                    ),
                  ]
                })}
              </tbody>
            )
          })}
        </table>
      </div>
    </section>
  )
}

const dateLongue = (j: string) => new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(j + 'T00:00:00Z'))

export default function TableauMoisView({ prenom: moi, aujourdhui, journee, mois, moisCourant, fenetreMois, semaine, entreprise, lignes, prevision, aFaire = [] }: {
  prenom: string
  aujourdhui: string
  journee: Aujourdhui | null
  mois: string
  moisCourant: string
  fenetreMois: Fenetre
  semaine: { debut: string; fin: string } | null
  entreprise: { cash: number; ventes: number; objectif: number; objectifVentes: number }
  lignes: LigneMembre[]
  prevision?: Prevision | null
  aFaire?: AFaire[]
}) {
  const router = useRouter()
  const courant = mois === moisCourant
  const TitreMois = courant ? 'h2' : 'h1'
  useEffect(() => {
    if (!courant) return
    const t = setInterval(() => router.refresh(), 60_000)
    return () => clearInterval(t)
  }, [router, courant])

  const f = fenetreMois
  const attendu = entreprise.objectif * (f.ecoules / f.jours)
  const projection = courant && f.ecoules > 0 ? (entreprise.cash / f.ecoules) * f.jours : entreprise.cash
  const joursRestants = Math.max(0, f.jours - f.ecoules)
  const manque = Math.max(0, entreprise.objectif - entreprise.cash)
  const pct = entreprise.objectif ? Math.round((entreprise.cash / entreprise.objectif) * 100) : null
  const titre = `${MOIS[Number(mois.slice(5)) - 1]} ${mois.slice(0, 4)}`

  return (
    <div className={cn('mx-auto max-w-7xl px-5 sm:px-8', courant ? 'py-6 sm:py-8 space-y-5' : 'py-8 sm:py-12 space-y-8')}>
      {courant && (
        <>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[13px] font-medium text-gray-500">Bonjour {moi}</p>
              <h1 className="text-[26px] sm:text-[28px] leading-tight font-semibold tracking-[-0.03em] text-gray-900 first-letter:uppercase">{dateLongue(aujourdhui)}</h1>
            </div>
            <div className="flex items-center gap-2">
              <Link href="/dashboard?vue=reunion" className="inline-flex items-center gap-1.5 rounded-full bg-gray-900 px-4 py-2 text-[13px] font-medium text-white hover:bg-gray-800"><Presentation size={14} /> Réunion du matin</Link>
              <Link href="/dashboard?vue=details" className="rounded-full bg-white px-3.5 py-2 text-[13px] font-medium text-gray-700 ring-1 ring-black/[0.06] hover:bg-gray-100">Vue détaillée</Link>
            </div>
          </div>
          {journee ? <AujourdhuiView a={journee} /> : <p className={cn(carte, 'p-6 text-[14px] text-gray-600')}>Les chiffres de la journée n&apos;ont pas pu être chargés. Recharge la page.</p>}
          <SectionAFaire items={aFaire} />
        </>
      )}

      <div className={cn('flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', courant && 'pt-6')}>
        <div>
          {!courant && <p className="text-[13px] font-medium text-gray-500">Historique</p>}
          <TitreMois className={cn('leading-tight font-semibold tracking-[-0.03em] text-gray-900 first-letter:uppercase', courant ? 'text-[28px] sm:text-[32px]' : 'mt-1 text-[34px] sm:text-[40px]')}>{titre}</TitreMois>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-full bg-white p-1 shadow-[0_1px_2px_rgba(0,0,0,0.05)] ring-1 ring-black/[0.05]">
            <Link href={`/dashboard?m=${decaleMois(mois, -1)}`} aria-label="Mois précédent" className="rounded-full p-1.5 text-gray-500 hover:bg-black/[0.05] hover:text-gray-900"><ChevronLeft size={16} /></Link>
            <Link href="/dashboard" className={cn('rounded-full px-3 py-1 text-[13px] font-medium', courant ? 'text-gray-400' : 'text-gray-900 hover:bg-black/[0.05]')}>Ce mois-ci</Link>
            {courant
              ? <span className="rounded-full p-1.5 text-gray-300"><ChevronRight size={16} /></span>
              : <Link href={`/dashboard?m=${decaleMois(mois, 1)}`} aria-label="Mois suivant" className="rounded-full p-1.5 text-gray-500 hover:bg-black/[0.05] hover:text-gray-900"><ChevronRight size={16} /></Link>}
          </div>
          {!courant && <Link href="/dashboard?vue=details" className="rounded-full bg-white px-3.5 py-2 text-[13px] font-medium text-gray-700 ring-1 ring-black/[0.06] hover:bg-gray-100">Vue détaillée</Link>}
        </div>
      </div>

      {/* L'entreprise ce mois-ci */}
      <section className={cn(carte, 'p-6 sm:p-8')}>
        <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-8">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-gray-500">Cash encaissé ce mois-ci</p>
            <div className="mt-1 flex items-baseline gap-3 flex-wrap">
              <span className="text-[52px] sm:text-[60px] leading-none font-semibold tracking-[-0.035em] tabular-nums text-gray-900">{argent(entreprise.cash)}</span>
              {entreprise.objectif > 0 && <span className="text-[20px] text-gray-400 tabular-nums">/ {argent(entreprise.objectif)}</span>}
            </div>
            {entreprise.objectif > 0 ? (
              <>
                <div className="mt-5"><Barre reel={entreprise.cash} cible={entreprise.objectif} attendu={courant ? attendu : undefined} grande /></div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  <span className="text-gray-500 tabular-nums">{pct} % de l&apos;objectif de l&apos;équipe</span>
                  {courant && (entreprise.cash >= attendu
                    ? <span className="font-medium text-[#248a3d]">En avance de {argent(entreprise.cash - attendu)}</span>
                    : <span className="font-medium text-[#c93400]">En retard de {argent(attendu - entreprise.cash)}</span>)}
                </div>
                <p className="mt-2 text-[11.5px] text-gray-400">Objectif de l&apos;équipe = somme des objectifs de cash des closers.</p>
              </>
            ) : <p className="mt-4 text-[13px] text-gray-400">Aucun objectif de cash fixé pour les closers ce mois-ci (page Objectifs → Modifier).</p>}
          </div>
          <div className="grid grid-cols-2 gap-3 content-start">
            {[
              { l: courant ? 'Projection fin de mois' : 'Total du mois', v: argent(projection), s: entreprise.objectif && courant ? `${Math.round((projection / entreprise.objectif) * 100)} % de l'objectif` : '' , bon: entreprise.objectif > 0 && projection >= entreprise.objectif },
              { l: 'Ventes', v: String(entreprise.ventes), s: entreprise.objectifVentes ? `sur ${Math.round(entreprise.objectifVentes)} visées` : 'nouvelles clientes' },
              ...(courant ? [
                { l: 'Jours restants', v: String(joursRestants), s: `sur ${f.jours}` },
                { l: 'Par jour pour l’atteindre', v: entreprise.objectif && joursRestants ? argent(manque / joursRestants) : '—', s: manque ? `il manque ${argent(manque)}` : 'objectif atteint 🎉' },
              ] : []),
            ].map(x => (
              <div key={x.l} className="rounded-[16px] bg-gray-50 px-4 py-4">
                <p className="text-[12px] text-gray-500">{x.l}</p>
                <p className={cn('mt-1 text-[24px] leading-none font-semibold tracking-tight tabular-nums', 'bon' in x && x.bon ? 'text-[#248a3d]' : 'text-gray-900')}>{x.v}</p>
                {x.s && <p className="mt-1.5 text-[12px] text-gray-500">{x.s}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>

      {prevision && <SectionPrevision p={prevision} />}

      <Tableau titre="Closers" lignes={lignes.filter(l => l.membre.role === 'closer')} courant={courant} />
      <Tableau titre="Setters" lignes={lignes.filter(l => l.membre.role === 'setter')} courant={courant} />
      {semaine && <Semaine lignes={lignes} semaine={semaine} />}
    </div>
  )
}
