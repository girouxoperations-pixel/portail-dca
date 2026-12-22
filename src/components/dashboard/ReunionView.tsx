'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { BlocObjectif, Fenetre, RoleVente } from '@/lib/objectifs'
import type { PlanSemaine } from '@/lib/planSemaine'

export interface Taux { appels: number; contacts: number; rdv: number; shows: number; ventes: number }
export interface DiapoMembre {
  membre: { id: string; nom: string; role: RoleVente }
  semaine: BlocObjectif
  mois: BlocObjectif
  plan: PlanSemaine
  mois_aRecevoir: number
  mois_reste: number
  mois_deals: number | null
  jour: { reel: number; cible: number; mot: string }
  kpi: { atteints: number; total: number; serie: number }
  taux: Taux
}

const argent = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(Math.round(n))
const prenom = (n: string) => n.split(' ')[0]
const ROSE = '#FF2D55', VERT_ANNEAU = '#A2E000', TURQUOISE = '#00C7BE'

/** Activité à faire par jour pour fermer `ventes` ventes en `jours` jours, selon les taux de la fille. */
function activiteParJour(role: RoleVente, t: Taux, ventes: number, jours: number) {
  if (!ventes || !jours || !t.ventes) return null
  const v = ventes / jours
  const r = (a: number, b: number) => (b > 0 ? a / b : 0)
  const lignes: { label: string; n: number }[] = [{ label: role === 'closer' ? 'ventes à fermer' : 'ventes settées', n: v }]
  let rdv: number
  if (t.shows > 0 && t.rdv > 0) {
    const shows = v / r(t.ventes, t.shows)
    lignes.unshift({ label: 'shows', n: shows })
    rdv = shows / r(t.shows, t.rdv)
  } else if (t.rdv > 0) rdv = v / r(t.ventes, t.rdv)
  else return lignes
  lignes.unshift({ label: role === 'closer' ? 'RDV à l’agenda' : 'RDV à booker', n: rdv })
  if (role === 'setter' && t.contacts > 0 && t.appels > 0) {
    const contacts = rdv / r(t.rdv, t.contacts)
    lignes.unshift({ label: 'contacts', n: contacts }, )
    lignes.unshift({ label: 'appels', n: contacts / r(t.contacts, t.appels) })
  }
  return lignes.filter(l => Number.isFinite(l.n))
}

function Anneau({ pct, couleur, taille = 220, epais = 22, children }: { pct: number; couleur: string; taille?: number; epais?: number; children?: React.ReactNode }) {
  const r = (taille - epais) / 2, c = 2 * Math.PI * r
  return (
    <div className="relative" style={{ width: taille, height: taille }}>
      <svg width={taille} height={taille} className="-rotate-90">
        <circle cx={taille / 2} cy={taille / 2} r={r} fill="none" stroke={couleur} strokeOpacity={0.16} strokeWidth={epais} />
        {pct > 0 && <circle cx={taille / 2} cy={taille / 2} r={r} fill="none" stroke={couleur} strokeWidth={epais} strokeLinecap="round"
          strokeDasharray={`${c * Math.min(1, pct)} ${c}`} style={{ transition: 'stroke-dasharray 1s cubic-bezier(.22,1,.36,1)' }} />}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  )
}

function rythme(b: BlocObjectif) {
  if (!b.cible.cash) return null
  if (b.reel.cash >= b.cible.cash) return { ok: true, texte: 'Objectif atteint 🎉' }
  const attendu = b.cible.cash * (b.fenetre.ecoules / b.fenetre.jours)
  const e = b.reel.cash - attendu
  return e >= 0 ? { ok: true, texte: `${argent(e)} d'avance` } : { ok: false, texte: `${argent(-e)} de retard` }
}

function DiapoEquipe({ equipe, diapos, joursSemaine, joursMois }: {
  equipe: { cashMois: number; objectifMois: number; cashSemaine: number; objectifSemaine: number }
  diapos: DiapoMembre[]; joursSemaine: number; joursMois: number
}) {
  const ligne = (d: DiapoMembre) => {
    const p = d.semaine.cible.cash ? d.semaine.reel.cash / d.semaine.cible.cash : 0
    return (
      <div key={d.membre.id} className="flex items-center gap-3">
        <span className="w-24 shrink-0 text-[17px] font-medium text-gray-900">{prenom(d.membre.nom)}</span>
        <div className="relative h-3 flex-1 rounded-full bg-black/[0.06]"><div className={cn('absolute inset-y-0 left-0 rounded-full', p >= 1 ? 'bg-[#34c759]' : 'bg-violet-600')} style={{ width: `${Math.min(100, p * 100)}%` }} /></div>
        <span className="w-14 shrink-0 text-right text-[15px] font-semibold tabular-nums text-gray-900">{d.semaine.cible.cash ? `${Math.round(p * 100)} %` : '—'}</span>
      </div>
    )
  }
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[auto_1fr] items-center gap-12 pt-6">
      <div className="flex flex-col sm:flex-row items-center gap-10">
        {[
          { t: 'Semaine', c: equipe.cashSemaine, o: equipe.objectifSemaine, col: VERT_ANNEAU, j: joursSemaine },
          { t: 'Mois', c: equipe.cashMois, o: equipe.objectifMois, col: TURQUOISE, j: joursMois },
        ].map(x => (
          <div key={x.t} className="flex flex-col items-center">
            <Anneau pct={x.o ? x.c / x.o : 0} couleur={x.col} taille={250} epais={26}>
              <p className="text-[15px] font-medium text-gray-500">{x.t}</p>
              <p className="text-[44px] font-semibold leading-none tracking-tight tabular-nums text-gray-900">{x.o ? `${Math.round((x.c / x.o) * 100)} %` : '—'}</p>
            </Anneau>
            <p className="mt-4 text-[22px] font-semibold tabular-nums text-gray-900">{argent(x.c)}</p>
            <p className="text-[15px] text-gray-500 tabular-nums">sur {argent(x.o)} · {x.j} jour{x.j > 1 ? 's' : ''} restant{x.j > 1 ? 's' : ''}</p>
          </div>
        ))}
      </div>
      <div className="space-y-6">
        {(['closer', 'setter'] as const).map(role => {
          const ds = diapos.filter(d => d.membre.role === role).sort((a, b) => (b.semaine.cible.cash ? b.semaine.reel.cash / b.semaine.cible.cash : 0) - (a.semaine.cible.cash ? a.semaine.reel.cash / a.semaine.cible.cash : 0))
          if (!ds.length) return null
          return (
            <div key={role}>
              <p className="mb-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-gray-400">{role === 'closer' ? 'Closers' : 'Setters'} · objectif de la semaine</p>
              <div className="space-y-3">{ds.map(ligne)}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function DiapoFille({ d, joursSemaine, joursMois }: { d: DiapoMembre; joursSemaine: number; joursMois: number }) {
  const { plan } = d
  const rS = rythme(d.semaine), rM = rythme(d.mois)
  const act = plan.dealsNecessaires ? activiteParJour(d.membre.role, d.taux, plan.dealsNecessaires, joursSemaine) : null
  const fmtN = (n: number) => (n < 10 ? n.toLocaleString('fr-CA', { maximumFractionDigits: 1 }) : String(Math.ceil(n)))
  return (
    <div className="grid h-full grid-cols-1 xl:grid-cols-[auto_1fr] items-center gap-12">
      <div className="flex flex-col items-center gap-6">
        <div>
          <p className="text-center text-[15px] font-medium uppercase tracking-[0.1em] text-gray-400">{d.membre.role === 'closer' ? 'Closer' : 'Setter'}</p>
          <h2 className="text-center text-[56px] font-semibold leading-none tracking-[-0.03em] text-gray-900">{prenom(d.membre.nom)}</h2>
        </div>
        <div className="relative">
          <Anneau pct={d.semaine.cible.cash ? d.semaine.reel.cash / d.semaine.cible.cash : 0} couleur={VERT_ANNEAU} taille={280} epais={26} />
          <div className="absolute inset-[34px]">
            <Anneau pct={d.mois.cible.cash ? d.mois.reel.cash / d.mois.cible.cash : 0} couleur={TURQUOISE} taille={212} epais={26}>
              <p className="text-[13px] font-medium text-gray-500">Aujourd&apos;hui</p>
              <p className={cn('text-[38px] font-semibold leading-none tabular-nums', d.jour.cible && d.jour.reel >= d.jour.cible ? 'text-[#248a3d]' : 'text-gray-900')}>{d.jour.reel}{d.jour.cible ? <span className="text-gray-400">/{d.jour.cible}</span> : null}</p>
              <p className="text-[12px] text-gray-500">{d.jour.mot}</p>
            </Anneau>
          </div>
        </div>
        <div className="flex gap-6 text-[14px]">
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full" style={{ background: VERT_ANNEAU }} />Semaine</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full" style={{ background: TURQUOISE }} />Mois</span>
          {d.kpi.total > 0 && <span className="text-gray-500">Objectif du jour : {d.kpi.atteints}/{d.kpi.total} jours{d.kpi.serie > 1 ? ` · 🔥 ${d.kpi.serie}` : ''}</span>}
        </div>
      </div>

      <div className="space-y-5">
        {/* Semaine */}
        <div className="rounded-[24px] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_30px_rgba(0,0,0,0.05)]">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[15px] font-semibold uppercase tracking-[0.08em] text-gray-400">Cette semaine</p>
            {rS && <span className={cn('rounded-full px-3 py-1 text-[15px] font-semibold', rS.ok ? 'bg-[#34c759]/12 text-[#248a3d]' : 'bg-[#ff9500]/12 text-[#b25000]')}>{rS.texte}</span>}
          </div>
          <p className="mt-1 text-[40px] font-semibold leading-tight tracking-tight tabular-nums text-gray-900">{argent(d.semaine.reel.cash)} <span className="text-[24px] text-gray-400">/ {d.semaine.cible.cash ? argent(d.semaine.cible.cash) : '—'}</span></p>
          {plan.objectif > 0 && (
            <p className="mt-2 text-[17px] text-gray-600">
              {plan.aRecevoir > 0 && <>+ {argent(plan.aRecevoir)} de récurrents à recevoir · </>}
              {plan.reste === 0 ? <span className="font-semibold text-[#248a3d]">semaine couverte 🎉</span>
                : <>il reste <span className="font-semibold text-gray-900">{argent(plan.reste)}</span> → <span className="font-semibold text-gray-900">{plan.dealsNecessaires ?? '?'} nouvelle{(plan.dealsNecessaires ?? 0) > 1 ? 's' : ''} vente{(plan.dealsNecessaires ?? 0) > 1 ? 's' : ''}</span></>}
            </p>
          )}
        </div>

        {/* Pour y arriver */}
        {plan.reste > 0 && (
          <div className="rounded-[24px] bg-gray-900 p-6 text-white">
            <p className="text-[15px] font-semibold uppercase tracking-[0.08em] text-white/50">Pour y arriver · par jour, {joursSemaine} jour{joursSemaine > 1 ? 's' : ''} restant{joursSemaine > 1 ? 's' : ''}</p>
            {act ? (
              <div className="mt-4 flex flex-wrap gap-x-10 gap-y-4">
                {act.map(l => (
                  <div key={l.label}>
                    <p className="text-[48px] font-semibold leading-none tabular-nums">{fmtN(l.n)}</p>
                    <p className="mt-1 text-[15px] text-white/60">{l.label}</p>
                  </div>
                ))}
              </div>
            ) : <p className="mt-3 text-[17px] text-white/70">Pas assez de données des 90 derniers jours pour calculer ses taux.</p>}
            {act && <p className="mt-4 text-[13px] text-white/40">Selon ses propres taux des 90 derniers jours.</p>}
          </div>
        )}

        {/* Mois */}
        <div className="rounded-[24px] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_30px_rgba(0,0,0,0.05)]">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[15px] font-semibold uppercase tracking-[0.08em] text-gray-400">Ce mois-ci · {joursMois} jour{joursMois > 1 ? 's' : ''} restant{joursMois > 1 ? 's' : ''}</p>
            {rM && <span className={cn('rounded-full px-3 py-1 text-[15px] font-semibold', rM.ok ? 'bg-[#34c759]/12 text-[#248a3d]' : 'bg-[#ff9500]/12 text-[#b25000]')}>{rM.texte}</span>}
          </div>
          <p className="mt-1 text-[32px] font-semibold leading-tight tracking-tight tabular-nums text-gray-900">{argent(d.mois.reel.cash)} <span className="text-[20px] text-gray-400">/ {d.mois.cible.cash ? argent(d.mois.cible.cash) : '—'}</span></p>
          {d.mois.cible.cash > 0 && (
            <p className="mt-2 text-[17px] text-gray-600">
              {d.mois_aRecevoir > 0 && <>+ {argent(d.mois_aRecevoir)} de récurrents à recevoir · </>}
              {d.mois_reste === 0 ? <span className="font-semibold text-[#248a3d]">mois couvert 🎉</span>
                : <>il reste <span className="font-semibold text-gray-900">{argent(d.mois_reste)}</span> → <span className="font-semibold text-gray-900">{d.mois_deals ?? '?'} nouvelle{(d.mois_deals ?? 0) > 1 ? 's' : ''} vente{(d.mois_deals ?? 0) > 1 ? 's' : ''}</span></>}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

export default function ReunionView({ aujourdhui, joursSemaine, joursMois, equipe, diapos }: {
  aujourdhui: string; joursSemaine: number; joursMois: number
  fenetreMois: Fenetre; fenetreSemaine: Fenetre
  equipe: { cashMois: number; objectifMois: number; cashSemaine: number; objectifSemaine: number }
  diapos: DiapoMembre[]
}) {
  const total = diapos.length + 1
  const [i, setI] = useState(0)
  const aller = useCallback((n: number) => setI(x => Math.max(0, Math.min(total - 1, x + n))), [total])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); aller(1) }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); aller(-1) }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [aller])
  const titre = new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(aujourdhui + 'T00:00:00Z'))
  const pleinEcran = () => { try { document.documentElement.requestFullscreen?.() } catch { /* navigateur sans plein écran */ } }

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-[#f5f5f7]">
      <div className="flex items-center justify-between gap-4 px-8 pt-6">
        <p className="text-[15px] font-medium text-gray-500 first-letter:uppercase">{titre} · Réunion du matin</p>
        <div className="flex items-center gap-1.5">
          {Array.from({ length: total }, (_, k) => (
            <button key={k} onClick={() => setI(k)} aria-label={`Diapositive ${k + 1}`} className={cn('h-2 rounded-full transition-all', k === i ? 'w-6 bg-gray-900' : 'w-2 bg-gray-300 hover:bg-gray-400')} />
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={pleinEcran} className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-[13px] font-medium text-gray-700 ring-1 ring-black/[0.06] hover:bg-gray-100"><Maximize2 size={14} /> Plein écran</button>
          <Link href="/dashboard" aria-label="Quitter" className="rounded-full bg-white p-2 text-gray-500 ring-1 ring-black/[0.06] hover:bg-gray-100"><X size={16} /></Link>
        </div>
      </div>

      <div className="relative flex-1 overflow-y-auto px-8 py-8 lg:px-16">
        {i === 0
          ? <><h1 className="mb-10 text-[48px] font-semibold tracking-[-0.03em] text-gray-900">L&apos;équipe</h1><DiapoEquipe equipe={equipe} diapos={diapos} joursSemaine={joursSemaine} joursMois={joursMois} /></>
          : <DiapoFille key={diapos[i - 1].membre.id} d={diapos[i - 1]} joursSemaine={joursSemaine} joursMois={joursMois} />}
      </div>

      <div className="flex items-center justify-between px-8 pb-6">
        <button onClick={() => aller(-1)} disabled={i === 0} className="inline-flex items-center gap-1 rounded-full bg-white px-4 py-2.5 text-[15px] font-medium text-gray-700 ring-1 ring-black/[0.06] hover:bg-gray-100 disabled:opacity-30"><ChevronLeft size={18} /> {i > 1 ? prenom(diapos[i - 2].membre.nom) : i === 1 ? "L'équipe" : ''}</button>
        <p className="text-[13px] text-gray-400">← → pour avancer</p>
        <button onClick={() => aller(1)} disabled={i === total - 1} className="inline-flex items-center gap-1 rounded-full bg-gray-900 px-4 py-2.5 text-[15px] font-medium text-white hover:bg-gray-800 disabled:opacity-30">{i < total - 1 ? prenom(diapos[i].membre.nom) : 'Fin'} <ChevronRight size={18} /></button>
      </div>
    </div>
  )
}
