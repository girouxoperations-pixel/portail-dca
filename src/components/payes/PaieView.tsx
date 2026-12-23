'use client'

import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight, Check, Download, Trash2, Lock, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Paie, PersonnePaie } from '@/lib/paie'
import RelevePaie from './RelevePaie'
import { planEnVigueur, type PlanRem } from '@/lib/remuneration'
import { confirmerPaie, enregistrerPlan, supprimerPlan, verifierReleve, approuverReleve } from '@/app/(portal)/payes/actions'

type Periode = { label: string; start: string; end: string; payee: boolean }

const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const argent = (n: number, dec = false) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: dec ? 2 : 0, maximumFractionDigits: dec ? 2 : 0 }).format(n)
const dateC = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
const dateL = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
const ROLE: Record<string, string> = { closer: 'Closer', setter: 'Setter', csm: 'CSM', head_csm: 'Gestionnaire CSM', admin: 'Admin' }
const titrePeriode = (a: string, b: string) => {
  const f = (s: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-CA', { ...o, timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
  if (a.slice(0, 7) === b.slice(0, 7)) return `${f(a, { day: 'numeric' })} – ${f(b, { day: 'numeric', month: 'long', year: 'numeric' })}`
  if (a.slice(0, 4) === b.slice(0, 4)) return `${f(a, { day: 'numeric', month: 'long' })} – ${f(b, { day: 'numeric', month: 'long', year: 'numeric' })}`
  return `${f(a, { day: 'numeric', month: 'long', year: 'numeric' })} – ${f(b, { day: 'numeric', month: 'long', year: 'numeric' })}`
}
const pct = (x: number) => `${Math.round(x * 1000) / 10} %`

function Montant({ v, fort, gris }: { v: number; fort?: boolean; gris?: boolean }) {
  return <span className={cn('tabular-nums', fort ? 'font-semibold text-gray-900' : v === 0 || gris ? 'text-gray-300' : v < 0 ? 'text-rose-600' : 'text-gray-700')}>{v === 0 && !fort ? '—' : argent(v)}</span>
}

function Statut({ p, payee }: { p: PersonnePaie; payee: boolean }) {
  const v = p.validation
  if (payee) return <span className="inline-flex items-center gap-1 text-[12px] font-medium text-emerald-700"><Check className="h-3.5 w-3.5" /> Payée</span>
  if (v.statut === 'approuvee') return <span className="inline-flex items-center gap-1 text-[12px] font-medium text-emerald-700"><Check className="h-3.5 w-3.5" /> Approuvée</span>
  if (v.statut === 'verifiee') return <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-sky-700"><Check className="h-3.5 w-3.5" /> Vérifiée</span>
  if (v.statut === 'a_revoir') return <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-amber-700"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Total modifié</span>
  if (p.alertes.length) return <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-amber-700"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> À regarder</span>
  return <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-gray-500"><span className="h-1.5 w-1.5 rounded-full bg-gray-300" /> À vérifier</span>
}

function Ligne({ p, payee, onClick }: { p: PersonnePaie; payee: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className="grid w-full grid-cols-[1fr_auto] items-center gap-3 border-t border-gray-100 px-5 py-4 text-left transition first:border-t-0 hover:bg-gray-50/60 sm:grid-cols-[minmax(200px,1.6fr)_repeat(5,minmax(76px,1fr))_minmax(100px,1fr)_minmax(110px,1fr)] sm:px-6">
      <span className="flex min-w-0 items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-[13px] font-semibold text-gray-600">{p.nom.charAt(0)}</span>
        <span className="min-w-0">
          <span className="block truncate text-[14.5px] font-semibold text-gray-900">{p.nom}</span>
          <span className="block text-[12px] text-gray-500">{ROLE[p.role] ?? p.role}</span>
        </span>
      </span>
      <span className="hidden text-right text-[13.5px] sm:block"><Montant v={p.salaire} /></span>
      <span className="hidden text-right text-[13.5px] sm:block"><Montant v={p.nouvelles} /></span>
      <span className="hidden text-right text-[13.5px] sm:block"><Montant v={p.recurrents} /></span>
      <span className="hidden text-right text-[13.5px] sm:block"><Montant v={p.bonus + p.override + p.csm} /></span>
      <span className="hidden text-right text-[13.5px] sm:block"><Montant v={p.ajustements} /></span>
      <span className="text-right text-[15px]"><Montant v={p.total} fort /><span className="mt-0.5 block sm:hidden"><Statut p={p} payee={payee} /></span></span>
      <span className="hidden text-right sm:block"><Statut p={p} payee={payee} /></span>
    </button>
  )
}

function Etapes({ p }: { p: PersonnePaie }) {
  const v = p.validation
  const dt = (s: string | null) => (s ? dateC(s.slice(0, 10)) : '')
  const fait1 = v.statut === 'verifiee' || v.statut === 'approuvee'
  const fait2 = v.statut === 'approuvee'
  return (
    <div className="mb-6 grid grid-cols-2 gap-2">
      {[
        { n: 1, t: 'Vérifiée par Jacinthe', ok: fait1, d: fait1 ? `Le ${dt(v.verifieLe)}` : v.statut === 'a_revoir' && v.verifieLe ? 'Total modifié : à revérifier' : 'En attente' },
        { n: 2, t: 'Approuvée par les fondatrices', ok: fait2, d: fait2 ? `${v.approuvePar ?? ''} · ${dt(v.approuveLe)}` : 'En attente' },
      ].map(e => (
        <div key={e.n} className={cn('rounded-[14px] p-3', e.ok ? 'bg-emerald-50' : 'bg-gray-100/70')}>
          <p className={cn('flex items-center gap-1.5 text-[12.5px] font-semibold', e.ok ? 'text-emerald-800' : 'text-gray-600')}>
            {e.ok ? <Check className="h-3.5 w-3.5" /> : <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full ring-1 ring-gray-400 text-[9px]">{e.n}</span>} {e.t}
          </p>
          <p className="mt-0.5 text-[12px] text-gray-500">{e.d}</p>
        </div>
      ))}
    </div>
  )
}

function Feuille({ paie, index, onFermer, onAller, etape }: { paie: Paie; index: number; onFermer: () => void; onAller: (i: number) => void; etape: 'verif' | 'approb' | null }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [erreur, setErreur] = useState('')
  const p = paie.personnes[index]
  const payee = paie.statut === 'payee'
  const v = p.validation.statut
  const fait = etape === 'verif' ? v === 'verifiee' || v === 'approuvee' : v === 'approuvee'
  const peutAgir = etape === 'verif' || (etape === 'approb' && v !== 'a_verifier' && v !== 'a_revoir')
  const resteAFaire = (x: PersonnePaie) => etape === 'verif' ? !(x.validation.statut === 'verifiee' || x.validation.statut === 'approuvee') : x.validation.statut === 'verifiee'
  const suivante = paie.personnes.findIndex((x, i) => i > index && resteAFaire(x))
  const agir = (oui: boolean) => demarrer(async () => {
    try {
      if (etape === 'verif') await verifierReleve(paie.periode.label, p.id, p.total, oui)
      else await approuverReleve(paie.periode.label, p.id, p.total, oui)
      router.refresh()
      if (oui && suivante >= 0) onAller(suivante); else if (oui) onFermer()
    } catch (e) { setErreur((e as Error).message) }
  })
  const verbe = etape === 'verif' ? 'Vérifier' : 'Approuver'
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/20 backdrop-blur-[2px]" onClick={onFermer}>
      <div className="flex h-full w-full max-w-[620px] flex-col bg-[#fbfbfd] shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-gray-200/70 px-6 py-3.5">
          <div className="flex items-center gap-1">
            <button disabled={index === 0} onClick={() => onAller(index - 1)} className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100 disabled:opacity-30" aria-label="Précédente"><ChevronLeft className="h-4 w-4" /></button>
            <button disabled={index === paie.personnes.length - 1} onClick={() => onAller(index + 1)} className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100 disabled:opacity-30" aria-label="Suivante"><ChevronRight className="h-4 w-4" /></button>
            <span className="ml-2 text-[13px] text-gray-500">{index + 1} sur {paie.personnes.length}</span>
          </div>
          <button onClick={onFermer} className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100" aria-label="Fermer"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-6">
          {!payee && <Etapes p={p} />}
          <RelevePaie p={p} periode={titrePeriode(paie.periode.start, paie.periode.end)} />
        </div>
        {etape && !payee && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200/70 bg-white px-6 py-4">
            <span className="text-[13px] text-gray-500">
              {fait ? (etape === 'verif' ? 'Tu as vérifié ce relevé.' : 'Tu as approuvé ce relevé.')
                : !peutAgir ? 'En attente de la vérification de Jacinthe.'
                : etape === 'verif' ? 'Vérifie chaque ligne, puis marque le relevé vérifié.' : 'Jacinthe a vérifié ce relevé. Approuve-le pour le payer.'}
            </span>
            <div className="flex items-center gap-2">
              {erreur && <span className="text-[12.5px] text-rose-600">{erreur}</span>}
              {fait
                ? <button disabled={enCours} onClick={() => agir(false)} className="rounded-full px-4 py-2 text-[13.5px] font-medium text-gray-600 hover:bg-gray-100">Annuler</button>
                : peutAgir && <button disabled={enCours} onClick={() => agir(true)} className="rounded-full bg-gray-900 px-5 py-2.5 text-[14px] font-medium text-white disabled:opacity-50">{suivante >= 0 ? `${verbe} et suivante` : verbe}</button>}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Plans({ plans, equipe, aujourdhui }: { plans: PlanRem[]; equipe: { id: string; nom: string; role: string }[]; aujourdhui: string }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [edition, setEdition] = useState<string | null>(null)
  const [f, setF] = useState({ debut: aujourdhui, salaire: '0', payroll: false, taux_closer: '10', taux_setter: '5', override_pct: '0', note: '' })
  const [erreur, setErreur] = useState('')
  const ouvrir = (id: string) => {
    const p = planEnVigueur(plans, id, aujourdhui)
    setF({ debut: aujourdhui, salaire: String(p?.salaire ?? 0), payroll: !!p?.payroll, taux_closer: String((p?.taux_closer ?? 0.1) * 100), taux_setter: String((p?.taux_setter ?? 0.05) * 100), override_pct: String((p?.override_pct ?? 0) * 100), note: '' })
    setEdition(id); setErreur('')
  }
  const champ = 'w-full rounded-[10px] bg-white px-3 py-2 text-[14px] tabular-nums ring-1 ring-black/[0.08] outline-none focus:ring-2 focus:ring-violet-500'
  const nb = (s: string) => Number(s.replace(',', '.').replace(/\s/g, '')) || 0
  const tri = [...equipe].sort((a, b) => (planEnVigueur(plans, b.id, aujourdhui) ? 1 : 0) - (planEnVigueur(plans, a.id, aujourdhui) ? 1 : 0) || a.nom.localeCompare(b.nom))
  return (
    <section className={cn(carte, 'overflow-hidden')}>
      <div className="px-6 pt-6 sm:px-8 sm:pt-8">
        <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">Plans de rémunération</h2>
        <p className="mt-1 text-[13.5px] text-gray-500">Ce que chaque personne reçoit : salaire fixe par paie, taux de commission et override. Chaque changement a une date d&apos;effet ; les paies passées ne bougent pas.</p>
      </div>
      <div className="mt-5">
        {tri.map(m => {
          const p = planEnVigueur(plans, m.id, aujourdhui)
          const historique = plans.filter(x => x.user_id === m.id).sort((a, b) => b.debut.localeCompare(a.debut))
          const aVenir = historique.filter(x => x.debut > aujourdhui)
          return (
            <div key={m.id} className="border-t border-gray-100 px-6 py-4 sm:px-8">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <span className="flex-1 text-[14.5px] font-semibold text-gray-900 sm:w-44 sm:flex-none">{m.nom}</span>
                <span className="order-last basis-full text-[13px] text-gray-600 sm:order-none sm:basis-0 sm:flex-1">
                  {p ? <>
                    {p.salaire > 0 ? `${argent(p.salaire)} / paie` : 'Sans salaire fixe'} · {p.payroll ? 'Payroll' : 'Hors payroll'}
                    {(m.role === 'closer' || p.taux_closer !== 0.1) && ` · ${pct(p.taux_closer)} closer`}
                    {(m.role === 'setter' || p.taux_setter !== 0.05) && ` · ${pct(p.taux_setter)} setter`}
                    {p.override_pct > 0 && ` · override ${pct(p.override_pct)}`}
                  </> : <span className="text-gray-400">Plan standard : 10 % closer, 5 % setter, sans salaire</span>}
                  {aVenir.map(a => <span key={a.id} className="ml-2 rounded-full bg-violet-50 px-2 py-0.5 text-[11.5px] font-medium text-violet-700">dès le {dateC(a.debut)} : {[a.salaire > 0 || !a.override_pct ? `${argent(a.salaire)} / paie` : '', a.override_pct > 0 ? `override ${pct(a.override_pct)}` : ''].filter(Boolean).join(' · ')}</span>)}
                </span>
                <button onClick={() => (edition === m.id ? setEdition(null) : ouvrir(m.id))} className="rounded-full px-3 py-1 text-[13px] font-medium text-violet-700 hover:bg-violet-50">{edition === m.id ? 'Fermer' : 'Modifier'}</button>
              </div>
              {edition === m.id && (
                <div className="mt-4 rounded-[16px] bg-gray-50 p-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                    <label className="col-span-2 sm:col-span-1"><span className="text-[11.5px] text-gray-500">En vigueur le</span><input type="date" className={champ} value={f.debut} onChange={e => setF({ ...f, debut: e.target.value })} /></label>
                    <label><span className="text-[11.5px] text-gray-500">Salaire / paie ($)</span><input className={champ} inputMode="decimal" value={f.salaire} onChange={e => setF({ ...f, salaire: e.target.value })} /></label>
                    <label><span className="text-[11.5px] text-gray-500">Taux closer (%)</span><input className={champ} inputMode="decimal" value={f.taux_closer} onChange={e => setF({ ...f, taux_closer: e.target.value })} /></label>
                    <label><span className="text-[11.5px] text-gray-500">Taux setter (%)</span><input className={champ} inputMode="decimal" value={f.taux_setter} onChange={e => setF({ ...f, taux_setter: e.target.value })} /></label>
                    <label><span className="text-[11.5px] text-gray-500">Override (% du cash)</span><input className={champ} inputMode="decimal" value={f.override_pct} onChange={e => setF({ ...f, override_pct: e.target.value })} /></label>
                    <label className="flex items-end gap-2 pb-2 text-[13.5px] text-gray-700"><input type="checkbox" checked={f.payroll} onChange={e => setF({ ...f, payroll: e.target.checked })} className="h-4 w-4 accent-violet-600" /> Payroll</label>
                  </div>
                  <input className={cn(champ, 'mt-3')} placeholder="Note (ex. Promotion Team Leader)" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} />
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <button disabled={enCours} onClick={() => demarrer(async () => {
                      try {
                        await enregistrerPlan({ user_id: m.id, debut: f.debut, salaire: nb(f.salaire), payroll: f.payroll, taux_closer: nb(f.taux_closer) / 100, taux_setter: nb(f.taux_setter) / 100, override_pct: nb(f.override_pct) / 100, note: f.note })
                        setEdition(null); router.refresh()
                      } catch (e) { setErreur((e as Error).message) }
                    })} className="rounded-full bg-gray-900 px-5 py-2 text-[13.5px] font-medium text-white disabled:opacity-50">Enregistrer</button>
                    {erreur && <span className="text-[13px] text-rose-600">{erreur}</span>}
                  </div>
                  {historique.length > 0 && (
                    <div className="mt-4">
                      <p className="text-[11.5px] font-semibold uppercase tracking-wide text-gray-500">Historique</p>
                      <div className="mt-1.5 divide-y divide-gray-100 rounded-[12px] bg-white ring-1 ring-black/[0.04]">
                        {historique.map(h => (
                          <div key={h.id} className="flex items-center justify-between gap-3 px-3.5 py-2 text-[13px]">
                            <span className="text-gray-700">Dès le {dateL(h.debut)} · {argent(h.salaire)} / paie · {h.payroll ? 'payroll' : 'hors payroll'}{h.override_pct > 0 ? ` · override ${pct(h.override_pct)}` : ''}{h.note ? <span className="text-gray-400"> · {h.note}</span> : null}</span>
                            <button disabled={enCours} onClick={() => demarrer(async () => { await supprimerPlan(h.id); router.refresh() })} className="text-gray-300 hover:text-rose-600" aria-label="Supprimer"><Trash2 className="h-3.5 w-3.5" /></button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

export default function PaieView({ paie, periodes, plans, equipe, peutConfirmer, etape }: {
  paie: Paie; periodes: Periode[]; plans: PlanRem[]; equipe: { id: string; nom: string; role: string }[]; peutConfirmer: boolean
  etape: 'verif' | 'approb' | null    // ce que la personne connectée fait : vérifier (Jacinthe) ou approuver (fondatrices)
}) {
  const router = useRouter()
  const [ouverte, setOuverte] = useState<number | null>(null)
  const [confirmation, setConfirmation] = useState(false)
  const [erreur, setErreur] = useState('')
  const [enCours, demarrer] = useTransition()
  const aujourdhui = new Date().toISOString().slice(0, 10)
  const i = periodes.findIndex(p => p.label === paie.periode.label)
  const lien = (p?: Periode) => (p ? `/payes?p=${encodeURIComponent(p.label)}` : '#')
  const payee = paie.statut === 'payee'
  const enCoursPeriode = aujourdhui <= paie.periode.end
  const nb = paie.personnes.length
  const toutApprouve = paie.approuvees === nb && nb > 0
  const aFaire = (x: PersonnePaie) => etape === 'verif' ? !(x.validation.statut === 'verifiee' || x.validation.statut === 'approuvee') : etape === 'approb' ? x.validation.statut === 'verifiee' : false
  const nbAFaire = paie.personnes.filter(aFaire).length
  const groupes = useMemo(() => [
    { titre: 'Payroll', sous: 'Salariées', liste: paie.personnes.filter(p => p.payroll), total: paie.totalPayroll },
    { titre: 'Travailleuses autonomes', sous: 'Commissions et bonus hors payroll', liste: paie.personnes.filter(p => !p.payroll), total: paie.totalAutonomes },
  ].filter(g => g.liste.length), [paie])
  const ratio = paie.cashPeriode ? paie.total / paie.cashPeriode : null
  const indexDe = (id: string) => paie.personnes.findIndex(p => p.id === id)

  const exporter = () => {
    const lignes = [['Nom', 'Rôle', 'Payroll', 'Salaire', 'Nouvelles ventes', 'Récurrents', 'Bonus', 'Ajustements', 'Total', 'Vérifiée', 'Approuvée']]
    for (const p of paie.personnes) lignes.push([p.nom, ROLE[p.role] ?? p.role, p.payroll ? 'Oui' : 'Non', p.salaire, p.nouvelles, p.recurrents, p.bonus + p.override + p.csm, p.ajustements, p.total, p.validation.statut === 'verifiee' || p.validation.statut === 'approuvee' ? 'Oui' : 'Non', p.validation.statut === 'approuvee' ? 'Oui' : 'Non'].map(x => typeof x === 'number' ? x.toFixed(2) : x))
    const csv = '\ufeff' + lignes.map(l => l.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `paie-${paie.periode.start}.csv`; a.click()
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-5 py-8 sm:px-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-gray-500">Paie</p>
          <h1 className="text-[32px] font-semibold tracking-tight text-gray-900">{titrePeriode(paie.periode.start, paie.periode.end)}</h1>
          <p className="mt-1 flex items-center gap-2 text-[13.5px]">
            {payee
              ? <span className="flex items-center gap-1.5 font-medium text-emerald-700"><span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600"><Check className="h-2.5 w-2.5 text-white" strokeWidth={3} /></span>Payée{paie.confirmeLe ? ` le ${dateL(paie.confirmeLe.slice(0, 10))}` : ''}</span>
              : <span className="flex items-center gap-1.5 font-medium text-amber-700"><span className="h-2 w-2 rounded-full bg-amber-500" />{enCoursPeriode ? 'Période en cours' : 'À vérifier et approuver'}</span>}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {i < periodes.length - 1 && <Link href={lien(periodes[i + 1])} className="rounded-full bg-white p-2 shadow-sm ring-1 ring-black/[0.06]" aria-label="Paie précédente"><ChevronLeft className="h-4 w-4" /></Link>}
          {i > 0 && <Link href={lien(periodes[i - 1])} className="rounded-full bg-white p-2 shadow-sm ring-1 ring-black/[0.06]" aria-label="Paie suivante"><ChevronRight className="h-4 w-4" /></Link>}
        </div>
      </div>

      <section className={cn(carte, 'p-6 sm:p-8')}>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-[13px] font-medium text-gray-500">{payee ? 'Total versé' : 'Total à verser'}</p>
            <p className="mt-1 text-[44px] font-semibold leading-none tracking-tight tabular-nums text-gray-900 sm:text-[52px]">{argent(paie.total)}</p>
            <p className="mt-2 text-[13px] text-gray-500">{nb} personnes</p>
          </div>
          {!payee && (
            <div className="min-w-[260px] space-y-3">
              {[{ l: 'Vérifiées par Jacinthe', n: paie.verifiees, c: 'bg-sky-500' }, { l: 'Approuvées par les fondatrices', n: paie.approuvees, c: 'bg-emerald-500' }].map(x => (
                <div key={x.l}>
                  <div className="flex items-baseline justify-between text-[13px]"><span className="font-medium text-gray-900">{x.l}</span><span className="tabular-nums text-gray-500">{x.n} sur {nb}</span></div>
                  <div className="mt-1.5 h-2 rounded-full bg-gray-100"><div className={cn('h-2 rounded-full transition-all', x.c)} style={{ width: `${nb ? (x.n / nb) * 100 : 0}%` }} /></div>
                </div>
              ))}
              {etape === 'approb' && toutApprouve ? (
                confirmation ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button disabled={enCours} onClick={() => demarrer(async () => {
                      try {
                        await confirmerPaie(paie.periode.label, paie.periode.start, paie.periode.end,
                          paie.personnes.filter(p => p.override > 0).map(p => ({ userId: p.id, role: p.role, montant: p.override, pct: p.overridePct })), paie.total, nb)
                        setConfirmation(false); router.refresh()
                      } catch (e) { setErreur((e as Error).message) }
                    })} className="rounded-full bg-gray-900 px-5 py-2.5 text-[14px] font-medium text-white disabled:opacity-50">Confirmer {argent(paie.total)}</button>
                    <button onClick={() => setConfirmation(false)} className="rounded-full px-4 py-2.5 text-[14px] font-medium text-gray-600 hover:bg-gray-100">Annuler</button>
                  </div>
                ) : <button onClick={() => setConfirmation(true)} className="w-full rounded-full bg-gray-900 px-6 py-3 text-[14.5px] font-medium text-white shadow-sm">Confirmer la paie</button>
              ) : etape && nbAFaire > 0 ? (
                <button onClick={() => { const k = paie.personnes.findIndex(aFaire); if (k >= 0) setOuverte(k) }}
                  className="w-full rounded-full bg-gray-900 px-6 py-3 text-[14.5px] font-medium text-white shadow-sm">
                  {etape === 'verif' ? `Vérifier les relevés (${nbAFaire})` : `Approuver les relevés (${nbAFaire})`}
                </button>
              ) : etape === 'approb' ? (
                <p className="text-[12.5px] text-gray-500">En attente de la vérification de Jacinthe.</p>
              ) : etape === 'verif' ? (
                <p className="text-[12.5px] text-gray-500">Tout est vérifié. Les fondatrices approuvent ensuite.</p>
              ) : null}
            </div>
          )}
          {payee && <span className="flex items-center gap-1.5 rounded-full bg-gray-50 px-4 py-2 text-[13px] text-gray-500"><Lock className="h-3.5 w-3.5" /> Période verrouillée</span>}
        </div>
        {erreur && <p className="mt-3 text-[13px] text-rose-600">{erreur}</p>}
        <div className="mt-7 grid grid-cols-2 gap-px overflow-hidden rounded-[16px] bg-gray-100 sm:grid-cols-4">
          {[
            ['Payroll', argent(paie.totalPayroll)],
            ['Travailleuses autonomes', argent(paie.totalAutonomes)],
            ['Cash collecté de la période', argent(paie.cashPeriode)],
            ['Paie / cash collecté', ratio !== null ? pct(ratio) : '—'],
          ].map(([l, v]) => (
            <div key={l} className="bg-white p-4"><p className="text-[12px] text-gray-500">{l}</p><p className="mt-0.5 text-[18px] font-semibold tabular-nums text-gray-900">{v}</p></div>
          ))}
        </div>
      </section>

      {groupes.map(g => (
        <section key={g.titre} className={cn(carte, 'overflow-hidden')}>
          <div className="flex items-end justify-between px-5 pt-6 sm:px-6">
            <div><h2 className="text-[20px] font-semibold tracking-tight text-gray-900">{g.titre}</h2><p className="text-[12.5px] text-gray-500">{g.sous}</p></div>
            <p className="text-[15px] font-semibold tabular-nums text-gray-900">{argent(g.total)}</p>
          </div>
          <div className="mt-4 hidden grid-cols-[minmax(200px,1.6fr)_repeat(5,minmax(76px,1fr))_minmax(100px,1fr)_minmax(110px,1fr)] gap-3 border-b border-gray-100 px-6 pb-2 text-[11.5px] font-medium uppercase tracking-wide text-gray-400 sm:grid">
            <span /> <span className="text-right">Salaire</span><span className="text-right">Nouvelles ventes</span><span className="text-right">Récurrents</span><span className="text-right">Bonus</span><span className="text-right">Ajustements</span><span className="text-right">Total</span><span className="text-right">État</span>
          </div>
          <div className="mt-2 sm:mt-0">
            {g.liste.map(p => <Ligne key={p.id} p={p} payee={payee} onClick={() => setOuverte(indexDe(p.id))} />)}
          </div>
        </section>
      ))}

      <div className="flex justify-end">
        <button onClick={exporter} className="flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[13px] font-medium text-gray-700 shadow-sm ring-1 ring-black/[0.06]"><Download className="h-3.5 w-3.5" /> Exporter pour la comptabilité</button>
      </div>

      {peutConfirmer && <Plans plans={plans} equipe={equipe} aujourdhui={aujourdhui} />}
      {ouverte !== null && paie.personnes[ouverte] && <Feuille paie={paie} index={ouverte} onFermer={() => setOuverte(null)} onAller={setOuverte} etape={etape} />}
    </div>
  )
}
