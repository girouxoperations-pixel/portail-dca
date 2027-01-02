'use client'

import { Mail, Phone, CalendarDays, AlertTriangle, CheckCircle2, Circle, Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ouvrirRecherche } from '@/components/portal/Recherche'
import CarteRemboursement from '@/components/ui/CarteRemboursement'
import CarteRisque from '@/components/ui/CarteRisque'
import type { RisqueCliente } from '@/lib/risque'
import type { RembProfil } from '@/lib/remboursementsProfil'

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Fiche {
  courriels: string[]
  ventes: any[]; recurrents: any[]; alveo: any[]; paiements: any[]
  csm: any[]; rdv: any[]; examens: any[]; suivis: any[]
}

const argent = (n: number | null | undefined) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 2 }).format(Number(n ?? 0))
const date = (s: string | null | undefined) => (s ? new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(s.slice(0, 10) + 'T00:00:00Z')) : '—')
const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const paye = (v: any) => Number(v.rembourse || v.type === 'refund' ? (v.encaisse_origine ?? v.encaisse) : v.encaisse) || 0
const recurrent = (v: any) => v.type === 'recurring' || String(v.notes ?? '').startsWith('Récurrent') || String(v.notes ?? '').startsWith('Versement récurrent')

function Pastille({ ton, children }: { ton: 'vert' | 'rouge' | 'orange' | 'gris'; children: React.ReactNode }) {
  const c = { vert: 'bg-[#34c759]/12 text-[#248a3d]', rouge: 'bg-[#ff3b30]/10 text-[#c93400]', orange: 'bg-[#ff9500]/12 text-[#b25000]', gris: 'bg-gray-100 text-gray-600' }[ton]
  return <span className={cn('rounded-full px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap', c)}>{children}</span>
}

function Section({ titre, sous, children, vide }: { titre: string; sous?: string; children: React.ReactNode; vide?: boolean }) {
  if (vide) return null
  return (
    <section className={cn(carte, 'p-6')}>
      <h2 className="text-[17px] font-semibold text-gray-900">{titre}</h2>
      {sous && <p className="text-[12.5px] text-gray-500">{sous}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

export default function FicheCliente({ nom, fiche, aujourdhui, remboursements = [], risque = null }: { nom: string; fiche: Fiche; aujourdhui: string; remboursements?: RembProfil[]; risque?: RisqueCliente | null }) {
  const f = fiche
  const ventes = f.ventes.filter(v => !recurrent(v))
  const contrat = ventes.reduce((t, v) => t + Number(v.contrat ?? 0), 0)
  const encaisse = remboursements.length
    ? Math.max(0, f.ventes.reduce((t, v) => t + paye(v), 0) - remboursements.reduce((t, r) => t + r.montant, 0))
    : f.ventes.reduce((t, v) => t + (v.rembourse ? 0 : Number(v.encaisse ?? 0)), 0)
  const rembourse = remboursements.length > 0 || f.ventes.some(v => v.rembourse) || f.csm.some(c => c.refund_done)
  const totalRemb = remboursements.reduce((t, r) => t + r.montant, 0)
  const occ = f.recurrents.flatMap(r => (r.annule_le || r.rembourse_le ? [] : r.occurrences.map((o: any) => ({ ...o, mensuel: r.mensuel }))))
  const enRetard = occ.filter(o => !o.recu && o.date < aujourdhui)
  const aVenir = occ.filter(o => !o.recu && o.date >= aujourdhui)
  const csm = f.csm[0]
  const telephone = csm?.phone || ventes.find(v => v.telephone)?.telephone
  const premiere = ventes[ventes.length - 1]
  const derniereVente = ventes[0]
  const nomAffiche = derniereVente?.nom ?? csm?.name ?? nom
  const rien = !remboursements.length && !f.ventes.length && !f.csm.length && !f.recurrents.length && !f.paiements.length && !f.alveo.length

  // Parcours de l'élève (CSM)
  const etapes = csm ? [
    { l: 'Onboarding (M1)', fait: !!csm.onboarding_date, d: csm.onboarding_date },
    { l: 'M2', fait: !!csm.m2_date && csm.m2_date <= aujourdhui && !csm.m2_missed, rate: csm.m2_missed, d: csm.m2_date },
    { l: 'M3', fait: !!csm.m3_date && csm.m3_date <= aujourdhui && !csm.m3_missed, rate: csm.m3_missed, d: csm.m3_date },
    { l: 'M4', fait: !!csm.m4_date && csm.m4_date <= aujourdhui && !csm.m4_missed, rate: csm.m4_missed, d: csm.m4_date },
    { l: `Formation ${csm.theory_pct ?? 0} %`, fait: (csm.theory_pct ?? 0) >= 100 },
    { l: 'Certification setter', fait: !!csm.cert_setter_done },
    { l: 'Certification closer', fait: !!csm.cert_closer_done },
    { l: 'Opportunités', fait: !!(csm.opportunity_setter || csm.opportunity_closer) },
  ] : []

  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8 py-8 sm:py-10 space-y-6">
      {/* En-tête */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-gray-500">Fiche cliente</p>
          <h1 className="text-[34px] font-semibold leading-tight tracking-[-0.02em] text-gray-900">{nomAffiche}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-gray-600">
            {f.courriels.map(c => <a key={c} href={`mailto:${c}`} className="inline-flex items-center gap-1.5 hover:text-violet-700"><Mail size={14} />{c}</a>)}
            {telephone && <a href={`tel:${telephone}`} className="inline-flex items-center gap-1.5 hover:text-violet-700"><Phone size={14} />{telephone}</a>}
            {premiere && <span className="inline-flex items-center gap-1.5"><CalendarDays size={14} />cliente depuis le {date(premiere.date)}</span>}
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {rembourse && <Pastille ton="rouge">{remboursements.length ? `Remboursée · ${argent(totalRemb)} avant taxes` : 'Remboursée'}</Pastille>}
            {enRetard.length > 0 && <Pastille ton="orange">{enRetard.length} versement{enRetard.length > 1 ? 's' : ''} en retard</Pastille>}
            {csm?.status && <Pastille ton="gris">Suivi : {csm.status}</Pastille>}
            {f.alveo.some(a => a.en_collection) && <Pastille ton="rouge">Alveo en collection</Pastille>}
            {derniereVente?.source && <Pastille ton="gris">Source : {derniereVente.source === 'vsl' ? 'VSL' : 'Webinaire'}</Pastille>}
          </div>
        </div>
        <button onClick={ouvrirRecherche} className="inline-flex items-center gap-1.5 self-start rounded-full bg-white px-4 py-2 text-[13px] font-medium text-gray-700 ring-1 ring-black/[0.06] hover:bg-gray-100"><Search size={14} /> Autre cliente</button>
      </div>

      {rien ? (
        <div className={cn(carte, 'p-10 text-center text-[14px] text-gray-500')}>Aucune donnée trouvée pour « {nom} ».</div>
      ) : (<>
        <CarteRisque risque={risque} />

        <CarteRemboursement remboursements={remboursements} />

        {/* Résumé */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { l: 'Contrats signés', v: argent(contrat), s: `${ventes.length} vente${ventes.length > 1 ? 's' : ''}` },
            { l: 'Encaissé', v: argent(encaisse), s: contrat ? `${Math.round((encaisse / contrat) * 100)} % du contrat` : '' },
            { l: 'Versements à venir', v: argent(aVenir.reduce((t, o) => t + Number(o.attendu), 0)), s: `${aVenir.length} versement${aVenir.length > 1 ? 's' : ''}` },
            { l: 'En retard', v: argent(enRetard.reduce((t, o) => t + Number(o.attendu), 0)), s: enRetard.length ? `depuis le ${date(enRetard[0].date)}` : 'rien en retard', rouge: enRetard.length > 0 },
          ].map(x => (
            <div key={x.l} className={cn(carte, 'p-5')}>
              <p className="text-[12.5px] text-gray-500">{x.l}</p>
              <p className={cn('mt-1 text-[24px] font-semibold tabular-nums tracking-tight', 'rouge' in x && x.rouge ? 'text-[#c93400]' : 'text-gray-900')}>{x.v}</p>
              {x.s && <p className="mt-0.5 text-[12px] text-gray-500">{x.s}</p>}
            </div>
          ))}
        </div>

        {/* Historique : tout ce qu'elle a payé et ce qu'on lui a remboursé, par date */}
        {(() => {
          const lignes = [
            ...f.ventes.filter(v => paye(v) > 0).map(v => ({ cle: 'v' + v.id, date: String(v.date ?? ''), montant: paye(v), rembourse: false,
              titre: recurrent(v) ? 'Versement reçu' : 'Paiement à la vente', detail: [v.methode, !recurrent(v) && Number(v.contrat) > 0 ? `contrat de ${argent(v.contrat)}` : null].filter(Boolean).join(' · ') })),
            ...remboursements.map(r => ({ cle: 'r' + r.id, date: String(r.date ?? ''), montant: r.montant, rembourse: true,
              titre: 'Remboursement', detail: [r.categorie, r.raison].filter(Boolean).join(' · ') })),
          ].sort((a, b) => b.date.localeCompare(a.date))
          if (!lignes.length) return null
          const totalPaye = lignes.filter(l => !l.rembourse).reduce((t, l) => t + l.montant, 0)
          return (
            <section className={cn(carte, 'p-6')}>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-[17px] font-semibold text-gray-900">Historique</h2>
                  <p className="text-[12.5px] text-gray-500">Ses paiements et nos remboursements, du plus récent au plus ancien (montants avant taxes)</p>
                </div>
                <div className="flex gap-5 text-right text-[12.5px] text-gray-500">
                  <div>Payé<p className="text-[17px] font-semibold tabular-nums text-gray-900">{argent(totalPaye)}</p></div>
                  {totalRemb > 0 && <div>Remboursé<p className="text-[17px] font-semibold tabular-nums text-[#c93400]">−{argent(totalRemb)}</p></div>}
                  {totalRemb > 0 && <div>Gardé<p className="text-[17px] font-semibold tabular-nums text-gray-900">{argent(Math.max(0, totalPaye - totalRemb))}</p></div>}
                </div>
              </div>
              <ol className="mt-4 divide-y divide-black/[0.05]">
                {lignes.map(l => (
                  <li key={l.cle} className="flex items-start justify-between gap-3 py-2.5 text-[13px]">
                    <div className="flex items-start gap-3">
                      <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', l.rembourse ? 'bg-[#ff3b30]' : 'bg-[#34c759]')} />
                      <div>
                        <p className="font-medium text-gray-900">{date(l.date)} · {l.titre}</p>
                        {l.detail && <p className="text-[12px] text-gray-500">{l.detail}</p>}
                      </div>
                    </div>
                    <p className={cn('font-semibold tabular-nums', l.rembourse ? 'text-[#c93400]' : 'text-gray-900')}>{l.rembourse ? '−' : ''}{argent(l.montant)}</p>
                  </li>
                ))}
              </ol>
            </section>
          )
        })()}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Section titre="Ventes" sous="Contrats et paiements enregistrés dans le portail (montants hors taxes)" vide={!f.ventes.length}>
            <ul className="divide-y divide-black/[0.05]">
              {f.ventes.map(v => (
                <li key={v.id} className="flex items-start justify-between gap-3 py-2.5 text-[13px]">
                  <div>
                    <p className="font-medium text-gray-900">{date(v.date)} · {recurrent(v) ? 'Versement' : 'Vente'}{v.methode ? ` · ${v.methode}` : ''}</p>
                    <p className="text-[12px] text-gray-500">{[v.closer && `closer ${v.closer.split(' ')[0]}`, v.setter && `setter ${v.setter.split(' ')[0]}`].filter(Boolean).join(' · ')}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold tabular-nums text-gray-900">{argent(paye(v))}</p>
                    {!recurrent(v) && Number(v.contrat) > 0 && <p className="text-[12px] text-gray-500 tabular-nums">sur {argent(v.contrat)}</p>}
                    {v.rembourse && <Pastille ton="rouge">Remboursée{v.rembourse_le ? ` le ${date(v.rembourse_le)}` : ''}</Pastille>}
                  </div>
                </li>
              ))}
            </ul>
          </Section>

          <Section titre="Versements récurrents" vide={!f.recurrents.length}>
            {f.recurrents.map(r => (
              <div key={r.id} className="mb-4 last:mb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[13px] font-medium text-gray-900">{argent(r.mensuel)} par versement · {r.methode ?? '—'}{r.backend ? ' · Back end' : ''}</p>
                  {r.annule_le ? <Pastille ton="rouge">Annulé le {date(r.annule_le)}</Pastille> : r.rembourse_le ? <Pastille ton="rouge">Remboursé</Pastille> : <Pastille ton="vert">Actif</Pastille>}
                </div>
                {r.raison_annulation && <p className="text-[12px] text-gray-500">Raison : {r.raison_annulation}</p>}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {r.occurrences.map((o: any, i: number) => {
                    const ton = o.recu ? 'vert' : o.date < aujourdhui ? 'rouge' : 'gris'
                    return <Pastille key={i} ton={ton}>{date(o.date)} · {argent(o.recu ? o.montant_recu ?? o.attendu : o.attendu)}{o.recu ? ' ✓' : ''}</Pastille>
                  })}
                </div>
              </div>
            ))}
          </Section>

          <Section titre="Paiements reçus" sous="Virements Interac et paiements captés automatiquement (taxes incluses)" vide={!f.paiements.length}>
            <ul className="divide-y divide-black/[0.05]">
              {f.paiements.map((p, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                  <span className="text-gray-700">{date(p.date)} · {p.source ?? ''}{p.compte ? ` · ${p.compte}` : ''}</span>
                  <span className="flex items-center gap-2">
                    {p.statut === 'a_associer' && <Pastille ton="orange">À associer</Pastille>}
                    <span className="font-semibold tabular-nums text-gray-900">{argent(p.montant)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Section>

          <Section titre="Alveo" vide={!f.alveo.length}>
            {f.alveo.map((a, i) => (
              <div key={i} className="flex items-center justify-between gap-3 py-1 text-[13px]">
                <span className="text-gray-700">{date(a.date)} · financement de {argent(a.montant)}</span>
                <span className="flex gap-1.5">
                  {a.statut && <Pastille ton="gris">{a.statut}</Pastille>}
                  {a.en_collection && <Pastille ton="rouge">En collection</Pastille>}
                  {a.fonds_collectes && <Pastille ton="vert">Fonds reçus</Pastille>}
                </span>
              </div>
            ))}
          </Section>

          <Section titre="Parcours de l'élève" sous={csm ? `CSM : ${csm.csm_nom ?? '—'} · inscrite le ${date(csm.enrollment_date)}${csm.circle_last_login ? ` · dernière connexion Circle le ${date(csm.circle_last_login)}` : ''}` : undefined} vide={!csm}>
            <ul className="grid grid-cols-2 gap-2">
              {etapes.map(e => (
                <li key={e.l} className="flex items-center gap-2 text-[13px]">
                  {e.fait ? <CheckCircle2 size={16} className="text-[#34c759]" /> : e.rate ? <AlertTriangle size={16} className="text-[#ff9500]" /> : <Circle size={16} className="text-gray-300" />}
                  <span className={e.fait ? 'text-gray-900' : 'text-gray-500'}>{e.l}{e.d && !e.fait ? ` · ${date(e.d)}` : ''}{e.rate ? ' (manquée)' : ''}</span>
                </li>
              ))}
            </ul>
            {csm?.notes_onboarding && <p className="mt-3 rounded-[12px] bg-gray-50 px-3 py-2 text-[13px] text-gray-700">{csm.notes_onboarding}</p>}
            {csm?.notes && <p className="mt-2 rounded-[12px] bg-gray-50 px-3 py-2 text-[13px] text-gray-700">{csm.notes}</p>}
          </Section>

          <Section titre="Rendez-vous et suivis de vente" vide={!f.rdv.length && !f.suivis.length}>
            <ul className="divide-y divide-black/[0.05]">
              {f.rdv.map((r, i) => (
                <li key={'r' + i} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                  <span className="text-gray-700">{date(r.debut)} · RDV avec {r.closer?.split(' ')[0] ?? '—'}{r.setter ? ` (set par ${r.setter.split(' ')[0]})` : ''}</span>
                  <Pastille ton={r.statut === 'noshow' ? 'rouge' : r.statut === 'cancelled' ? 'gris' : 'vert'}>{r.statut === 'noshow' ? 'No-show' : r.statut === 'cancelled' ? 'Annulé' : r.statut === 'showed' ? 'Présente' : 'Prévu'}</Pastille>
                </li>
              ))}
              {f.suivis.map((s, i) => (
                <li key={'s' + i} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                  <span className="text-gray-700">{date(s.date)} · follow-up {s.closer ? `de ${s.closer.split(' ')[0]}` : ''}{s.notes ? ` — ${s.notes}` : ''}</span>
                  <Pastille ton={s.fait ? 'vert' : 'orange'}>{s.fait ? 'Fait' : 'À faire'}</Pastille>
                </li>
              ))}
            </ul>
          </Section>

          <Section titre="Examens" vide={!f.examens.length}>
            <ul className="divide-y divide-black/[0.05]">
              {f.examens.map((x, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                  <span className="text-gray-700">{date(x.date)} · examen {x.type ?? ''}</span>
                  <span className="flex items-center gap-2">
                    {x.decision && <Pastille ton={/reuss|pass|ok/i.test(x.decision) ? 'vert' : 'orange'}>{x.decision}</Pastille>}
                    {x.pdf && <a href={x.pdf} target="_blank" rel="noreferrer" className="text-[12px] font-medium text-violet-700 hover:underline">PDF</a>}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </>)}
    </div>
  )
}
