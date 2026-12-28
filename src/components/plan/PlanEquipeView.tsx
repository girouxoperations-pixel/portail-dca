'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight, ChevronDown, Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { PlanEquipe, PlanCloser } from '@/lib/planEquipe'
import { enregistrerObjectifsJour } from '@/app/(portal)/objectifs/actions'

const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const plus = (s: string, n: number) => { const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const argent = (v: number) => `${(Math.round(v / 100) * 100).toLocaleString('fr-CA')} $`
const arrondi = (v: number) => (v < 10 ? (Math.round(v * 10) / 10).toLocaleString('fr-CA') : String(Math.round(v)))
const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)} %`)
const prenom = (n: string) => n.split(' ')[0]

function Champ({ valeur, onChange, label }: { valeur: number; onChange: (n: number) => void; label: string }) {
  return (
    <label className="flex flex-col items-center">
      <span className="text-[11px] text-gray-500">{label}</span>
      <input type="number" min={0} inputMode="numeric" value={valeur || ''} placeholder="0" onChange={e => onChange(Number(e.target.value) || 0)}
        className="mt-0.5 w-16 rounded-[10px] bg-gray-50 px-2 py-1.5 text-center text-[16px] font-semibold tabular-nums ring-1 ring-black/[0.06] outline-none focus:ring-2 focus:ring-violet-500" />
    </label>
  )
}

function LigneCloser({ c, target, setTarget }: { c: PlanCloser; target: number; setTarget: (n: number) => void }) {
  const [ouvert, setOuvert] = useState(false)
  return (
    <li className="px-5 py-3.5">
      <div className="flex items-center gap-4">
        <button onClick={() => setOuvert(o => !o)} disabled={!c.rdv.length} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-[14px] bg-violet-50 text-violet-700">
            <span className="text-[17px] font-semibold leading-none tabular-nums">{c.nbRdv}</span>
            <span className="text-[9.5px] font-medium uppercase">RDV</span>
          </span>
          <span className="min-w-0">
            <span className="flex items-center gap-1 text-[15px] font-medium text-gray-900">{c.nom}{c.rdv.length > 0 && <ChevronDown className={cn('h-4 w-4 text-gray-400 transition-transform', ouvert && 'rotate-180')} />}</span>
            <span className="block text-[12.5px] text-gray-500">
              Estimation {arrondi(c.estimation)} vente{c.estimation >= 2 ? 's' : ''}{c.taux !== null ? ` · closing ${pct(c.taux)}${c.tauxEquipe ? ' (équipe)' : ''}` : ''}
              {c.reel.ventes > 0 && <span className="font-medium text-[#248a3d]"> · {c.reel.ventes} fermée{c.reel.ventes > 1 ? 's' : ''}</span>}
            </span>
          </span>
        </button>
        <Champ label="Target deals" valeur={target} onChange={setTarget} />
      </div>
      {ouvert && (
        <ul className="ml-14 mt-2 space-y-1">
          {c.rdv.map((r, i) => (
            <li key={i} className="flex items-center gap-3 text-[13px]">
              <span className="w-16 shrink-0 whitespace-nowrap tabular-nums text-gray-500">{r.heure}</span>
              <span className="flex-1 truncate text-gray-800">{r.prospect}</span>
              {r.setter && <span className="text-gray-400">setter {r.setter}</span>}
              {r.statut === 'noshow' && <span className="text-rose-600">absente</span>}
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

export default function PlanEquipeView({ p }: { p: PlanEquipe }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [etat, setEtat] = useState('')
  type Cible = { ventes: number; rdv: number; confirmations: number }
  const [t, setT] = useState<Record<string, Cible>>(() => Object.fromEntries([
    ...p.closers.map(c => [c.id, { ventes: c.target, rdv: 0, confirmations: 0 }]),
    ...p.setters.map(s => [s.id, { ventes: 0, rdv: s.targetRdv, confirmations: s.targetConfirmations }]),
  ]))
  const maj = (id: string, cle: 'ventes' | 'rdv' | 'confirmations', v: number) => { setEtat(''); setT(x => ({ ...x, [id]: { ...x[id], [cle]: v } })) }
  const enregistrer = () => demarrer(async () => {
    try {
      await enregistrerObjectifsJour(p.jour, Object.entries(t).map(([userId, v]) => ({ userId, ...v })))
      setEtat('ok'); router.refresh()
    } catch (e) { setEtat((e as Error).message) }
  })

  const estAujourdhui = p.jour === p.aujourdhui
  const titreJour = new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(p.jour + 'T00:00:00Z'))
  const semaineJour = new Intl.DateTimeFormat('fr-CA', { weekday: 'long', timeZone: 'UTC' }).format(new Date(p.jour + 'T00:00:00Z'))
  const targetVentes = p.closers.reduce((s, c) => s + (t[c.id]?.ventes ?? 0), 0)
  const e = p.estimation
  const totalRdv = p.setters.reduce((s, x) => s + (t[x.id]?.rdv ?? 0), 0)
  const totalConf = p.setters.reduce((s, x) => s + (t[x.id]?.confirmations ?? 0), 0)

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-5 py-8 sm:px-8 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-gray-900">Plan du jour</h1>
          <p className="text-[14px] text-gray-500 first-letter:uppercase">{titreJour}{estAujourdhui ? ' · aujourd’hui' : ''}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Link href={`/plan?d=${plus(p.jour, -1)}`} className="rounded-full bg-white p-2 shadow-sm ring-1 ring-black/[0.06]" aria-label="Jour précédent"><ChevronLeft className="h-4 w-4" /></Link>
          {!estAujourdhui && <Link href="/plan" className="rounded-full bg-white px-3.5 py-1.5 text-[13px] font-medium shadow-sm ring-1 ring-black/[0.06]">Aujourd’hui</Link>}
          <Link href={`/plan?d=${plus(p.jour, 1)}`} className="rounded-full bg-white p-2 shadow-sm ring-1 ring-black/[0.06]" aria-label="Jour suivant"><ChevronRight className="h-4 w-4" /></Link>
        </div>
      </div>

      {/* L'estimation de la journée */}
      <div className={cn(carte, 'p-6')}>
        <p className="text-[13px] font-medium uppercase tracking-[0.06em] text-gray-500">Ce qu’on devrait sortir</p>
        <p className="mt-1 text-[30px] font-semibold leading-tight tracking-tight text-gray-900 sm:text-[34px]">
          {arrondi(e.ventes)} vente{e.ventes >= 2 ? 's' : ''} · {argent(e.cash)}
        </p>
        <p className="mt-1 text-[14.5px] text-gray-500">
          {e.rdv
            ? <>Avec {e.rdv} RDV à l’agenda et le closing des {semaineJour}s des 12 dernières semaines ({pct(e.taux)}), à {argent(e.cashParVente)} collectés par vente.</>
            : <>Aucun RDV à l’agenda pour l’instant. L’estimation se met à jour quand les RDV entrent.</>}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-[16px] bg-gray-50 px-4 py-3">
            <p className="text-[12px] text-gray-500">Targets des closers</p>
            <p className="text-[22px] font-semibold tabular-nums text-gray-900">{targetVentes} vente{targetVentes > 1 ? 's' : ''}</p>
            <p className="text-[12px] text-gray-500">≈ {argent(targetVentes * e.cashParVente)}</p>
          </div>
          {p.habituel && (
            <div className="rounded-[16px] bg-gray-50 px-4 py-3">
              <p className="text-[12px] text-gray-500">Un {semaineJour} habituel</p>
              <p className="text-[22px] font-semibold tabular-nums text-gray-900">{arrondi(p.habituel.ventes)} ventes</p>
              <p className="text-[12px] text-gray-500">{arrondi(p.habituel.rdv)} RDV · {argent(p.habituel.cash)}</p>
            </div>
          )}
          <div className="rounded-[16px] bg-gray-50 px-4 py-3">
            <p className="text-[12px] text-gray-500">Setters</p>
            <p className="text-[22px] font-semibold tabular-nums text-gray-900">{totalRdv} RDV</p>
            <p className="text-[12px] text-gray-500">{totalConf} confirmation{totalConf > 1 ? 's' : ''} à faire</p>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-3">
        {etat && etat !== 'ok' && <p className="text-[13px] text-rose-600">{etat}</p>}
        <button onClick={enregistrer} disabled={enCours}
          className="inline-flex items-center gap-1.5 rounded-full bg-gray-900 px-5 py-2 text-[14px] font-medium text-white disabled:opacity-60">
          <Check className="h-4 w-4" /> {enCours ? 'Enregistrement…' : etat === 'ok' ? 'Targets enregistrés' : 'Enregistrer les targets'}
        </button>
      </div>

      <div className={carte}>
        <div className="px-5 pb-1 pt-4">
          <p className="text-[19px] font-semibold text-gray-900">Closers</p>
          <p className="text-[13px] text-gray-500">RDV à l’agenda, estimation selon son closing des {semaineJour}s, et ton target de deals.</p>
        </div>
        <ul className="divide-y divide-black/[0.05]">
          {p.closers.map(c => <LigneCloser key={c.id} c={c} target={t[c.id]?.ventes ?? 0} setTarget={v => maj(c.id, 'ventes', v)} />)}
        </ul>
      </div>

      <div className={carte}>
        <div className="px-5 pb-1 pt-4">
          <p className="text-[19px] font-semibold text-gray-900">Setters</p>
          <p className="text-[13px] text-gray-500">{p.jourWebi ? 'Jour de webinaire : les confirmations comptent.' : 'Confirmations et RDV à booker aujourd’hui.'}</p>
        </div>
        <ul className="divide-y divide-black/[0.05]">
          {p.setters.map(s => (
            <li key={s.id} className="flex items-center gap-4 px-5 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium text-gray-900">{s.nom}</p>
                <p className="text-[12.5px] text-gray-500">Jusqu’ici : {s.reel.confirmations} confirmation{s.reel.confirmations > 1 ? 's' : ''} · {s.reel.rdv} RDV booké{s.reel.rdv > 1 ? 's' : ''}</p>
              </div>
              <Champ label="Confirmations" valeur={t[s.id]?.confirmations ?? 0} onChange={v => maj(s.id, 'confirmations', v)} />
              <Champ label="RDV bookés" valeur={t[s.id]?.rdv ?? 0} onChange={v => maj(s.id, 'rdv', v)} />
            </li>
          ))}
        </ul>
      </div>

      {p.csms.map(c => {
        const total = c.rencontres.reduce((s, r) => s + r.clients.length, 0)
        return (
          <div key={c.id} className={cn(carte, 'p-5')}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-[19px] font-semibold text-gray-900">{prenom(c.nom)} · CSM</p>
              <p className="text-[14px] text-gray-500">{total} rencontre{total > 1 ? 's' : ''}</p>
            </div>
            {total === 0
              ? <p className="mt-2 text-[13.5px] text-gray-500">Aucune rencontre prévue.</p>
              : (
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {c.rencontres.map(r => (
                    <div key={r.type} className="rounded-[16px] bg-gray-50 p-3.5">
                      <div className="flex items-baseline justify-between">
                        <p className="text-[14px] font-semibold text-gray-900">{r.type}</p>
                        <p className="text-[20px] font-semibold tabular-nums text-gray-900">{r.clients.length}</p>
                      </div>
                      <ul className="mt-1.5 space-y-0.5">
                        {r.clients.map(x => (
                          <li key={x.id} className="flex items-center gap-1.5 text-[13px]">
                            {x.faite ? <Check className="h-3.5 w-3.5 text-[#34c759]" strokeWidth={3} /> : <span className="h-1.5 w-1.5 rounded-full bg-gray-300" />}
                            <Link href={`/csm/${x.id}`} className={cn('truncate', x.faite ? 'text-gray-400' : 'text-gray-700 hover:text-violet-700')}>{x.nom}</Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
          </div>
        )
      })}
    </div>
  )
}
