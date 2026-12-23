'use client'

import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight, ChevronDown, Check, CircleAlert, ShieldCheck, Download, Trash2, Lock } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Paie, PersonnePaie, TypeLigne } from '@/lib/paie'
import { planEnVigueur, type PlanRem } from '@/lib/remuneration'
import { confirmerPaie, enregistrerPlan, supprimerPlan } from '@/app/(portal)/payes/actions'

type Periode = { label: string; start: string; end: string; payee: boolean }

const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const argent = (n: number, dec = false) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', minimumFractionDigits: dec ? 2 : 0, maximumFractionDigits: dec ? 2 : 0 }).format(n)
const dateC = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
const dateL = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
const LIBELLE: Record<TypeLigne, string> = { vente: 'Nouvelles ventes', recurrent: 'Récurrents', alveo: 'Alveo', bonus: 'Bonus', remboursement: 'Remboursements' }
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

function Ligne({ p, ouvert, onClick }: { p: PersonnePaie; ouvert: boolean; onClick: () => void }) {
  const groupes = (['vente', 'recurrent', 'alveo', 'bonus', 'remboursement'] as TypeLigne[])
    .map(t => ({ t, lignes: p.lignes.filter(l => l.type === t) })).filter(g => g.lignes.length)
  const commissions = p.commissions + p.csm
  const bonus = p.bonus + p.override
  return (
    <div className="border-t border-gray-100 first:border-t-0">
      <button onClick={onClick} className="grid w-full grid-cols-[1fr_auto] items-center gap-3 px-5 py-4 text-left transition hover:bg-gray-50/60 sm:grid-cols-[minmax(180px,1.4fr)_repeat(4,minmax(84px,1fr))_minmax(110px,1fr)_20px] sm:px-6">
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gray-100 text-[13px] font-semibold text-gray-600">{p.nom.charAt(0)}</span>
          <span className="min-w-0">
            <span className="block truncate text-[14.5px] font-semibold text-gray-900">{p.nom}</span>
            <span className="block text-[12px] text-gray-500">{ROLE[p.role] ?? p.role}</span>
          </span>
        </span>
        <span className="hidden text-right text-[13.5px] sm:block"><Montant v={p.salaire} /></span>
        <span className="hidden text-right text-[13.5px] sm:block"><Montant v={commissions} /></span>
        <span className="hidden text-right text-[13.5px] sm:block"><Montant v={bonus} /></span>
        <span className="hidden text-right text-[13.5px] sm:block"><Montant v={p.ajustements} /></span>
        <span className="text-right text-[15px]"><Montant v={p.total} fort /></span>
        <ChevronDown className={cn('hidden h-4 w-4 text-gray-300 transition sm:block', ouvert && 'rotate-180')} />
      </button>
      {ouvert && (
        <div className="bg-gray-50/70 px-5 pb-5 pt-1 sm:px-6">
          <div className="grid grid-cols-2 gap-3 py-3 sm:hidden">
            {[['Salaire', p.salaire], ['Commissions', commissions], ['Bonus', bonus], ['Ajustements', p.ajustements]].map(([l, v]) => (
              <div key={l as string}><p className="text-[11.5px] text-gray-500">{l}</p><p className="text-[14px]"><Montant v={v as number} /></p></div>
            ))}
          </div>
          <div className="space-y-4">
            {p.salaire > 0 && <Bloc titre="Salaire" lignes={[{ g: 'Salaire fixe de la période', d: p.payroll ? 'Payroll' : 'Hors payroll', m: p.salaire }]} />}
            {p.csm !== 0 && <Bloc titre="Commissions CSM" lignes={[{ g: 'Commissions CSM de la période', d: '', m: p.csm }]} />}
            {p.override !== 0 && <Bloc titre="Override" lignes={[{ g: `${pct(p.overridePct)} du cash collecté de la période`, d: '', m: p.override }]} />}
            {groupes.map(g => (
              <Bloc key={g.t} titre={LIBELLE[g.t]} lignes={g.lignes.map(l => ({ g: l.client, d: `${dateC(l.date)}${l.collecte ? ` · sur ${argent(l.collecte)}` : ''}`, m: l.montant }))} />
            ))}
            {p.precedent !== null && <p className="text-[12px] text-gray-500">Paie précédente : {argent(p.precedent)}</p>}
          </div>
        </div>
      )}
    </div>
  )
}

function Bloc({ titre, lignes }: { titre: string; lignes: { g: string; d: string; m: number }[] }) {
  const total = lignes.reduce((t, l) => t + l.m, 0)
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <p className="text-[11.5px] font-semibold uppercase tracking-wide text-gray-500">{titre}</p>
        <p className="text-[12.5px] font-medium tabular-nums text-gray-700">{argent(total, true)}</p>
      </div>
      <div className="divide-y divide-gray-100 rounded-[12px] bg-white ring-1 ring-black/[0.04]">
        {lignes.map((l, i) => (
          <div key={i} className="flex items-baseline justify-between gap-3 px-3.5 py-2 text-[13px]">
            <span className="min-w-0 truncate text-gray-800">{l.g}{l.d && <span className="ml-2 text-gray-400">{l.d}</span>}</span>
            <span className={cn('shrink-0 tabular-nums', l.m < 0 ? 'text-rose-600' : 'text-gray-700')}>{argent(l.m, true)}</span>
          </div>
        ))}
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

export default function PaieView({ paie, periodes, plans, equipe, peutConfirmer }: {
  paie: Paie; periodes: Periode[]; plans: PlanRem[]; equipe: { id: string; nom: string; role: string }[]; peutConfirmer: boolean
}) {
  const router = useRouter()
  const [ouverte, setOuverte] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState(false)
  const [erreur, setErreur] = useState('')
  const [enCours, demarrer] = useTransition()
  const aujourdhui = new Date().toISOString().slice(0, 10)
  const i = periodes.findIndex(p => p.label === paie.periode.label)
  const lien = (p?: Periode) => (p ? `/payes?p=${encodeURIComponent(p.label)}` : '#')
  const payee = paie.statut === 'payee'
  const enCoursPeriode = aujourdhui <= paie.periode.end
  const groupes = useMemo(() => [
    { titre: 'Payroll', sous: 'Salariées', liste: paie.personnes.filter(p => p.payroll), total: paie.totalPayroll },
    { titre: 'Travailleuses autonomes', sous: 'Commissions et bonus hors payroll', liste: paie.personnes.filter(p => !p.payroll), total: paie.totalAutonomes },
  ].filter(g => g.liste.length), [paie])
  const delta = paie.precedent ? (paie.total - paie.precedent) / paie.precedent : null
  const ratio = paie.cashPeriode ? paie.total / paie.cashPeriode : null

  const exporter = () => {
    const lignes = [['Nom', 'Rôle', 'Payroll', 'Salaire', 'Commissions', 'Bonus', 'Ajustements', 'Total']]
    for (const p of paie.personnes) lignes.push([p.nom, ROLE[p.role] ?? p.role, p.payroll ? 'Oui' : 'Non', p.salaire, p.commissions + p.csm, p.bonus + p.override, p.ajustements, p.total].map(x => typeof x === 'number' ? x.toFixed(2) : x))
    const csv = '\ufeff' + lignes.map(l => l.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `paie-${paie.periode.start}.csv`; a.click()
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-5 py-8 sm:px-8 sm:py-12">
      {/* En-tête */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-gray-500">Paie</p>
          <h1 className="text-[32px] font-semibold tracking-tight text-gray-900">{titrePeriode(paie.periode.start, paie.periode.end)}</h1>
          <p className="mt-1 flex items-center gap-2 text-[13.5px]">
            {payee
              ? <span className="flex items-center gap-1.5 font-medium text-emerald-700"><span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600"><Check className="h-2.5 w-2.5 text-white" strokeWidth={3} /></span>Payée{paie.confirmeLe ? ` le ${dateL(paie.confirmeLe.slice(0, 10))}` : ''}</span>
              : <span className="flex items-center gap-1.5 font-medium text-amber-700"><span className="h-2 w-2 rounded-full bg-amber-500" />{enCoursPeriode ? 'Période en cours' : 'À confirmer'}</span>}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {i < periodes.length - 1 && <Link href={lien(periodes[i + 1])} className="rounded-full bg-white p-2 shadow-sm ring-1 ring-black/[0.06]" aria-label="Paie précédente"><ChevronLeft className="h-4 w-4" /></Link>}
          {i > 0 && <Link href={lien(periodes[i - 1])} className="rounded-full bg-white p-2 shadow-sm ring-1 ring-black/[0.06]" aria-label="Paie suivante"><ChevronRight className="h-4 w-4" /></Link>}
        </div>
      </div>

      {/* Total */}
      <section className={cn(carte, 'p-6 sm:p-8')}>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-[13px] font-medium text-gray-500">{payee ? 'Total versé' : 'Total à verser'}</p>
            <p className="mt-1 text-[44px] font-semibold leading-none tracking-tight tabular-nums text-gray-900 sm:text-[52px]">{argent(paie.total)}</p>
            <p className="mt-2 text-[13px] text-gray-500">{paie.personnes.length} personnes{delta !== null && <> · <span className={delta >= 0 ? 'text-gray-700' : 'text-gray-700'}>{delta >= 0 ? '+' : '−'}{Math.abs(Math.round(delta * 100))} % vs la paie précédente</span></>}</p>
          </div>
          {peutConfirmer && !payee && (
            confirmation ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13.5px] text-gray-700">Verser {argent(paie.total)} à {paie.personnes.length} personnes et verrouiller la période ?</span>
                <button disabled={enCours} onClick={() => demarrer(async () => {
                  try {
                    await confirmerPaie(paie.periode.label, paie.periode.start, paie.periode.end,
                      paie.personnes.filter(p => p.override > 0).map(p => ({ userId: p.id, role: p.role, montant: p.override, pct: p.overridePct })), paie.total)
                    setConfirmation(false); router.refresh()
                  } catch (e) { setErreur((e as Error).message) }
                })} className="rounded-full bg-gray-900 px-5 py-2.5 text-[14px] font-medium text-white disabled:opacity-50">Confirmer</button>
                <button onClick={() => setConfirmation(false)} className="rounded-full px-4 py-2.5 text-[14px] font-medium text-gray-600 hover:bg-gray-100">Annuler</button>
              </div>
            ) : (
              <button onClick={() => setConfirmation(true)} className="rounded-full bg-gray-900 px-6 py-3 text-[14.5px] font-medium text-white shadow-sm">Confirmer la paie</button>
            )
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

      {/* Vérifications */}
      {!payee && (
        paie.verifications.length ? (
          <section className={cn(carte, 'p-6')}>
            <h2 className="mb-3 flex items-center gap-2 text-[16px] font-semibold text-gray-900"><CircleAlert className="h-4 w-4 text-amber-600" /> À vérifier avant de confirmer</h2>
            <ul className="space-y-2.5">
              {paie.verifications.map((v, k) => (
                <li key={k} className="flex gap-3"><span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', v.ton === 'rouge' ? 'bg-rose-500' : 'bg-amber-500')} /><span><span className="block text-[14px] font-medium text-gray-900">{v.titre}</span><span className="block text-[13px] text-gray-500">{v.detail}</span></span></li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="flex items-center gap-2 px-1 text-[13.5px] text-emerald-700"><ShieldCheck className="h-4 w-4" /> Tout est vérifié : aucune commission sans personne, aucune vente remboursée encore payée, aucun écart inhabituel.</p>
        )
      )}

      {/* Personnes */}
      {groupes.map(g => (
        <section key={g.titre} className={cn(carte, 'overflow-hidden')}>
          <div className="flex items-end justify-between px-5 pt-6 sm:px-6">
            <div><h2 className="text-[20px] font-semibold tracking-tight text-gray-900">{g.titre}</h2><p className="text-[12.5px] text-gray-500">{g.sous}</p></div>
            <p className="text-[15px] font-semibold tabular-nums text-gray-900">{argent(g.total)}</p>
          </div>
          <div className="mt-4 hidden grid-cols-[minmax(180px,1.4fr)_repeat(4,minmax(84px,1fr))_minmax(110px,1fr)_20px] gap-3 border-b border-gray-100 px-6 pb-2 text-[11.5px] font-medium uppercase tracking-wide text-gray-400 sm:grid">
            <span /> <span className="text-right">Salaire</span><span className="text-right">Commissions</span><span className="text-right">Bonus</span><span className="text-right">Ajustements</span><span className="text-right">Total</span><span />
          </div>
          <div className="mt-2 sm:mt-0">
            {g.liste.map(p => <Ligne key={p.id} p={p} ouvert={ouverte === p.id} onClick={() => setOuverte(ouverte === p.id ? null : p.id)} />)}
          </div>
        </section>
      ))}

      <div className="flex justify-end">
        <button onClick={exporter} className="flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[13px] font-medium text-gray-700 shadow-sm ring-1 ring-black/[0.06]"><Download className="h-3.5 w-3.5" /> Exporter pour la comptabilité</button>
      </div>

      {peutConfirmer && <Plans plans={plans} equipe={equipe} aujourdhui={aujourdhui} />}
    </div>
  )
}
