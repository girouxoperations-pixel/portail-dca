'use client'

import React, { useState, useTransition, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import {
  Plus, Pencil, Trash2, DollarSign, Wallet, TrendingDown,
  Zap, Clock, ChevronDown, ChevronRight, RefreshCw, BarChart3,
  Monitor, Film, Globe, Upload, Search, X, Undo2, RotateCcw, Lock,
  TrendingUp, ArrowUpRight, ArrowDownRight,
} from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, LineChart, Line, ReferenceLine,
} from 'recharts'
import { cn } from '@/lib/utils'
import RaisonRemboursement from '@/components/ui/RaisonRemboursement'
import { modifierCash, supprimerCash, marquerRemboursementDepuisCash } from '@/app/(portal)/cash/actions'
import { annulerRecu } from '@/app/(portal)/recurrents/actions'
import { creerCashCollect } from '@/app/(portal)/cashcollect/actions'
import WeeklyPerfSection, { type WeeklyPerf, type SourcedDeal } from '@/components/cash/WeeklyPerfSection'
import ImportModal from '@/components/cash/ImportModal'
import TotalSection, { type BackendDealLite } from '@/components/cash/TotalSection'
import Modal from '@/components/ui/Modal'
import SanteSection from '@/components/cash/SanteSection'
import type { Sante } from '@/lib/sante'
import Transactions, { type Cloture, type Signalement } from '@/components/cash/Transactions'
import PrevisionView from '@/components/cash/PrevisionView'
import type { Prevision } from '@/lib/prevision'

// ── Types ─────────────────────────────────────────────────────────

interface CashEntry {
  id: string
  entry_date: string
  client_name: string | null
  client_phone: string | null
  client_email: string | null
  montant_courant: number
  collected: number
  a_collecter: number
  methode: string | null
  close_type: string | null
  set_by: string | null
  closed_by: string | null
  csm_id: string | null
  month: number | null
  year: number | null
  notes: string | null
  source_type: 'webi' | 'vsl' | null
  onboarding_date: string | null
  is_refunded: boolean | null
  refunded_at: string | null
}

interface Profil {
  id: string
  full_name: string | null
  role: string
}

interface CsmStat {
  id: string
  status: string | null
  payment_type: string | null
  cash_entry_id: string | null
  csm_id: string | null
}

interface Props {
  entrees:          CashEntry[]
  closers:          Profil[]
  setters:          Profil[]
  allProfiles:      Profil[]
  csmMembers:       Profil[]
  isAdmin:          boolean
  recurringCashIds: string[]
  recurringOccMap:  Record<string, string>
  perfs:            WeeklyPerf[]
  csmClients:       CsmStat[]
  closerEntries:    { entry_date: string; pitch_calls: number; closes: number }[]
  snapshots:        { month_key: string; collected: number }[]
  backendDeals:     BackendDealLite[]
  sante:            Sante
  provenance:       Record<string, string>
  moisInitial:      string | null
  prevision:        Prevision
  payeIds:          string[]
  ignorees:         string[]
  signalements:     Signalement[]
  clotures:         Cloture[]
  objectifsMois:    Record<string, number>
  objectifsAnnee:   Record<string, number>
}

type SourceType = 'deal' | 'recurrent'

// ── Constants ─────────────────────────────────────────────────────

const MOIS_FR = [
  'Janvier','Février','Mars','Avril','Mai','Juin',
  'Juillet','Août','Septembre','Octobre','Novembre','Décembre',
]

const MOIS_COURT = ['jan','fév','mar','avr','mai','juin','juil','août','sep','oct','nov','déc']

const METHODES = ['Virement', 'Stripe', 'Interac', 'Chèque', 'Espèces', 'Autre']

// ── Helpers ───────────────────────────────────────────────────────

function dollar(n: number) {
  return `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} $`
}

function formatDate(dateStr: string) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const court = ['jan.','fév.','mar.','avr.','mai','juin','juil.','août','sep.','oct.','nov.','déc.']
  return `${d} ${court[m - 1]} ${y}`
}

function getSourceType(e: CashEntry, recurringIds: Set<string>): SourceType {
  if (recurringIds.has(e.id)) return 'recurrent'
  if (e.close_type === 'recurring') return 'recurrent'
  if (e.notes?.startsWith('Récurrent')) return 'recurrent'
  return 'deal'
}

function pct(a: number, b: number) {
  return b > 0 ? Math.round((a / b) * 100) : 0
}

function addMonths(dateStr: string, n: number): string {
  const d = new Date(dateStr)
  d.setMonth(d.getMonth() + n)
  return d.toISOString().slice(0, 10)
}

// ── Source badge ──────────────────────────────────────────────────

function SourceBadge({ source }: { source: 'webi' | 'vsl' | null }) {
  if (!source) return null
  return source === 'webi'
    ? <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-orange-50 text-orange-600 whitespace-nowrap"><Monitor size={8} />Webi</span>
    : <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-sky-50 text-sky-600 whitespace-nowrap"><Film size={8} />VSL</span>
}

// ── Type badge ────────────────────────────────────────────────────

function TypeBadge({ type, closeType }: { type: SourceType; closeType?: string | null }) {
  if (type === 'recurrent') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 whitespace-nowrap">
        <RefreshCw size={9} />Récurrent
      </span>
    )
  }
  if (closeType === 'on_the_spot') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-green-50 text-green-700 whitespace-nowrap">
        <Zap size={9} />On the spot
      </span>
    )
  }
  if (closeType === 'follow_up') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 whitespace-nowrap">
        <Clock size={9} />Follow up
      </span>
    )
  }
  if (closeType === 'financement') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 whitespace-nowrap">
        <RefreshCw size={9} />Financement
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-orange-50 text-orange-600 whitespace-nowrap">
      <DollarSign size={9} />Nouvelle deal
    </span>
  )
}

// ── KPI Card ──────────────────────────────────────────────────────

function KpiCard({
  title, value, subtitle, color, icon: Icon,
}: {
  title: string
  value: string
  subtitle?: string
  color: 'green' | 'blue' | 'red' | 'violet' | 'orange' | 'sky'
  icon: React.ComponentType<{ size?: number; className?: string }>
}) {
  const c = {
    green:  { bg: 'bg-green-100',  text: 'text-green-600'  },
    blue:   { bg: 'bg-blue-100',   text: 'text-blue-600'   },
    red:    { bg: 'bg-red-100',    text: 'text-red-600'    },
    violet: { bg: 'bg-violet-100', text: 'text-violet-600' },
    orange: { bg: 'bg-orange-100', text: 'text-orange-600' },
    sky:    { bg: 'bg-sky-100',    text: 'text-sky-600'    },
  }[color]

  return (
    <div className="bg-white rounded-xl border border-gray-100 p-5 shadow-sm">
      <div className={cn('inline-flex rounded-lg p-2.5 mb-3', c.bg)}>
        <Icon size={18} className={c.text} />
      </div>
      <p className="text-2xl font-bold tabular-nums text-gray-900">{value}</p>
      <p className="text-xs font-medium text-gray-500 mt-0.5">{title}</p>
      {subtitle && (
        <p className="text-xs text-gray-400 border-t border-gray-50 pt-2.5 mt-3 truncate">
          {subtitle}
        </p>
      )}
    </div>
  )
}

// ── Champ formulaire ─────────────────────────────────────────────

function Champ({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-medium text-gray-700">{label}</label>
      {children}
    </div>
  )
}

const INPUT_CLS =
  'w-full px-3 py-2.5 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500'

// ── Modal formulaire ──────────────────────────────────────────────

function ModalForm({
  entry, closers, setters, csmMembers, onClose,
}: {
  entry: CashEntry
  closers: Profil[]
  setters: Profil[]
  csmMembers: Profil[]
  onClose: () => void
}) {
  const [pending, startTransition] = useTransition()
  const [sourceType, setSourceType] = useState<'webi' | 'vsl' | ''>(entry.source_type ?? '')

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    if (sourceType) fd.set('source_type', sourceType)
    startTransition(async () => {
      await modifierCash(entry.id, fd)
      onClose()
    })
  }

  const today = new Date().toISOString().slice(0, 10)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-900">
            Modifier l&apos;entrée
          </h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-lg leading-none">×</button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Champ label="Date">
              <input name="entry_date" type="date" required defaultValue={entry.entry_date ?? today} className={INPUT_CLS} />
            </Champ>
            <Champ label="Méthode">
              <select name="methode" defaultValue={entry.methode ?? ''} className={INPUT_CLS}>
                <option value="">— Aucune —</option>
                {METHODES.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </Champ>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Champ label="Nom du client">
              <input name="client_name" placeholder="Entreprise Dupont" defaultValue={entry.client_name ?? ''} className={INPUT_CLS} />
            </Champ>
            <Champ label="Téléphone">
              <input name="client_phone" type="tel" placeholder="+1 (514) 000-0000" defaultValue={entry.client_phone ?? ''} className={INPUT_CLS} />
            </Champ>
            <Champ label="Email">
              <input name="client_email" type="email" placeholder="client@exemple.com" defaultValue={entry.client_email ?? ''} className={INPUT_CLS} />
            </Champ>
            <Champ label="Date d'onboarding">
              <input name="onboarding_date" type="date" defaultValue={entry.onboarding_date ?? ''} className={INPUT_CLS} />
            </Champ>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Champ label="Closer">
              <select name="closed_by" defaultValue={entry.closed_by ?? ''} className={INPUT_CLS}>
                <option value="">— Aucun —</option>
                {closers.map(c => <option key={c.id} value={c.id}>{c.full_name ?? c.id}</option>)}
              </select>
            </Champ>
            <Champ label="Setter">
              <select name="set_by" defaultValue={entry.set_by ?? ''} className={INPUT_CLS}>
                <option value="">— Aucun —</option>
                {setters.map(s => <option key={s.id} value={s.id}>{s.full_name ?? s.id}</option>)}
              </select>
            </Champ>
          </div>

          <Champ label="CSM">
            <select name="csm_id" defaultValue={entry.csm_id ?? ''} className={INPUT_CLS}>
              <option value="">— Aucune —</option>
              {csmMembers.map(m => <option key={m.id} value={m.id}>{m.full_name ?? m.id}</option>)}
            </select>
          </Champ>

          <div className="grid grid-cols-2 gap-4">
            <Champ label="Montant total ($)">
              <input name="montant_courant" type="number" min="0" step="0.01" required defaultValue={entry.montant_courant ?? 0} className={INPUT_CLS} />
            </Champ>
            <Champ label="Collecté ($)">
              <input name="collected" type="number" min="0" step="0.01" defaultValue={entry.collected ?? 0} className={INPUT_CLS} />
            </Champ>
          </div>

          {/* Source du deal */}
          <Champ label="Source">
            <div className="grid grid-cols-3 rounded-lg border border-gray-200 overflow-hidden text-sm">
              {([['', 'Non précisé'], ['webi', 'Webi'], ['vsl', 'VSL']] as const).map(([val, label], i) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setSourceType(val as typeof sourceType)}
                  className={cn(
                    'py-2.5 font-medium transition-colors text-sm',
                    i > 0 ? 'border-l border-gray-200' : '',
                    sourceType === val
                      ? val === 'webi' ? 'bg-orange-500 text-white'
                        : val === 'vsl' ? 'bg-sky-500 text-white'
                        : 'bg-gray-600 text-white'
                      : 'text-gray-500 hover:bg-gray-50',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </Champ>

          <Champ label="Type de close">
            <div className="flex rounded-lg border border-gray-200 overflow-hidden text-sm">
              {(['on_the_spot', 'follow_up', 'financement'] as const).map((v, i) => (
                <label key={v} className={cn(
                  'flex-1 text-center py-2.5 cursor-pointer font-medium transition-colors',
                  i < 2 ? 'border-r border-gray-200' : '',
                  'has-[:checked]:bg-violet-600 has-[:checked]:text-white text-gray-500 hover:bg-gray-50',
                )}>
                  <input type="radio" name="close_type" value={v} defaultChecked={entry.close_type === v} className="sr-only" />
                  {v === 'on_the_spot' ? 'On the spot' : v === 'follow_up' ? 'Follow up' : 'Financement'}
                </label>
              ))}
            </div>
          </Champ>

          <Champ label="Notes (optionnel)">
            <textarea name="notes" rows={2} placeholder="Remarques..." defaultValue={entry.notes ?? ''} className={`${INPUT_CLS} resize-none`} />
          </Champ>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors">
              Annuler
            </button>
            <button type="submit" disabled={pending} className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60">
              {pending ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Modal nouveau deal (full form, replaces CashCollect) ─────────

function ModalNouveauDeal({
  closers, setters, csmMembers, onClose,
}: {
  closers:    Profil[]
  setters:    Profil[]
  csmMembers: Profil[]
  onClose:    () => void
}) {
  const [pending, startTransition] = useTransition()
  const today = new Date().toISOString().slice(0, 10)

  const [versementsMode, setVersementsMode] = useState<'1' | '2' | '3' | '4' | 'autre'>('1')
  const [autreDates,     setAutreDates]     = useState<string[]>([])
  const [autreAmounts,   setAutreAmounts]   = useState<number[]>([0])
  const [entryDate,      setEntryDate]      = useState(today)
  const [montant,        setMontant]        = useState(0)
  const [methode,        setMethode]        = useState('')
  const [isFinancement,  setIsFinancement]  = useState(false)

  const METHODES_DEAL = ['Interac', 'Crédit', 'Financement']

  function handleMethodeChange(m: string) {
    setMethode(m)
    if (m === 'Financement') setIsFinancement(true)
  }

  const versements = versementsMode === 'autre' ? autreDates.length + 1 : Number(versementsMode)

  const versementAmount = versements > 1 && montant > 0
    ? Math.round((montant / versements) * 100) / 100
    : 0

  const versementDates = useMemo(() => {
    const base = new Date(entryDate + 'T00:00:00')
    return Array.from({ length: versements }, (_, i) => {
      const d = new Date(base)
      d.setMonth(d.getMonth() + i)
      return {
        label: i === 0 ? "Aujourd'hui" : `${MOIS_FR[d.getMonth()]} ${d.getFullYear()}`,
        date:  d.toISOString().split('T')[0],
      }
    })
  }, [entryDate, versements])

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    if (versements > 1) {
      fd.set('versements', String(versements))
      if (versementsMode === 'autre') {
        fd.set('collected', String(autreAmounts[0] ?? 0))
        autreDates.forEach((date, i) => {
          fd.set(`versement_date_${i + 2}`, date)
          fd.set(`versement_amount_${i + 2}`, String(autreAmounts[i + 1] ?? 0))
        })
      } else {
        fd.set('collected', String(versementAmount))
      }
    }
    startTransition(async () => {
      await creerCashCollect(fd)
      onClose()
    })
  }

  return (
    <Modal titre="Nouveau deal" onClose={onClose} scrollable>
      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Champ label="Date du deal">
            <input
              name="entry_date" type="date" required
              value={entryDate} onChange={e => setEntryDate(e.target.value)}
              className={INPUT_CLS}
            />
          </Champ>
          <Champ label="Méthode de paiement">
            <select
              name="methode"
              value={methode}
              onChange={e => handleMethodeChange(e.target.value)}
              className={INPUT_CLS}
            >
              <option value="">— Aucune —</option>
              {METHODES_DEAL.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </Champ>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Champ label="Nom du client">
            <input name="client_name" placeholder="Marie Tremblay" className={INPUT_CLS} />
          </Champ>
          <Champ label="Date d'onboarding">
            <input name="onboarding_date" type="date" className={INPUT_CLS} />
          </Champ>
          <Champ label="Téléphone">
            <input name="client_phone" type="tel" placeholder="+1 (514) 000-0000" className={INPUT_CLS} />
          </Champ>
          <Champ label="Email">
            <input name="client_email" type="email" placeholder="client@exemple.com" className={INPUT_CLS} />
          </Champ>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Champ label="Montant du deal ($)">
            <input
              name="montant_courant" type="number" min="0" step="0.01" required
              value={montant || ''}
              onChange={e => setMontant(Number(e.target.value))}
              placeholder="4000"
              className={INPUT_CLS}
            />
          </Champ>
          <Champ label="Versements">
            <div className="flex rounded-lg border border-gray-200 overflow-hidden text-sm">
              {(['1', '2', '3', '4', 'autre'] as const).map((n, i) => (
                <button
                  key={n} type="button"
                  onClick={() => { setVersementsMode(n); if (n === 'autre') { setAutreDates([]); setAutreAmounts([0]) } }}
                  className={cn(
                    'flex-1 py-2.5 font-medium transition-colors',
                    i > 0 && 'border-l border-gray-200',
                    versementsMode === n
                      ? 'bg-violet-600 text-white'
                      : 'text-gray-500 hover:bg-gray-50',
                  )}
                >
                  {n === '1' ? 'Unique' : n === 'autre' ? 'Autre' : `${n}×`}
                </button>
              ))}
            </div>
          </Champ>
        </div>

        {/* Plan de versements */}
        {(versements > 1 || versementsMode === 'autre') && (
          <div className="rounded-lg bg-violet-50 border border-violet-100 p-4 space-y-3">
            <p className="text-xs font-semibold text-violet-700 uppercase tracking-wide">
              {versementsMode === 'autre'
                ? `Plan de paiement — ${versements} versements`
                : `Plan de paiement — ${dollar(versementAmount)} × ${versements}`}
            </p>

            {versementsMode === 'autre' ? (
              <>
                {/* Versement 1 — Aujourd'hui avec montant custom */}
                <div className="flex items-center gap-3">
                  <span className="text-green-500 font-bold text-base shrink-0">✓</span>
                  <div className="flex-1 flex flex-col gap-0.5">
                    <label className="text-[11px] text-violet-600 font-medium">
                      Versement 1 — Aujourd&apos;hui ({entryDate})
                    </label>
                    <input
                      type="number" min="0" step="0.01" placeholder="0.00"
                      value={autreAmounts[0] || ''}
                      onChange={ev => {
                        const next = [...autreAmounts]
                        next[0] = Number(ev.target.value)
                        setAutreAmounts(next)
                      }}
                      required
                      className="px-2 py-1.5 rounded border border-violet-200 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-violet-500 tabular-nums"
                    />
                  </div>
                </div>

                {autreDates.map((date, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="text-violet-400 text-base shrink-0">◷</span>
                    <div className="flex-1 grid grid-cols-2 gap-2">
                      <div className="flex flex-col gap-0.5">
                        <label className="text-[11px] text-violet-600 font-medium">Versement {i + 2} — Date</label>
                        <input
                          type="date"
                          value={date}
                          onChange={ev => {
                            const next = [...autreDates]
                            next[i] = ev.target.value
                            setAutreDates(next)
                          }}
                          required
                          className="px-2 py-1.5 rounded border border-violet-200 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-violet-500"
                        />
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <label className="text-[11px] text-violet-600 font-medium">Montant ($)</label>
                        <input
                          type="number" min="0" step="0.01" placeholder="0.00"
                          value={autreAmounts[i + 1] || ''}
                          onChange={ev => {
                            const next = [...autreAmounts]
                            next[i + 1] = Number(ev.target.value)
                            setAutreAmounts(next)
                          }}
                          required
                          className="px-2 py-1.5 rounded border border-violet-200 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-violet-500 tabular-nums"
                        />
                      </div>
                    </div>
                    {autreDates.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setAutreDates(autreDates.filter((_, j) => j !== i))
                          setAutreAmounts(autreAmounts.filter((_, j) => j !== i + 1))
                        }}
                        className="text-gray-300 hover:text-red-400 transition-colors shrink-0"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => { setAutreDates([...autreDates, '']); setAutreAmounts([...autreAmounts, 0]) }}
                  className="flex items-center gap-1 text-xs font-semibold text-violet-600 hover:text-violet-800 transition-colors"
                >
                  <Plus size={12} />
                  Ajouter un versement
                </button>
              </>
            ) : (
              <>
            <div className="flex items-center justify-between text-sm">
              <div className="flex items-center gap-2">
                <span className="text-green-500 font-bold">✓</span>
                <span className="font-medium text-violet-800">
                  Aujourd&apos;hui ({versementDates[0]?.label ?? entryDate})
                </span>
              </div>
              <span className="font-semibold tabular-nums text-violet-900">{dollar(versementAmount)}</span>
            </div>
            {(
              Array.from({ length: versements - 1 }, (_, i) => {
                const n = i + 2
                return (
                  <div key={n} className="flex items-center gap-3">
                    <span className="text-violet-400 text-base shrink-0">◷</span>
                    <div className="flex-1 flex flex-col gap-0.5">
                      <label className="text-[11px] text-violet-600 font-medium">
                        Versement {n} — date de contact client
                      </label>
                      <input
                        name={`versement_date_${n}`}
                        type="date"
                        defaultValue={versementDates[i + 1]?.date ?? ''}
                        required
                        className="px-2 py-1.5 rounded border border-violet-200 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-violet-500"
                      />
                    </div>
                    <span className="font-semibold tabular-nums text-violet-900 shrink-0 pt-4">
                      {dollar(versementAmount)}
                    </span>
                  </div>
                )
              })
            )}
            </>
            )}

            <p className="text-[11px] text-violet-500 pt-1 border-t border-violet-100">
              Ces dates apparaîtront dans l&apos;onglet Récurrents comme rappel de contact.
            </p>
          </div>
        )}

        {versementsMode === '1' && (
          <Champ label="Déjà collecté ($)">
            <input name="collected" type="number" min="0" step="0.01" defaultValue="0" className={INPUT_CLS} />
          </Champ>
        )}

        <div className="grid grid-cols-2 gap-4">
          <Champ label="Closer">
            <select name="closed_by" className={INPUT_CLS}>
              <option value="">— Aucun —</option>
              {closers.map(c => <option key={c.id} value={c.id}>{c.full_name ?? c.id}</option>)}
            </select>
          </Champ>
          <Champ label="Setter">
            <select name="set_by" className={INPUT_CLS}>
              <option value="">— Aucun —</option>
              {setters.map(s => <option key={s.id} value={s.id}>{s.full_name ?? s.id}</option>)}
            </select>
          </Champ>
        </div>

        <Champ label="CSM">
          <select name="csm_id" className={INPUT_CLS}>
            <option value="">— Aucune CSM —</option>
            {csmMembers.map(m => <option key={m.id} value={m.id}>{m.full_name ?? m.id}</option>)}
          </select>
        </Champ>

        <Champ label="Source">
          <div className="flex rounded-lg border border-gray-200 overflow-hidden text-sm">
            {([
              { value: 'webi', label: 'Webi', Icon: Monitor },
              { value: 'vsl',  label: 'VSL',  Icon: Film    },
            ] as const).map(({ value, label, Icon }, i) => (
              <label key={value} className={cn(
                'flex-1 flex items-center justify-center gap-1.5 py-2.5 cursor-pointer font-medium transition-colors',
                i > 0 && 'border-l border-gray-200',
                'has-[:checked]:bg-violet-600 has-[:checked]:text-white text-gray-500 hover:bg-gray-50',
              )}>
                <input type="radio" name="source_type" value={value} className="sr-only" />
                <Icon size={13} />{label}
              </label>
            ))}
          </div>
        </Champ>

        <Champ label="Notes (optionnel)">
          <textarea name="notes" rows={2} placeholder="Remarques..." className={`${INPUT_CLS} resize-none`} />
        </Champ>

        <label className="flex items-center gap-2.5 cursor-pointer select-none rounded-lg border border-gray-200 px-3 py-2.5 hover:bg-gray-50 transition-colors">
          <input type="hidden" name="is_financement" value={isFinancement ? 'true' : ''} />
          <input
            type="checkbox"
            checked={isFinancement}
            onChange={e => setIsFinancement(e.target.checked)}
            className="rounded border-gray-300 text-violet-600 focus:ring-violet-500"
          />
          <div>
            <span className="text-sm font-medium text-gray-700">Financement Alveo</span>
            <p className="text-xs text-gray-400">Crée automatiquement un deal dans l&apos;onglet Alveo avec les commissions en 3 versements</p>
          </div>
        </label>

        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose}
            className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors">
            Annuler
          </button>
          <button type="submit" disabled={pending}
            className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60">
            {pending ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ── Month section ─────────────────────────────────────────────────

function EntryRow({ e, profileMap, csmByEntryId, recurringIds, occurrenceId, isAdmin, onEdit, onDelete, onAnnulerRecu, onRefund, pending }: {
  e: CashEntry; profileMap: Map<string, string>; csmByEntryId: Map<string, string>; recurringIds: Set<string>
  occurrenceId?: string
  isAdmin: boolean; onEdit: (e: CashEntry) => void; onDelete: (id: string) => void
  onAnnulerRecu: (occId: string) => void
  onRefund: (e: CashEntry) => void
  pending: boolean
}) {
  const type              = getSourceType(e, recurringIds)
  const isRefunded        = !!e.is_refunded
  const isPartialRefund   = !isRefunded && !!e.notes?.includes('[REMB_PARTIEL]')

  if (isRefunded) {
    return (
      <tr className="bg-red-50 border-l-4 border-red-400">
        <td className="px-4 py-3 text-gray-400 whitespace-nowrap text-xs">{formatDate(e.entry_date)}</td>
        <td className="px-4 py-3 font-medium text-gray-600 max-w-[160px] truncate">{e.client_name ?? '—'}</td>
        <td className="px-4 py-3 text-gray-500 whitespace-nowrap text-sm">{e.closed_by ? (profileMap.get(e.closed_by) ?? '—') : '—'}</td>
        <td className="px-4 py-3 text-gray-500 whitespace-nowrap text-sm">{e.set_by ? (profileMap.get(e.set_by) ?? '—') : '—'}</td>
        <td className="px-4 py-3 text-gray-500 whitespace-nowrap text-sm">{csmByEntryId.get(e.id) ?? '—'}</td>
        <td className="px-4 py-3">
          <span className="text-xs font-bold text-red-600 uppercase tracking-widest">Remboursement</span>
        </td>
        <td className="px-4 py-3" />
        <td className="px-4 py-3 text-right tabular-nums text-gray-400 line-through text-xs whitespace-nowrap">{dollar(e.montant_courant)}</td>
        <td className="px-4 py-3 text-right tabular-nums">
          <span className="text-sm font-bold text-red-600">0,00 $</span>
        </td>
        <td className="px-4 py-3" />
        <td className="px-4 py-3 text-xs text-gray-400">{e.methode ?? '—'}</td>
        <td className="px-4 py-3">
          <div className="flex items-center justify-end gap-1.5">
            {isAdmin && (
              <button onClick={() => onEdit(e)} disabled={pending} title="Modifier"
                className="p-1.5 text-gray-300 hover:text-violet-500 hover:bg-violet-50 rounded transition-colors disabled:opacity-40">
                <Pencil size={13} />
              </button>
            )}
            {isAdmin && (
              <button onClick={() => onDelete(e.id)} disabled={pending} title="Supprimer"
                className="p-1.5 text-gray-300 hover:text-red-500 hover:bg-red-50 rounded transition-colors disabled:opacity-40">
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </td>
      </tr>
    )
  }

  if (isPartialRefund) {
    return (
      <tr className="bg-red-50 border-l-4 border-red-300">
        <td className="px-4 py-3 text-gray-400 whitespace-nowrap text-xs">{formatDate(e.entry_date)}</td>
        <td className="px-4 py-3 font-medium text-gray-600 max-w-[160px] truncate">{e.client_name ?? '—'}</td>
        <td className="px-4 py-3 text-gray-500 whitespace-nowrap text-sm">{e.closed_by ? (profileMap.get(e.closed_by) ?? '—') : '—'}</td>
        <td className="px-4 py-3 text-gray-500 whitespace-nowrap text-sm">{e.set_by ? (profileMap.get(e.set_by) ?? '—') : '—'}</td>
        <td className="px-4 py-3 text-gray-500 whitespace-nowrap text-sm">{csmByEntryId.get(e.id) ?? '—'}</td>
        <td className="px-4 py-3">
          <span className="text-xs font-bold text-red-500 uppercase tracking-widest">Remb. partiel</span>
        </td>
        <td className="px-4 py-3"><SourceBadge source={e.source_type} /></td>
        <td className="px-4 py-3 text-right tabular-nums text-gray-400 line-through text-xs whitespace-nowrap">{dollar(e.montant_courant)}</td>
        <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
          <span className="text-sm font-bold text-blue-700">{dollar(e.collected)}</span>
        </td>
        <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
          <span className={cn('font-medium', (e.a_collecter ?? 0) > 0 ? 'text-red-600' : 'text-gray-300')}>
            {dollar(e.a_collecter ?? 0)}
          </span>
        </td>
        <td className="px-4 py-3 text-xs text-gray-400">{e.methode ?? '—'}</td>
        <td className="px-4 py-3">
          <div className="flex items-center justify-end gap-1.5">
            {isAdmin && (
              <button onClick={() => onDelete(e.id)} disabled={pending} title="Supprimer"
                className="p-1.5 text-gray-300 hover:text-red-500 hover:bg-red-50 rounded transition-colors disabled:opacity-40">
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </td>
      </tr>
    )
  }

  return (
    <tr className="hover:bg-gray-50/50 transition-colors">
      <td className="px-4 py-3 text-gray-500 whitespace-nowrap text-xs">{formatDate(e.entry_date)}</td>
      <td className="px-4 py-3 font-medium text-gray-800 max-w-[160px] truncate">{e.client_name ?? '—'}</td>
      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{e.closed_by ? (profileMap.get(e.closed_by) ?? '—') : '—'}</td>
      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{e.set_by ? (profileMap.get(e.set_by) ?? '—') : '—'}</td>
      <td className="px-4 py-3 text-gray-600 whitespace-nowrap text-xs">{csmByEntryId.get(e.id) ?? '—'}</td>
      <td className="px-4 py-3"><TypeBadge type={type} closeType={e.close_type} /></td>
      <td className="px-4 py-3"><SourceBadge source={e.source_type} /></td>
      <td className="px-4 py-3 text-right tabular-nums font-medium text-gray-800 whitespace-nowrap">{dollar(e.montant_courant)}</td>
      <td className="px-4 py-3 text-right tabular-nums text-blue-700 whitespace-nowrap">{dollar(e.collected)}</td>
      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
        <span className={cn('font-medium', (e.a_collecter ?? 0) > 0 ? 'text-red-600' : 'text-gray-300')}>
          {dollar(e.a_collecter ?? 0)}
        </span>
      </td>
      <td className="px-4 py-3 text-xs text-gray-500">{e.methode ?? '—'}</td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-end gap-1.5">
          {occurrenceId && isAdmin && (
            <button
              onClick={() => {
                if (!confirm('Annuler ce paiement reçu ? Les entrées Cash et Paie seront supprimées.')) return
                onAnnulerRecu(occurrenceId)
              }}
              disabled={pending} title="Annuler reçu"
              className="p-1.5 text-gray-300 hover:text-orange-500 hover:bg-orange-50 rounded transition-colors disabled:opacity-40">
              <Undo2 size={13} />
            </button>
          )}
          {isAdmin && (
            <button onClick={() => onRefund(e)} disabled={pending} title="Rembourser"
              className="p-1.5 text-gray-300 hover:text-orange-500 hover:bg-orange-50 rounded transition-colors disabled:opacity-40">
              <RotateCcw size={13} />
            </button>
          )}
          <button onClick={() => onEdit(e)} disabled={pending} title="Modifier"
            className="p-1.5 text-gray-300 hover:text-violet-600 hover:bg-violet-50 rounded transition-colors disabled:opacity-40">
            <Pencil size={13} />
          </button>
          {isAdmin && (
            <button onClick={() => onDelete(e.id)} disabled={pending} title="Supprimer"
              className="p-1.5 text-gray-300 hover:text-red-500 hover:bg-red-50 rounded transition-colors disabled:opacity-40">
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </td>
    </tr>
  )
}

const TABLE_HEAD = (
  <thead>
    <tr className="text-xs font-medium text-gray-400 border-b border-gray-50">
      <th className="px-4 py-2.5 text-left whitespace-nowrap">Date</th>
      <th className="px-4 py-2.5 text-left">Client</th>
      <th className="px-4 py-2.5 text-left">Closer</th>
      <th className="px-4 py-2.5 text-left">Setter</th>
      <th className="px-4 py-2.5 text-left">CSM</th>
      <th className="px-4 py-2.5 text-left">Type</th>
      <th className="px-4 py-2.5 text-left">Source</th>
      <th className="px-4 py-2.5 text-right whitespace-nowrap">Montant</th>
      <th className="px-4 py-2.5 text-right whitespace-nowrap">Collecté</th>
      <th className="px-4 py-2.5 text-right whitespace-nowrap">À collecter</th>
      <th className="px-4 py-2.5 text-left">Méthode</th>
      <th className="px-4 py-2.5 text-right">Actions</th>
    </tr>
  </thead>
)

function SnapshotMonthRow({ monthKey, collected }: { monthKey: string; collected: number }) {
  const [year, month] = monthKey.split('-').map(Number)
  const label = `${MOIS_FR[month - 1]} ${year}`
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="w-full px-5 py-4 flex items-center gap-3">
        <span className="text-gray-300 flex-shrink-0"><ChevronRight size={16} /></span>
        <span className="font-semibold text-gray-900 text-sm">{label}</span>
        <div className="flex items-center gap-2 ml-auto">
          <span className="text-sm font-bold text-gray-800 tabular-nums">{dollar(collected)}</span>
          <span className="inline-flex items-center gap-0.5 text-xs text-gray-400"><Lock size={10} /> total</span>
        </div>
      </div>
    </div>
  )
}

function MonthSection({
  monthKey, entries, profileMap, csmByEntryId, recurringIds, recurringOccMap, isAdmin,
  onEdit, onDelete, onAnnulerRecu, onRefund, pending, defaultOpen, snapshotCollected,
}: {
  monthKey:          string
  entries:           CashEntry[]
  profileMap:        Map<string, string>
  csmByEntryId:      Map<string, string>
  recurringIds:      Set<string>
  recurringOccMap:   Record<string, string>
  isAdmin:           boolean
  onEdit:            (e: CashEntry) => void
  onDelete:          (id: string) => void
  onAnnulerRecu:     (occId: string) => void
  snapshotCollected?: number
  onRefund:        (e: CashEntry) => void
  pending:         boolean
  defaultOpen:     boolean
}) {
  const [open, setOpen] = useState(defaultOpen)

  const [year, month] = monthKey.split('-').map(Number)
  const label = `${MOIS_FR[month - 1]} ${year}`

  const deals = entries.filter(e => getSourceType(e, recurringIds) === 'deal')
  const recs   = entries.filter(e => getSourceType(e, recurringIds) === 'recurrent')
  const hasBoth = deals.length > 0 && recs.length > 0

  const totaux = {
    montant:    entries.filter(e => !e.is_refunded).reduce((s, e) => s + (e.montant_courant ?? 0), 0),
    collected:  entries.filter(e => !e.is_refunded).reduce((s, e) => s + (e.collected       ?? 0), 0),
    aCollecter: entries.filter(e => !e.is_refunded).reduce((s, e) => s + (e.a_collecter     ?? 0), 0),
  }
  const dealsCollected  = deals.filter(e => !e.is_refunded).reduce((s, e) => s + (e.collected ?? 0), 0)
  const dealsMontant    = deals.filter(e => !e.is_refunded).reduce((s, e) => s + (e.montant_courant ?? 0), 0)
  const dealsACollecter = deals.filter(e => !e.is_refunded).reduce((s, e) => s + (e.a_collecter ?? 0), 0)
  const recsCollected   = recs.filter(e => !e.is_refunded).reduce((s, e) => s + (e.collected ?? 0), 0)
  const recsMontant     = recs.filter(e => !e.is_refunded).reduce((s, e) => s + (e.montant_courant ?? 0), 0)

  const rowProps = { profileMap, csmByEntryId, recurringIds, isAdmin, onEdit, onDelete, onAnnulerRecu, onRefund, pending }

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">

      {/* Month header */}
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full px-5 py-4 flex items-center gap-3 hover:bg-gray-50/60 transition-colors text-left"
      >
        <span className="text-gray-400 flex-shrink-0">
          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </span>
        <span className="font-semibold text-gray-900 text-sm">{label}</span>
        <div className="flex items-center gap-2 ml-auto flex-wrap justify-end">
          {deals.length > 0 && (
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-green-50 text-green-700">
              <Zap size={8} />{deals.length} deal{deals.length > 1 ? 's' : ''} · {dollar(dealsCollected)}
            </span>
          )}
          {recs.length > 0 && (
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
              <RefreshCw size={8} />{recs.length} récurrent{recs.length > 1 ? 's' : ''} · {dollar(recsCollected)}
            </span>
          )}
          {snapshotCollected !== undefined ? (
            <>
              <span className="text-sm font-bold text-gray-800 tabular-nums">{dollar(snapshotCollected)}</span>
              <span className="inline-flex items-center gap-0.5 text-xs text-gray-400"><Lock size={10} /> total</span>
            </>
          ) : (
            <>
              <span className="text-sm font-bold text-gray-800 tabular-nums">{dollar(totaux.collected)}</span>
              <span className="text-xs text-gray-400">total</span>
            </>
          )}
        </div>
      </button>

      {open && (
        <div className="border-t border-gray-100">

          {hasBoth ? (
            /* ── Split view: deals then récurrents ── */
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                {TABLE_HEAD}

                {/* Section Nouvelles deals */}
                <tbody>
                  <tr className="bg-green-50 border-b border-green-100">
                    <td colSpan={12} className="px-4 py-2">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-[11px] font-bold text-green-700 uppercase tracking-wide">
                          <Zap size={10} /> Nouvelles deals
                        </span>
                        <span className="text-[11px] font-semibold text-green-700 tabular-nums">
                          {dollar(dealsCollected)} collecté
                          {dealsACollecter > 0 && <span className="text-red-500 ml-2">· {dollar(dealsACollecter)} restant</span>}
                        </span>
                      </div>
                    </td>
                  </tr>
                  {deals.map(e => <EntryRow key={e.id} e={e} {...rowProps} occurrenceId={recurringOccMap[e.id]} />)}
                  <tr className="border-t border-green-100 bg-green-50/40 text-xs font-semibold text-gray-600">
                    <td colSpan={7} className="px-4 py-2 text-gray-400">Sous-total deals</td>
                    <td className="px-4 py-2 text-right tabular-nums">{dollar(dealsMontant)}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-green-700">{dollar(dealsCollected)}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-red-600">{dealsACollecter > 0 ? dollar(dealsACollecter) : '—'}</td>
                    <td colSpan={2} />
                  </tr>
                </tbody>

                {/* Section Récurrents */}
                <tbody>
                  <tr className="bg-blue-50 border-b border-blue-100">
                    <td colSpan={12} className="px-4 py-2">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-[11px] font-bold text-blue-700 uppercase tracking-wide">
                          <RefreshCw size={10} /> Récurrents
                        </span>
                        <span className="text-[11px] font-semibold text-blue-700 tabular-nums">
                          {dollar(recsCollected)} collecté
                        </span>
                      </div>
                    </td>
                  </tr>
                  {recs.map(e => <EntryRow key={e.id} e={e} {...rowProps} occurrenceId={recurringOccMap[e.id]} />)}
                  <tr className="border-t border-blue-100 bg-blue-50/40 text-xs font-semibold text-gray-600">
                    <td colSpan={7} className="px-4 py-2 text-gray-400">Sous-total récurrents</td>
                    <td className="px-4 py-2 text-right tabular-nums">{dollar(recsMontant)}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-blue-700">{dollar(recsCollected)}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-gray-300">—</td>
                    <td colSpan={2} />
                  </tr>
                </tbody>

                <tfoot>
                  <tr className="border-t-2 border-gray-200 bg-gray-50 font-bold text-xs text-gray-700">
                    <td colSpan={7} className="px-4 py-3 text-gray-500 uppercase tracking-wide">Total {label}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{dollar(totaux.montant)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-blue-700">{dollar(totaux.collected)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-red-600">
                      {totaux.aCollecter > 0 ? dollar(totaux.aCollecter) : '—'}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            /* ── Single-type view (no split) ── */
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                {TABLE_HEAD}
                <tbody className="divide-y divide-gray-50">
                  {entries.map(e => <EntryRow key={e.id} e={e} {...rowProps} occurrenceId={recurringOccMap[e.id]} />)}
                </tbody>
                <tfoot>
                  <tr className="border-t border-gray-100 bg-gray-50/50 font-semibold text-gray-700 text-xs">
                    <td colSpan={7} className="px-4 py-3 text-gray-400 uppercase tracking-wide">Total</td>
                    <td className="px-4 py-3 text-right tabular-nums">{dollar(totaux.montant)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-blue-700">{dollar(totaux.collected)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-red-600">
                      {totaux.aCollecter > 0 ? dollar(totaux.aCollecter) : '—'}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

        </div>
      )}
    </div>
  )
}

// ── Stats block (Global / Webi / VSL) ─────────────────────────────

function StatsBlock({
  title, color, icon: Icon, stats,
}: {
  title: string
  color: 'violet' | 'orange' | 'sky'
  icon: React.ComponentType<{ size?: number; className?: string }>
  stats: {
    count: number; revenue: number; collected: number
    aCollecter: number; spot: number; fu: number
  }
}) {
  const tauxCollecte = pct(stats.collected, stats.revenue)

  const borderCls = {
    violet: 'border-t-violet-500',
    orange: 'border-t-orange-500',
    sky:    'border-t-sky-500',
  }[color]

  const iconCls = {
    violet: { bg: 'bg-violet-100', text: 'text-violet-600' },
    orange: { bg: 'bg-orange-100', text: 'text-orange-600' },
    sky:    { bg: 'bg-sky-100',    text: 'text-sky-600'    },
  }[color]

  return (
    <div className={cn('bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden border-t-2', borderCls)}>
      <div className="px-5 py-4 border-b border-gray-50 flex items-center gap-3">
        <div className={cn('p-2 rounded-lg', iconCls.bg)}>
          <Icon size={16} className={iconCls.text} />
        </div>
        <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
      </div>
      <div className="p-5 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-xs text-gray-400">Deals signés</p>
            <p className="text-xl font-bold text-gray-900 tabular-nums">{stats.count}</p>
            <p className="text-xs text-gray-400 mt-0.5">
              <span className="text-amber-600">⚡ {stats.spot}</span> · <span className="text-blue-600">🔄 {stats.fu}</span>
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-400">Revenue total</p>
            <p className="text-xl font-bold text-gray-900 tabular-nums">{dollar(stats.revenue)}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 pt-3 border-t border-gray-50">
          <div>
            <p className="text-xs text-gray-400">Cash collecté</p>
            <p className="text-lg font-bold text-blue-700 tabular-nums">{dollar(stats.collected)}</p>
          </div>
          <div>
            <p className="text-xs text-gray-400">À collecter</p>
            <p className={cn('text-lg font-bold tabular-nums', stats.aCollecter > 0 ? 'text-red-600' : 'text-gray-300')}>
              {dollar(stats.aCollecter)}
            </p>
          </div>
        </div>
        {stats.revenue > 0 && (
          <div className="pt-2">
            <div className="flex justify-between text-xs text-gray-400 mb-1">
              <span>Taux de collecte</span>
              <span className="font-semibold text-gray-700">{tauxCollecte} %</span>
            </div>
            <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
              <div
                className={cn('h-full rounded-full', color === 'orange' ? 'bg-orange-500' : color === 'sky' ? 'bg-sky-500' : 'bg-violet-600')}
                style={{ width: `${Math.min(tauxCollecte, 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Composant principal ───────────────────────────────────────────

export default function CashView({
  entrees, closers, setters, allProfiles, csmMembers, isAdmin, recurringCashIds, recurringOccMap, perfs, csmClients, closerEntries, snapshots, backendDeals, sante, moisInitial, prevision, provenance, payeIds, ignorees, signalements, clotures, objectifsMois, objectifsAnnee,
}: Props) {
  const router    = useRouter()
  const today     = new Date().toISOString().slice(0, 10)
  const yearNow   = new Date().getFullYear()
  const monthNow  = new Date().getMonth()

  const [tab, setTab]               = useState<'sante' | 'entrees' | 'stats' | 'semaine' | 'pjour' | 'hebdo' | 'croissance' | 'total' | 'prevision'>('entrees')
  const [filterStart, setFilterStart] = useState(`${yearNow}-01-01`)
  const [filterEnd, setFilterEnd]     = useState(today)
  const [filterCloserId, setFilterCloserId] = useState('')
  const [filterSetterId, setFilterSetterId] = useState('')
  const [filterSource,  setFilterSource]   = useState<'' | 'webi' | 'vsl'>('')
  const [search, setSearch]           = useState('')
  const [modalEntry, setModalEntry]       = useState<CashEntry | null>(null)
  const [showNouveauDeal, setShowNouveauDeal] = useState(false)
  const [showImport, setShowImport]       = useState(false)
  const [pending, startTransition]    = useTransition()

  const [refundTarget, setRefundTarget]   = useState<CashEntry | null>(null)
  const [refundMontant, setRefundMontant] = useState('')
  const [refundCategorie, setRefundCategorie] = useState('')
  const [refundRaison, setRefundRaison]   = useState('')
  const [refundError, setRefundError]     = useState<string | null>(null)
  const [refundPending, startRefundTrans] = useTransition()

  function handleRefundOpen(e: CashEntry) { setRefundTarget(e); setRefundMontant(''); setRefundCategorie(''); setRefundRaison(''); setRefundError(null) }
  function handleRefundClose() { setRefundTarget(null); setRefundMontant(''); setRefundError(null) }
  function handleRefundConfirm(ev: React.FormEvent) {
    ev.preventDefault()
    if (!refundTarget) return
    const montant = parseFloat(refundMontant.replace(',', '.'))
    if (!montant || montant <= 0 || !refundCategorie) return
    setRefundError(null)
    startRefundTrans(async () => {
      try {
        await marquerRemboursementDepuisCash(refundTarget.id, montant, refundCategorie, refundRaison)
        handleRefundClose()
        router.refresh()
      } catch (err: unknown) {
        setRefundError(err instanceof Error ? err.message : 'Erreur inconnue')
      }
    })
  }

  const recurringIds = useMemo(() => new Set(recurringCashIds), [recurringCashIds])
  const frontDealIds = useMemo(
    () => new Set(entrees.filter(e => getSourceType(e, recurringIds) === 'deal').map(e => e.id)),
    [entrees, recurringIds],
  )

  const profileMap = useMemo(
    () => new Map(allProfiles.map(p => [p.id, p.full_name ?? 'Inconnu'])),
    [allProfiles],
  )

  const csmByEntryId = useMemo(() => {
    const csmProfileMap = new Map(csmMembers.map(m => [m.id, m.full_name ?? '?']))
    const map = new Map<string, string>()
    for (const c of csmClients) {
      if (c.cash_entry_id && c.csm_id) {
        map.set(c.cash_entry_id, csmProfileMap.get(c.csm_id) ?? '?')
      }
    }
    // Fallback: use cash_entries.csm_id directly for entries without a csm_clients record
    for (const e of entrees) {
      if (!map.has(e.id) && e.csm_id) {
        map.set(e.id, csmProfileMap.get(e.csm_id) ?? '?')
      }
    }
    return map
  }, [csmClients, csmMembers, entrees])

  const snapshotMap = useMemo(
    () => new Map(snapshots.map(s => [s.month_key, s.collected])),
    [snapshots],
  )

  // ── Period filter presets ─────────────────────────────────────
  const firstOfMonth = `${yearNow}-${String(monthNow + 1).padStart(2, '0')}-01`
  const PRESETS = [
    { label: 'Ce mois',     start: firstOfMonth,                    end: today },
    { label: '3 mois',      start: addMonths(today, -3).slice(0,7) + '-01', end: today },
    { label: 'Cette année', start: `${yearNow}-01-01`,              end: today },
    { label: 'An dernier',  start: `${yearNow - 1}-01-01`,          end: `${yearNow - 1}-12-31` },
    { label: 'Tout',        start: '2020-01-01',                    end: today },
  ]

  // ── Filtered entries ──────────────────────────────────────────
  const filtrees = useMemo(() => {
    const q = search.trim().toLowerCase()
    return entrees.filter(e => {
      if (e.entry_date < filterStart || e.entry_date > filterEnd) return false
      if (filterCloserId && e.closed_by !== filterCloserId) return false
      if (filterSetterId && e.set_by    !== filterSetterId) return false
      if (filterSource && e.source_type !== filterSource) return false
      if (!q) return true
      const closerName = e.closed_by ? (profileMap.get(e.closed_by) ?? '').toLowerCase() : ''
      const setterName = e.set_by    ? (profileMap.get(e.set_by)    ?? '').toLowerCase() : ''
      return (
        (e.client_name ?? '').toLowerCase().includes(q) ||
        closerName.includes(q) ||
        setterName.includes(q) ||
        (e.notes ?? '').toLowerCase().includes(q)
      )
    })
  }, [entrees, filterStart, filterEnd, filterCloserId, filterSetterId, filterSource, search, profileMap])

  // ── KPIs on filtered data ─────────────────────────────────────
  const totaux = useMemo(() => ({
    montant:    filtrees.filter(e => !e.is_refunded).reduce((s, e) => s + (e.montant_courant ?? 0), 0),
    collected:  filtrees.filter(e => !e.is_refunded).reduce((s, e) => s + (e.collected       ?? 0), 0),
    aCollecter: filtrees.filter(e => !e.is_refunded).reduce((s, e) => s + (e.a_collecter     ?? 0), 0),
  }), [filtrees])

  const nDealsTotal = useMemo(
    () => filtrees.filter(e => getSourceType(e, recurringIds) === 'deal').length,
    [filtrees, recurringIds],
  )
  const nRecTotal = useMemo(
    () => filtrees.filter(e => getSourceType(e, recurringIds) === 'recurrent').length,
    [filtrees, recurringIds],
  )

  const pctCollecte = totaux.montant > 0
    ? Math.round((totaux.collected / totaux.montant) * 100)
    : 0

  // ── Grouped by month for entrees tab ─────────────────────────
  const grouped = useMemo(() => {
    const map = new Map<string, CashEntry[]>()
    for (const e of filtrees) {
      const key = e.month && e.year
        ? `${e.year}-${String(e.month).padStart(2, '0')}`
        : 'autre'
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(e)
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]))
  }, [filtrees])

  // ── Deals vs récurrents split ─────────────────────────────────
  const splitStats = useMemo(() => {
    const deals = filtrees.filter(e => getSourceType(e, recurringIds) === 'deal')
    const recs   = filtrees.filter(e => getSourceType(e, recurringIds) === 'recurrent')
    return {
      deals: {
        count:     deals.length,
        collected: deals.reduce((s, e) => s + (e.collected ?? 0), 0),
        montant:   deals.reduce((s, e) => s + (e.montant_courant ?? 0), 0),
        aCollecter: deals.reduce((s, e) => s + (e.a_collecter ?? 0), 0),
      },
      recs: {
        count:     recs.length,
        collected: recs.reduce((s, e) => s + (e.collected ?? 0), 0),
        montant:   recs.reduce((s, e) => s + (e.montant_courant ?? 0), 0),
      },
    }
  }, [filtrees, recurringIds])

  // ── Stats by source ───────────────────────────────────────────
  const statsBySource = useMemo(() => {
    function compute(rows: CashEntry[]) {
      const deals = rows.filter(e => getSourceType(e, recurringIds) === 'deal')
      return {
        count:      deals.length,
        revenue:    deals.reduce((s, e) => s + (e.montant_courant ?? 0), 0),
        collected:  deals.reduce((s, e) => s + (e.collected       ?? 0), 0),
        aCollecter: deals.reduce((s, e) => s + (e.a_collecter     ?? 0), 0),
        spot:       deals.filter(e => e.close_type === 'on_the_spot').length,
        fu:         deals.filter(e => e.close_type === 'follow_up').length,
      }
    }
    return {
      global: compute(filtrees),
      webi:   compute(filtrees.filter(e => e.source_type === 'webi')),
      vsl:    compute(filtrees.filter(e => e.source_type === 'vsl')),
    }
  }, [filtrees, recurringIds])

  // ── Monthly trend for stats tab chart ────────────────────────
  const trendData = useMemo(() => {
    const map = new Map<string, { webi: number; vsl: number; autre: number }>()
    for (const e of filtrees) {
      if (getSourceType(e, recurringIds) !== 'deal') continue
      const [y, m] = e.entry_date.split('-').map(Number)
      const key = `${y}-${String(m).padStart(2, '0')}`
      const cur = map.get(key) ?? { webi: 0, vsl: 0, autre: 0 }
      if (e.source_type === 'webi')      cur.webi  += e.collected ?? 0
      else if (e.source_type === 'vsl')  cur.vsl   += e.collected ?? 0
      else                               cur.autre += e.collected ?? 0
      map.set(key, cur)
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, v]) => {
        const mIdx = parseInt(key.split('-')[1]) - 1
        const yr   = key.split('-')[0]
        return { mois: `${MOIS_COURT[mIdx]} ${yr.slice(2)}`, ...v }
      })
  }, [filtrees, recurringIds])

  // ── CSM business stats (all time, not period-filtered) ────────
  const csmTotal = csmClients.length
  const csmPct   = (n: number) => csmTotal > 0 ? Math.round(n / csmTotal * 100) : 0
  // Normalize: lowercase + spaces→hyphens so "3 VERS", "3-VERS", "3-vers" all match
  const normPay  = (pt: string | null) => pt?.trim().toLowerCase().replace(/\s+/g, '-') ?? ''
  const csmRefund      = csmClients.filter(c => c.status === 'refund').length
  const csmPif         = csmClients.filter(c => normPay(c.payment_type) === 'pif').length
  const csm2v          = csmClients.filter(c => normPay(c.payment_type) === '2-vers').length
  const csm3v          = csmClients.filter(c => normPay(c.payment_type) === '3-vers').length
  const csmFinancement = csmClients.filter(c => normPay(c.payment_type).startsWith('fin')).length

  // ── Closer breakdown for stats tab ────────────────────────────
  const closerStats = useMemo(() => {
    const map = new Map<string, { name: string; webi: number; vsl: number; autre: number; total: number }>()
    for (const e of filtrees) {
      if (getSourceType(e, recurringIds) !== 'deal') continue
      if (!e.closed_by) continue
      const name = profileMap.get(e.closed_by) ?? 'Inconnu'
      const cur = map.get(e.closed_by) ?? { name, webi: 0, vsl: 0, autre: 0, total: 0 }
      const v = e.collected ?? 0
      if (e.source_type === 'webi')     cur.webi  += v
      else if (e.source_type === 'vsl') cur.vsl   += v
      else                              cur.autre += v
      cur.total += v
      map.set(e.closed_by, cur)
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total)
  }, [filtrees, recurringIds, profileMap])

  // ── Refund stats ──────────────────────────────────────────────
  const refundStats = useMemo(() => {
    const allDeals = filtrees.filter(e => {
      if (getSourceType(e, recurringIds) !== 'deal') return false
      if (!e.month || !e.year) return false
      const key = `${e.year}-${String(e.month).padStart(2, '0')}`
      return key >= '2026-08'
    })
    const refunded = allDeals.filter(e => e.is_refunded)
    const totalCount  = allDeals.length
    const refundCount = refunded.length
    const refundAmount = refunded.reduce((s, e) => s + (e.collected ?? 0), 0)
    const totalAmount  = allDeals.reduce((s, e) => s + (e.collected ?? 0), 0)

    const monthMap = new Map<string, { count: number; refundCount: number; amount: number; refundAmount: number }>()
    for (const e of allDeals) {
      const key = e.month && e.year
        ? `${e.year}-${String(e.month).padStart(2, '0')}`
        : 'autre'
      const cur = monthMap.get(key) ?? { count: 0, refundCount: 0, amount: 0, refundAmount: 0 }
      cur.count++
      cur.amount += e.collected ?? 0
      if (e.is_refunded) { cur.refundCount++; cur.refundAmount += e.collected ?? 0 }
      monthMap.set(key, cur)
    }
    const byMonth = Array.from(monthMap.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([key, v]) => {
        const parts = key.split('-').map(Number)
        const label = key === 'autre' ? 'Autre' : `${MOIS_FR[parts[1] - 1]} ${parts[0]}`
        return { label, ...v }
      })

    // Timing stats: days between entry_date and refunded_at
    function daysBetween(d1: string, d2: string) {
      return Math.round((new Date(d2).getTime() - new Date(d1).getTime()) / 86400000)
    }
    const refundedWithDate = refunded.filter(e => e.refunded_at && e.entry_date)
    const total     = refundedWithDate.length
    const within10  = refundedWithDate.filter(e => daysBetween(e.entry_date, e.refunded_at!) <= 10)
    const within30  = refundedWithDate.filter(e => daysBetween(e.entry_date, e.refunded_at!) <= 30)
    const d11to30   = within30.length - within10.length
    const d31plus   = total - within30.length

    return {
      totalCount, refundCount, refundAmount, totalAmount,
      refundPctCount:  totalCount  > 0 ? refundCount  / totalCount  * 100 : 0,
      refundPctAmount: totalAmount > 0 ? refundAmount / totalAmount * 100 : 0,
      byMonth,
      timing: {
        total,
        within10Count:  within10.length,
        d11to30Count:   d11to30,
        d31plusCount:   d31plus,
        within10Pct: total > 0 ? within10.length / total * 100 : 0,
        d11to30Pct:  total > 0 ? d11to30         / total * 100 : 0,
        d31plusPct:  total > 0 ? d31plus          / total * 100 : 0,
      },
    }
  }, [filtrees, recurringIds])

  function handleDelete(id: string) {
    if (!confirm('Supprimer cette entrée cash ?')) return
    startTransition(async () => { await supprimerCash(id) })
  }

  function handleAnnulerRecu(occId: string) {
    startTransition(async () => { await annulerRecu(occId) })
  }

  // ── Deals par jour de semaine × mois ─────────────────────────
  const DAY_ROWS = [
    { label: 'Lundi',     days: [1] },
    { label: 'Mardi',     days: [2] },
    { label: 'Mercredi',  days: [3] },
    { label: 'Jeudi',     days: [4] },
    { label: 'Vendredi',  days: [5] },
    { label: 'Weekend',   days: [0, 6] },
  ]

  const dealsParJour = useMemo(() => {
    const deals = filtrees.filter(e => !recurringIds.has(e.id))
    const monthSet = new Set<string>()
    deals.forEach(e => monthSet.add(e.entry_date.slice(0, 7)))
    const months = Array.from(monthSet).sort()
    // counts[month][dow] = nb deals
    const counts: Record<string, Record<number, number>> = {}
    months.forEach(m => { counts[m] = {} })
    deals.forEach(e => {
      const m   = e.entry_date.slice(0, 7)
      const dow = new Date(e.entry_date + 'T12:00').getDay()
      counts[m][dow] = (counts[m][dow] ?? 0) + 1
    })
    return { months, counts }
  }, [filtrees, recurringIds])

  // ── Weekly business stats (Par semaine tab) ───────────────────
  const weeklyStats = useMemo(() => {
    function isoWeekInfo(dateStr: string) {
      const d = new Date(dateStr + 'T00:00')
      const day = d.getDay() || 7 // Mon=1 … Sun=7
      // Thursday of the same week → determines ISO year
      const thu = new Date(d)
      thu.setDate(d.getDate() + 4 - day)
      const isoYear = thu.getFullYear()
      const jan4 = new Date(isoYear, 0, 4)
      const week = Math.round(((thu.getTime() - jan4.getTime()) / 86400000 + (jan4.getDay() || 7) - 1) / 7) + 1
      // Monday and Sunday of this week
      const mon = new Date(d)
      mon.setDate(d.getDate() - day + 1)
      const sun = new Date(mon)
      sun.setDate(mon.getDate() + 6)
      return { isoYear, week, weekStart: mon.toISOString().slice(0, 10), weekEnd: sun.toISOString().slice(0, 10) }
    }

    const map = new Map<string, {
      isoYear: number; week: number; weekStart: string; weekEnd: string
      nDeals: number; revenueDeal: number; cashDeal: number; cashRec: number
    }>()

    for (const e of filtrees) {
      const { isoYear, week, weekStart, weekEnd } = isoWeekInfo(e.entry_date)
      const key = `${isoYear}-${String(week).padStart(2, '0')}`
      const src = getSourceType(e, recurringIds)
      const cur = map.get(key) ?? { isoYear, week, weekStart, weekEnd, nDeals: 0, revenueDeal: 0, cashDeal: 0, cashRec: 0 }
      if (src === 'deal') {
        cur.nDeals++
        cur.revenueDeal += e.montant_courant ?? 0
        cur.cashDeal    += e.collected       ?? 0
      } else {
        cur.cashRec += e.collected ?? 0
      }
      map.set(key, cur)
    }

    // Build closing rate map from closer_entries (pitches + closes per ISO week)
    const perfByWeek = new Map<string, { pitches: number; closes: number }>()
    for (const e of closerEntries) {
      const { isoYear, week } = isoWeekInfo(e.entry_date)
      const key = `${isoYear}-${String(week).padStart(2, '0')}`
      const cur = perfByWeek.get(key) ?? { pitches: 0, closes: 0 }
      cur.pitches += e.pitch_calls ?? 0
      cur.closes  += e.closes      ?? 0
      perfByWeek.set(key, cur)
    }

    return Array.from(map.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([key, v]) => {
        const perf = perfByWeek.get(key)
        const closingRate = perf && perf.pitches > 0 ? perf.closes / perf.pitches : null
        return { ...v, closingRate, perfClosed: perf?.closes ?? null, perfShowed: perf?.pitches ?? null }
      })
  }, [filtrees, recurringIds, closerEntries])

  const momData = useMemo(() => {
    const groupedKeys = new Set(grouped.map(([k]) => k))
    const filterStartMonth = filterStart.slice(0, 7)
    const filterEndMonth   = filterEnd.slice(0, 7)

    // Months with entries
    const fromEntries = grouped.map(([key, entries]) => {
      const liveCollected = entries.filter(e => !e.is_refunded).reduce((s, e) => s + (e.collected ?? 0), 0)
      const collected = snapshotMap.get(key) ?? liveCollected
      const [year, month] = key.split('-').map(Number)
      return { key, label: `${MOIS_COURT[month - 1]} ${year}`, collected }
    })

    // Snapshot-only months within filter range
    const fromSnapshots = [...snapshotMap.entries()]
      .filter(([k]) => k >= filterStartMonth && k <= filterEndMonth && !groupedKeys.has(k))
      .map(([key, collected]) => {
        const [year, month] = key.split('-').map(Number)
        return { key, label: `${MOIS_COURT[month - 1]} ${year}`, collected }
      })

    const sorted = [...fromEntries, ...fromSnapshots].sort((a, b) => a.key.localeCompare(b.key))
    return sorted.map((m, i) => {
      const prev = sorted[i - 1]
      const growth = prev !== undefined ? m.collected - prev.collected : null
      const growthPct = prev && prev.collected > 0
        ? ((m.collected - prev.collected) / prev.collected) * 100
        : null
      return { ...m, growth, growthPct }
    })
  }, [grouped, snapshotMap, filterStart, filterEnd])

  // Cash collecté affiché : sans filtre de personne ou de source, c'est la somme des mois tels qu'affichés
  // (les mois verrouillés comptent pour leur montant figé), donc le vrai total de la période.
  const sansFiltre = !filterCloserId && !filterSetterId && !filterSource && !search.trim()
  const cashKpi = useMemo(() => {
    if (!sansFiltre) return { total: totaux.collected, verrouille: 0 }
    const total = momData.reduce((s, m) => s + m.collected, 0)
    const verrouille = momData.filter(m => snapshotMap.has(m.key)).reduce((s, m) => s + m.collected, 0)
    return { total, verrouille }
  }, [sansFiltre, momData, snapshotMap, totaux.collected])

  const wowData = useMemo(() => {
    const sorted = [...weeklyStats].reverse()
    return sorted.map((w, i) => {
      const total = w.cashDeal + w.cashRec
      const prev = sorted[i - 1]
      const prevTotal = prev !== undefined ? prev.cashDeal + prev.cashRec : null
      const growth = prevTotal !== null ? total - prevTotal : null
      const growthPct = prevTotal && prevTotal > 0
        ? ((total - prevTotal) / prevTotal) * 100
        : null
      return { ...w, total, growth, growthPct, label: `S${w.week}` }
    })
  }, [weeklyStats])

  const tabCls = (t: typeof tab) => cn(
    'px-4 py-2 text-sm font-medium rounded-lg transition-colors',
    tab === t ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500 hover:text-gray-700',
  )

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">

      {/* En-tête */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Cash / Stats</h1>
          <p className="text-sm text-gray-500 mt-0.5">Suivi des encaissements et statistiques business</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowImport(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-sm font-medium rounded-lg transition-colors"
          >
            <Upload size={14} />
            Importer CSV
          </button>
          <button
            onClick={() => setShowNouveauDeal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-lg transition-colors"
          >
            <Plus size={15} />
            Ajouter
          </button>
        </div>
      </div>

      {/* Onglets : Vue d'ensemble, Transactions, Publicité */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1 bg-gray-100 rounded-xl p-1 w-fit">
          <button className={cn('px-4 py-2 text-sm font-medium rounded-lg transition-colors', ['sante', 'total', 'croissance', 'stats', 'semaine', 'pjour', 'prevision'].includes(tab) ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500 hover:text-gray-700')} onClick={() => setTab('sante')}>Vue d&apos;ensemble</button>
          <button className={tabCls('entrees')} onClick={() => setTab('entrees')}>Transactions</button>
          <button className={tabCls('hebdo')} onClick={() => setTab('hebdo')}>Publicité</button>
        </div>
        {['sante', 'total', 'croissance', 'stats', 'semaine', 'pjour', 'prevision'].includes(tab) && (
          <div className="flex items-center gap-1 rounded-full bg-gray-100/70 p-1">
            {([['sante', 'Santé'], ['prevision', 'Prévision'], ['total', 'Total'], ['croissance', 'Croissance'], ['stats', 'Équipe'], ['semaine', 'Par semaine'], ['pjour', 'Par jour']] as const).map(([t, l]) => (
              <button key={t} onClick={() => setTab(t)} className={cn('rounded-full px-3 py-1 text-[12.5px] font-medium transition', tab === t ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>{l}</button>
            ))}
          </div>
        )}
      </div>

      {/* Period filter + KPIs — entrées + semaine tabs only */}
      {(tab === 'entrees' || tab === 'stats' || tab === 'semaine' || tab === 'croissance' || tab === 'total') && <><div className="flex items-center gap-2 flex-wrap">
        {PRESETS.map(p => {
          const active = filterStart === p.start && filterEnd === p.end
          return (
            <button
              key={p.label}
              onClick={() => { setFilterStart(p.start); setFilterEnd(p.end) }}
              className={cn(
                'px-3 py-1.5 text-xs font-medium rounded-lg transition-colors',
                active ? 'bg-violet-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200',
              )}
            >
              {p.label}
            </button>
          )
        })}
        <div className="flex items-center gap-1.5 ml-1">
          <input
            type="date" value={filterStart}
            onChange={e => setFilterStart(e.target.value)}
            className="px-2 py-1.5 text-xs rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
          <span className="text-gray-400 text-xs">→</span>
          <input
            type="date" value={filterEnd}
            onChange={e => setFilterEnd(e.target.value)}
            className="px-2 py-1.5 text-xs rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
        </div>
        {tab !== 'total' && <>
        <select
          value={filterCloserId}
          onChange={e => setFilterCloserId(e.target.value)}
          className="px-2 py-1.5 text-xs rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-violet-500 text-gray-700"
        >
          <option value="">Tous les closers</option>
          {closers.map(c => (
            <option key={c.id} value={c.id}>{c.full_name ?? c.id}</option>
          ))}
        </select>

        <select
          value={filterSetterId}
          onChange={e => setFilterSetterId(e.target.value)}
          className="px-2 py-1.5 text-xs rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-violet-500 text-gray-700"
        >
          <option value="">Tous les setters</option>
          {setters.map(s => (
            <option key={s.id} value={s.id}>{s.full_name ?? s.id}</option>
          ))}
        </select>

        <div className="flex items-center gap-1">
          {([
            { val: '' as const,     label: 'Toutes sources' },
            { val: 'webi' as const, label: 'Webi' },
            { val: 'vsl' as const,  label: 'VSL'  },
          ]).map(({ val, label }) => (
            <button
              key={val || 'all'}
              onClick={() => setFilterSource(val)}
              className={cn(
                'px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors',
                filterSource === val
                  ? val === 'webi' ? 'bg-orange-500 text-white'
                  : val === 'vsl'  ? 'bg-sky-500 text-white'
                  : 'bg-gray-700 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200',
              )}
            >
              {val === 'webi' && <Monitor size={10} className="inline mr-1" />}
              {val === 'vsl'  && <Film    size={10} className="inline mr-1" />}
              {label}
            </button>
          ))}
        </div>

        <div className="relative ml-auto">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Rechercher…"
            className="pl-7 pr-7 py-1.5 text-xs rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-violet-500 w-44"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-300 hover:text-gray-500">
              <X size={12} />
            </button>
          )}
        </div>
        {(filtrees.length !== entrees.length) && (
          <span className="text-xs text-gray-400">{filtrees.length} / {entrees.length} entrées</span>
        )}
        </>}
      </div>

      {/* KPI annuels — masqués sur l'onglet Stats (a ses propres blocs) */}
      {tab !== 'stats' && tab !== 'total' && tab !== 'entrees' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <KpiCard
            title="Cash collecté"
            value={dollar(cashKpi.total)}
            icon={Wallet}
            color="blue"
            subtitle={cashKpi.verrouille > 0 ? `dont ${dollar(cashKpi.verrouille)} des mois verrouillés` : `${filtrees.length} transactions`}
          />
          <KpiCard
            title="Revenue total"
            value={dollar(totaux.montant)}
            icon={DollarSign}
            color="green"
            subtitle={`${pctCollecte} % encaissé`}
          />
          <KpiCard
            title="À collecter"
            value={dollar(totaux.aCollecter)}
            icon={TrendingDown}
            color="red"
            subtitle="Solde en attente"
          />
          <KpiCard
            title="Transactions"
            value={String(nDealsTotal + nRecTotal)}
            icon={BarChart3}
            color="violet"
            subtitle={`${nDealsTotal} deals · ${nRecTotal} récurrents`}
          />
        </div>
      )}</>}

      {/* ── Tab Total (front + backend) ─────────────────────────── */}
      {tab === 'sante' && <SanteSection sante={sante} />}
      {tab === 'prevision' && <PrevisionView p={prevision} isAdmin={isAdmin} />}

      {tab === 'total' && (
        <TotalSection
          front={entrees}
          backend={backendDeals}
          start={filterStart}
          end={filterEnd}
          frontDealCount={entrees.filter(e =>
            !e.is_refunded && e.entry_date >= filterStart && e.entry_date <= filterEnd &&
            getSourceType(e, recurringIds) === 'deal').length}
          frontDealIds={frontDealIds}
        />
      )}

      {/* ── Tab Entrées ─────────────────────────────────────────── */}
      {tab === 'entrees' && (
        <Transactions
          key={moisInitial ?? 'tout'}
          entrees={filtrees}
          toutes={entrees}
          recurringIds={recurringIds}
          profileMap={profileMap}
          provenance={provenance}
          payeIds={payeIds}
          ignorees={ignorees}
          signalements={signalements}
          clotures={clotures}
          snapshots={snapshotMap}
          objectifsMois={objectifsMois}
          objectifsAnnee={objectifsAnnee}
          occurrences={recurringOccMap}
          isAdmin={isAdmin}
          filtreActif={!sansFiltre}
          moisFiges={[...snapshotMap.entries()].filter(([k]) => k >= filterStart.slice(0, 7) && k <= filterEnd.slice(0, 7) && !grouped.some(([g]) => g === k)).map(([k, v]) => ({ k, cash: v }))}
          onEdit={id => { const e = entrees.find(x => x.id === id); if (e) setModalEntry(e) }}
          onRefund={id => { const e = entrees.find(x => x.id === id); if (e) handleRefundOpen(e) }}
          onDelete={handleDelete}
          onAnnulerRecu={handleAnnulerRecu}
          sante={sante}
          moisInitial={moisInitial}
        />
      )}

      {/* ── Tab Stats ───────────────────────────────────────────── */}
      {tab === 'stats' && (
        <div className="space-y-6">

          {/* Nouvelles deals vs Récurrents split */}
          <div className="grid grid-cols-2 gap-4">
            {/* Nouvelles deals */}
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden border-t-2 border-t-green-500">
              <div className="px-5 py-4 border-b border-gray-50 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-green-100">
                  <Zap size={16} className="text-green-600" />
                </div>
                <h3 className="text-sm font-semibold text-gray-900">Nouvelles deals</h3>
              </div>
              <div className="p-5 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs text-gray-400">Deals signés</p>
                    <p className="text-2xl font-bold text-gray-900 tabular-nums">{splitStats.deals.count}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400">Revenue total</p>
                    <p className="text-2xl font-bold text-gray-900 tabular-nums">{dollar(splitStats.deals.montant)}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-gray-50">
                  <div>
                    <p className="text-xs text-gray-400">Cash collecté</p>
                    <p className="text-lg font-bold text-blue-700 tabular-nums">{dollar(splitStats.deals.collected)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400">À collecter</p>
                    <p className={cn('text-lg font-bold tabular-nums', splitStats.deals.aCollecter > 0 ? 'text-red-600' : 'text-gray-300')}>
                      {dollar(splitStats.deals.aCollecter)}
                    </p>
                  </div>
                </div>
                {splitStats.deals.montant > 0 && (
                  <div className="pt-2">
                    <div className="flex justify-between text-xs text-gray-400 mb-1">
                      <span>Taux de collecte</span>
                      <span className="font-semibold text-gray-700">{pct(splitStats.deals.collected, splitStats.deals.montant)} %</span>
                    </div>
                    <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                      <div className="h-full rounded-full bg-green-500" style={{ width: `${Math.min(pct(splitStats.deals.collected, splitStats.deals.montant), 100)}%` }} />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Récurrents */}
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden border-t-2 border-t-blue-500">
              <div className="px-5 py-4 border-b border-gray-50 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-blue-100">
                  <RefreshCw size={16} className="text-blue-600" />
                </div>
                <h3 className="text-sm font-semibold text-gray-900">Récurrents</h3>
              </div>
              <div className="p-5 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs text-gray-400">Versements reçus</p>
                    <p className="text-2xl font-bold text-gray-900 tabular-nums">{splitStats.recs.count}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400">Cash collecté</p>
                    <p className="text-2xl font-bold text-gray-900 tabular-nums">{dollar(splitStats.recs.collected)}</p>
                  </div>
                </div>
                {totaux.collected > 0 && (
                  <div className="pt-3 border-t border-gray-50">
                    <div className="flex justify-between text-xs text-gray-400 mb-1">
                      <span>Part du cash total</span>
                      <span className="font-semibold text-gray-700">{pct(splitStats.recs.collected, totaux.collected)} %</span>
                    </div>
                    <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                      <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.min(pct(splitStats.recs.collected, totaux.collected), 100)}%` }} />
                    </div>
                    <p className="text-xs text-gray-400 mt-2">
                      vs <span className="font-semibold text-green-700">{dollar(splitStats.deals.collected)}</span> deals · total{' '}
                      <span className="font-semibold text-gray-700">{dollar(totaux.collected)}</span>
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Source breakdown cards — deals only */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <StatsBlock title="Global"  color="violet" icon={Globe}   stats={statsBySource.global} />
            <StatsBlock title="Webi"    color="orange" icon={Monitor} stats={statsBySource.webi}   />
            <StatsBlock title="VSL"     color="sky"    icon={Film}    stats={statsBySource.vsl}    />
          </div>

          {/* Monthly trend chart */}
          {trendData.length > 0 && (
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-50">
                <h3 className="text-sm font-semibold text-gray-900">Tendance — Cash collecté par source</h3>
                <p className="text-xs text-gray-400 mt-0.5">Deals uniquement (hors récurrents)</p>
              </div>
              <div className="px-4 py-5">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={trendData} barGap={2} barCategoryGap="30%">
                    <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                    <XAxis dataKey="mois" tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={v => v >= 1000 ? `${(v/1000).toFixed(0)}k` : String(v)} tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(v) => typeof v === 'number' ? dollar(v) : String(v ?? '')}
                      contentStyle={{ borderRadius: 8, border: '1px solid #f3f4f6', fontSize: 12 }}
                      cursor={{ fill: '#f9fafb' }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} formatter={v => <span className="text-gray-500">{v}</span>} />
                    <Bar dataKey="webi"  name="Webi"  stackId="a" fill="#f97316" radius={[0,0,0,0]} maxBarSize={48} />
                    <Bar dataKey="vsl"   name="VSL"   stackId="a" fill="#0ea5e9" radius={[0,0,0,0]} maxBarSize={48} />
                    <Bar dataKey="autre" name="Autre" stackId="a" fill="#d1d5db" radius={[4,4,0,0]} maxBarSize={48} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* CSM business stats */}
          {csmTotal > 0 && (
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-50">
                <h3 className="text-sm font-semibold text-gray-900">Statistiques entreprise</h3>
                <p className="text-xs text-gray-400 mt-0.5">{csmTotal} clientes au total (toutes périodes)</p>
              </div>
              <div className="p-4 grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className={cn('rounded-lg p-3 text-center', csmRefund > 0 ? 'bg-red-50' : 'bg-gray-50')}>
                  <p className={cn('text-2xl font-bold tabular-nums', csmRefund > 0 ? 'text-red-600' : 'text-gray-300')}>
                    {csmPct(csmRefund)}%
                  </p>
                  <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mt-0.5">Remboursements</p>
                  <p className="text-[10px] text-gray-400">{csmRefund} deal{csmRefund !== 1 ? 's' : ''}</p>
                </div>
                <div className="bg-violet-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold tabular-nums text-violet-700">{csmPct(csmPif)}%</p>
                  <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mt-0.5">PIF</p>
                  <p className="text-[10px] text-gray-400">{csmPif} cliente{csmPif !== 1 ? 's' : ''}</p>
                </div>
                <div className="bg-blue-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold tabular-nums text-blue-700">{csmPct(csm2v)}%</p>
                  <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mt-0.5">2 Versements</p>
                  <p className="text-[10px] text-gray-400">{csm2v} cliente{csm2v !== 1 ? 's' : ''}</p>
                </div>
                <div className="bg-indigo-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold tabular-nums text-indigo-700">{csmPct(csm3v)}%</p>
                  <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mt-0.5">3 Versements</p>
                  <p className="text-[10px] text-gray-400">{csm3v} cliente{csm3v !== 1 ? 's' : ''}</p>
                </div>
                <div className="bg-emerald-50 rounded-lg p-3 text-center">
                  <p className="text-2xl font-bold tabular-nums text-emerald-700">{csmPct(csmFinancement)}%</p>
                  <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mt-0.5">Financement</p>
                  <p className="text-[10px] text-gray-400">{csmFinancement} cliente{csmFinancement !== 1 ? 's' : ''}</p>
                </div>
              </div>
            </div>
          )}

          {/* Refund stats */}
          {refundStats.totalCount > 0 && (
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-50 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-red-50">
                  <RotateCcw size={16} className="text-red-500" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">Remboursements</h3>
                  <p className="text-xs text-gray-400 mt-0.5">Deals uniquement · depuis août 2026</p>
                </div>
                <div className="ml-auto flex items-center gap-4">
                  <div className="text-right">
                    <p className="text-xs text-gray-400">Global — par nombre</p>
                    <p className={cn('text-lg font-bold tabular-nums', refundStats.refundCount > 0 ? 'text-red-600' : 'text-gray-300')}>
                      {refundStats.refundPctCount.toFixed(1)} %
                    </p>
                    <p className="text-xs text-gray-400">{refundStats.refundCount} / {refundStats.totalCount} deals</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-gray-400">Global — par cash collecté</p>
                    <p className={cn('text-lg font-bold tabular-nums', refundStats.refundCount > 0 ? 'text-red-600' : 'text-gray-300')}>
                      {refundStats.refundPctAmount.toFixed(1)} %
                    </p>
                    <p className="text-xs text-gray-400">{dollar(refundStats.refundAmount)} / {dollar(refundStats.totalAmount)}</p>
                  </div>
                </div>
              </div>
              {refundStats.timing.total > 0 && (
                <div className="px-5 py-4 border-b border-gray-50 bg-red-50/40">
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">
                    Délai avant remboursement <span className="font-normal normal-case text-gray-400">— % sur {refundStats.timing.total} remboursements</span>
                  </p>
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <p className="text-xs text-gray-400 mb-1">≤ 10 jours</p>
                      <p className="text-xl font-bold text-emerald-600 tabular-nums">{refundStats.timing.within10Pct.toFixed(1)}%</p>
                      <p className="text-xs text-gray-400">{refundStats.timing.within10Count} remboursements</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-400 mb-1">11 – 30 jours</p>
                      <p className="text-xl font-bold text-orange-500 tabular-nums">{refundStats.timing.d11to30Pct.toFixed(1)}%</p>
                      <p className="text-xs text-gray-400">{refundStats.timing.d11to30Count} remboursements</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-400 mb-1">31 jours +</p>
                      <p className="text-xl font-bold text-red-600 tabular-nums">{refundStats.timing.d31plusPct.toFixed(1)}%</p>
                      <p className="text-xs text-gray-400">{refundStats.timing.d31plusCount} remboursements</p>
                    </div>
                  </div>
                </div>
              )}
              {refundStats.byMonth.some(m => m.refundCount > 0) && (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead>
                      <tr className="text-xs font-medium text-gray-400 border-b border-gray-50">
                        <th className="px-5 py-2.5 text-left">Mois</th>
                        <th className="px-5 py-2.5 text-right">Deals</th>
                        <th className="px-5 py-2.5 text-right">Remboursements</th>
                        <th className="px-5 py-2.5 text-right">Cash remboursé</th>
                        <th className="px-5 py-2.5 text-right">% (nb)</th>
                        <th className="px-5 py-2.5 text-right">% (cash)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {refundStats.byMonth.map(m => (
                        <tr key={m.label} className={cn('transition-colors', m.refundCount > 0 ? 'hover:bg-red-50/30' : 'hover:bg-gray-50/50')}>
                          <td className="px-5 py-3 font-medium text-gray-800">{m.label}</td>
                          <td className="px-5 py-3 text-right tabular-nums text-gray-500">{m.count}</td>
                          <td className="px-5 py-3 text-right tabular-nums">
                            {m.refundCount > 0
                              ? <span className="font-semibold text-red-600">{m.refundCount}</span>
                              : <span className="text-gray-200">—</span>}
                          </td>
                          <td className="px-5 py-3 text-right tabular-nums">
                            {m.refundCount > 0
                              ? <span className="font-semibold text-red-600">{dollar(m.refundAmount)}</span>
                              : <span className="text-gray-200">—</span>}
                          </td>
                          <td className="px-5 py-3 text-right tabular-nums">
                            {m.refundCount > 0
                              ? <span className="font-semibold text-red-500">{(m.refundCount / m.count * 100).toFixed(1)}%</span>
                              : <span className="text-gray-200">—</span>}
                          </td>
                          <td className="px-5 py-3 text-right tabular-nums">
                            {m.refundCount > 0
                              ? <span className="font-semibold text-red-500">{(m.refundAmount / m.amount * 100).toFixed(1)}%</span>
                              : <span className="text-gray-200">—</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Closer breakdown */}
          {closerStats.length > 0 && (
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-50">
                <h3 className="text-sm font-semibold text-gray-900">Par closer — Cash collecté</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="text-xs font-medium text-gray-400 border-b border-gray-50">
                      <th className="px-5 py-2.5 text-left">Closer</th>
                      <th className="px-5 py-2.5 text-right">
                        <span className="inline-flex items-center gap-1"><Monitor size={10} className="text-orange-500" />Webi</span>
                      </th>
                      <th className="px-5 py-2.5 text-right">
                        <span className="inline-flex items-center gap-1"><Film size={10} className="text-sky-500" />VSL</span>
                      </th>
                      <th className="px-5 py-2.5 text-right">Autre</th>
                      <th className="px-5 py-2.5 text-right font-semibold text-gray-500">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {closerStats.map((c, i) => (
                      <tr key={`${c.name}-${i}`} className="hover:bg-gray-50/50 transition-colors">
                        <td className="px-5 py-3 font-medium text-gray-800">{c.name}</td>
                        <td className="px-5 py-3 text-right tabular-nums text-orange-600">{c.webi > 0 ? dollar(c.webi) : <span className="text-gray-200">—</span>}</td>
                        <td className="px-5 py-3 text-right tabular-nums text-sky-600">{c.vsl > 0 ? dollar(c.vsl) : <span className="text-gray-200">—</span>}</td>
                        <td className="px-5 py-3 text-right tabular-nums text-gray-500">{c.autre > 0 ? dollar(c.autre) : <span className="text-gray-200">—</span>}</td>
                        <td className="px-5 py-3 text-right tabular-nums font-semibold text-gray-900">{dollar(c.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-gray-100 bg-gray-50/50 text-xs font-semibold text-gray-700">
                      <td className="px-5 py-3 text-gray-400 uppercase tracking-wide">Total</td>
                      <td className="px-5 py-3 text-right tabular-nums text-orange-600">{dollar(statsBySource.webi.collected)}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-sky-600">{dollar(statsBySource.vsl.collected)}</td>
                      <td className="px-5 py-3 text-right tabular-nums text-gray-500">
                        {dollar(statsBySource.global.collected - statsBySource.webi.collected - statsBySource.vsl.collected)}
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums text-gray-900">{dollar(statsBySource.global.collected)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

        </div>
      )}

      {/* ── Tab Par semaine ─────────────────────────────────────── */}
      {tab === 'semaine' && (() => {
        const totW = weeklyStats.reduce((s, w) => ({
          nDeals:      s.nDeals      + w.nDeals,
          revenueDeal: s.revenueDeal + w.revenueDeal,
          cashDeal:    s.cashDeal    + w.cashDeal,
          cashRec:     s.cashRec     + w.cashRec,
        }), { nDeals: 0, revenueDeal: 0, cashDeal: 0, cashRec: 0 })

        function fmtWeek(weekStart: string, weekEnd: string) {
          const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }
          const s = new Date(weekStart + 'T00:00').toLocaleDateString('fr-FR', opts)
          const e = new Date(weekEnd   + 'T00:00').toLocaleDateString('fr-FR', opts)
          return `${s} – ${e}`
        }

        const chartData = [...weeklyStats].reverse().map(w => ({
          label:    `S${w.week}`,
          Deals:    Math.round(w.cashDeal),
          Récurrents: Math.round(w.cashRec),
        }))

        return (
          <div className="space-y-4">
            {/* Mini chart */}
            {chartData.length > 1 && (
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                <h3 className="text-sm font-semibold text-gray-900 mb-4">Cash collecté — semaine par semaine</h3>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={chartData} barGap={2} barCategoryGap="30%">
                    <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={v => v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)} tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(v) => typeof v === 'number' ? dollar(v) : String(v ?? '')}
                      contentStyle={{ borderRadius: 8, border: '1px solid #f3f4f6', fontSize: 12 }}
                      cursor={{ fill: '#f9fafb' }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} formatter={v => <span className="text-gray-500">{v}</span>} />
                    <Bar dataKey="Deals"      stackId="a" fill="#7c3aed" radius={[0,0,0,0]} maxBarSize={48} />
                    <Bar dataKey="Récurrents" stackId="a" fill="#a78bfa" radius={[4,4,0,0]} maxBarSize={48} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {/* Table */}
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
              {weeklyStats.length === 0 ? (
                <p className="text-center py-12 text-sm text-gray-400">Aucune entrée sur cette période</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead>
                      <tr className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide border-b border-gray-100 bg-gray-50">
                        <th className="px-5 py-3 text-left">Semaine</th>
                        <th className="px-5 py-3 text-right">Nb deals</th>
                        <th className="px-5 py-3 text-right">Revenue deals</th>
                        <th className="px-5 py-3 text-right text-violet-500">Cash deals</th>
                        <th className="px-5 py-3 text-right text-gray-400">Cash moy./deal</th>
                        <th className="px-5 py-3 text-right text-emerald-500">% Closing</th>
                        <th className="px-5 py-3 text-right text-blue-500">Cash récurrents</th>
                        <th className="px-5 py-3 text-right font-bold text-gray-500">Cash total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {weeklyStats.map(w => (
                        <tr key={`${w.isoYear}-${w.week}`} className="hover:bg-violet-50/20 transition-colors">
                          <td className="px-5 py-3">
                            <span className="font-semibold text-gray-800">Sem. {w.week}</span>
                            <span className="ml-2 text-xs text-gray-400">{fmtWeek(w.weekStart, w.weekEnd)}</span>
                          </td>
                          <td className="px-5 py-3 text-right tabular-nums font-medium text-gray-700">
                            {w.nDeals}
                          </td>
                          <td className="px-5 py-3 text-right tabular-nums text-gray-600">
                            {dollar(w.revenueDeal)}
                          </td>
                          <td className="px-5 py-3 text-right tabular-nums font-semibold text-violet-700">
                            {w.cashDeal > 0 ? dollar(w.cashDeal) : <span className="text-gray-200">—</span>}
                          </td>
                          <td className="px-5 py-3 text-right tabular-nums text-gray-500">
                            {w.nDeals > 0 ? dollar(Math.round(w.cashDeal / w.nDeals)) : <span className="text-gray-200">—</span>}
                          </td>
                          <td className="px-5 py-3 text-right tabular-nums font-semibold text-emerald-600">
                            {w.closingRate !== null
                              ? <span title={`${w.perfClosed} closes / ${w.perfShowed} pitches`}>{(w.closingRate * 100).toFixed(1)} %</span>
                              : <span className="text-gray-200">—</span>}
                          </td>
                          <td className="px-5 py-3 text-right tabular-nums font-semibold text-blue-600">
                            {w.cashRec > 0 ? dollar(w.cashRec) : <span className="text-gray-200">—</span>}
                          </td>
                          <td className="px-5 py-3 text-right tabular-nums font-bold text-gray-900">
                            {dollar(w.cashDeal + w.cashRec)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-gray-200 bg-gray-50 text-sm font-bold text-gray-700">
                        <td className="px-5 py-3 text-gray-400 uppercase tracking-wide text-xs">Total</td>
                        <td className="px-5 py-3 text-right tabular-nums">{totW.nDeals}</td>
                        <td className="px-5 py-3 text-right tabular-nums text-gray-600">{dollar(totW.revenueDeal)}</td>
                        <td className="px-5 py-3 text-right tabular-nums text-violet-700">{dollar(totW.cashDeal)}</td>
                        <td className="px-5 py-3 text-right tabular-nums text-gray-600">{totW.nDeals > 0 ? dollar(Math.round(totW.cashDeal / totW.nDeals)) : '—'}</td>
                        <td className="px-5 py-3 text-right tabular-nums text-emerald-600">
                          {(() => {
                            const tot = weeklyStats.reduce((s, w) => ({ showed: s.showed + (w.perfShowed ?? 0), closed: s.closed + (w.perfClosed ?? 0) }), { showed: 0, closed: 0 })
                            return tot.showed > 0 ? `${((tot.closed / tot.showed) * 100).toFixed(1)} %` : '—'
                          })()}
                        </td>
                        <td className="px-5 py-3 text-right tabular-nums text-blue-600">{dollar(totW.cashRec)}</td>
                        <td className="px-5 py-3 text-right tabular-nums text-gray-900">{dollar(totW.cashDeal + totW.cashRec)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          </div>
        )
      })()}

      {/* ── Tab Par jour ────────────────────────────────────────── */}
      {tab === 'pjour' && (() => {
        const year = yearNow

        function weekOfYear(dateStr: string): number {
          const d = new Date(dateStr + 'T12:00')
          if (d.getFullYear() !== year) return 0
          const jan1 = new Date(year, 0, 1)
          const dayOfYear = Math.floor((d.getTime() - jan1.getTime()) / 86400000)
          return Math.min(52, Math.max(1, Math.ceil((dayOfYear + 1) / 7)))
        }

        // Build counts[week][dow] — use ALL entries for the year, not just the filtered period
        const counts: Record<number, Record<number, number>> = {}
        for (let w = 1; w <= 52; w++) counts[w] = {}
        const deals = entrees.filter(e => !recurringIds.has(e.id) && e.close_type !== 'recurring')
        deals.forEach(e => {
          const w = weekOfYear(e.entry_date)
          if (!w) return
          const dow = new Date(e.entry_date + 'T12:00').getDay()
          counts[w][dow] = (counts[w][dow] ?? 0) + 1
        })

        const QUARTERS = [
          { label: 'T1', weeks: Array.from({ length: 13 }, (_, i) => i + 1)  },
          { label: 'T2', weeks: Array.from({ length: 13 }, (_, i) => i + 14) },
          { label: 'T3', weeks: Array.from({ length: 13 }, (_, i) => i + 27) },
          { label: 'T4', weeks: Array.from({ length: 13 }, (_, i) => i + 40) },
        ]

        function cellVal(days: number[], w: number) {
          return days.reduce((s, d) => s + (counts[w]?.[d] ?? 0), 0)
        }

        const todayWk = weekOfYear(new Date().toISOString().split('T')[0]) || 52

        // Max for heatmap (only past/current weeks)
        let maxVal = 1
        DAY_ROWS.forEach(row => {
          for (let w = 1; w <= todayWk; w++) {
            const v = cellVal(row.days, w)
            if (v > maxVal) maxVal = v
          }
        })

        function heatCls(v: number) {
          const pct = v / maxVal
          if (pct >= 0.75) return 'bg-violet-600 text-white'
          if (pct >= 0.50) return 'bg-violet-400 text-white'
          if (pct >= 0.25) return 'bg-violet-200 text-violet-900'
          return 'bg-violet-100 text-violet-700'
        }

        const grandTotal = deals.filter(e => weekOfYear(e.entry_date) > 0).length

        return (
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-gray-900">Deals par semaine — {year}</h3>
                <p className="text-xs text-gray-400 mt-0.5">Nouvelles deals uniquement · couleur = intensité relative · T1–T4 = trimestres</p>
              </div>
              <span className="text-2xl font-bold tabular-nums text-violet-700">{grandTotal}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="text-[11px] border-collapse">
                <thead>
                  {/* Trimestre labels */}
                  <tr className="bg-gray-50/80 border-b border-gray-100">
                    <th className="sticky left-0 z-10 bg-gray-50 px-3 py-1.5 text-left text-[10px] font-semibold text-gray-400 uppercase tracking-wide min-w-[80px]">Jour</th>
                    {QUARTERS.map(q => (
                      <React.Fragment key={q.label}>
                        <th colSpan={13} className="px-2 py-1.5 text-center text-[10px] font-bold text-violet-600 uppercase tracking-widest border-l-2 border-violet-200">
                          {q.label} — Semaines {q.weeks[0]}–{q.weeks[12]}
                        </th>
                        <th className="px-2 py-1.5 text-center text-[10px] font-bold text-violet-500 bg-violet-50 border-l border-violet-100">MOY</th>
                      </React.Fragment>
                    ))}
                    <th className="px-2 py-1.5 text-center text-[10px] font-bold text-gray-500 border-l-2 border-gray-200">MOY</th>
                    <th className="px-2 py-1.5 text-center text-[10px] font-bold text-gray-600 border-l border-gray-100">TOTAL</th>
                  </tr>
                  {/* Week numbers */}
                  <tr className="bg-gray-50 border-b border-gray-100">
                    <th className="sticky left-0 z-10 bg-gray-50 px-3 py-1" />
                    {QUARTERS.map(q => (
                      <React.Fragment key={q.label}>
                        {q.weeks.map(w => (
                          <th key={w} className={cn(
                            'px-0 py-1 text-center w-7 font-medium',
                            w === q.weeks[0] ? 'border-l-2 border-violet-200' : '',
                            w > todayWk ? 'text-gray-200' : 'text-gray-400',
                          )}>
                            {w}
                          </th>
                        ))}
                        <th className="w-9 border-l border-violet-100 bg-violet-50" />
                      </React.Fragment>
                    ))}
                    <th className="border-l-2 border-gray-200" />
                    <th className="border-l border-gray-100" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {DAY_ROWS.map(row => {
                    const allWeekVals = Array.from({ length: 52 }, (_, i) => cellVal(row.days, i + 1))
                    const rowTotal    = allWeekVals.slice(0, todayWk).reduce((s, v) => s + v, 0)
                    const rowAvg      = todayWk > 0 ? rowTotal / todayWk : 0

                    return (
                      <tr key={row.label} className="hover:bg-violet-50/20 transition-colors">
                        <td className="sticky left-0 z-10 bg-white px-3 py-1.5 font-semibold text-gray-700 border-r border-gray-50 whitespace-nowrap">
                          {row.label}
                        </td>
                        {QUARTERS.map(q => {
                          const qVals       = q.weeks.map(w => cellVal(row.days, w))
                          const qWeeksDone  = q.weeks.filter(w => w <= todayWk).length
                          const qTotal      = qVals.slice(0, qWeeksDone).reduce((s, v) => s + v, 0)
                          const qAvg        = qWeeksDone > 0 ? qTotal / qWeeksDone : 0

                          return (
                            <React.Fragment key={q.label}>
                              {q.weeks.map((w, i) => {
                                const v        = qVals[i]
                                const isFuture = w > todayWk
                                return (
                                  <td key={w} className={cn('text-center py-1 w-7', w === q.weeks[0] ? 'border-l-2 border-violet-200' : '')}>
                                    {isFuture ? (
                                      <span className="text-gray-100">·</span>
                                    ) : v === 0 ? (
                                      <span className="text-gray-200 text-[10px]">0</span>
                                    ) : (
                                      <span className={cn('inline-flex items-center justify-center w-5 h-5 rounded text-[10px] font-bold', heatCls(v))}>
                                        {v}
                                      </span>
                                    )}
                                  </td>
                                )
                              })}
                              <td className="text-center py-1 w-9 border-l border-violet-100 bg-violet-50/40 font-semibold text-violet-700">
                                {qAvg > 0 ? qAvg.toFixed(1) : <span className="text-gray-200">—</span>}
                              </td>
                            </React.Fragment>
                          )
                        })}
                        <td className="text-center py-1 border-l-2 border-gray-200 font-semibold text-violet-600 px-2">
                          {rowAvg > 0 ? rowAvg.toFixed(1) : <span className="text-gray-200">—</span>}
                        </td>
                        <td className="text-center py-1 border-l border-gray-100 font-bold text-gray-800 px-2 tabular-nums">
                          {rowTotal > 0 ? rowTotal : <span className="text-gray-200">0</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-gray-200 bg-gray-50">
                    <td className="sticky left-0 z-10 bg-gray-50 px-3 py-2 text-[10px] font-bold text-gray-500 uppercase tracking-wide border-r border-gray-100">Total</td>
                    {QUARTERS.map(q => {
                      const qWkTotals  = q.weeks.map(w => DAY_ROWS.reduce((s, row) => s + cellVal(row.days, w), 0))
                      const qDone      = q.weeks.filter(w => w <= todayWk).length
                      const qSum       = qWkTotals.slice(0, qDone).reduce((s, v) => s + v, 0)
                      const qAvg       = qDone > 0 ? qSum / qDone : 0
                      return (
                        <React.Fragment key={q.label}>
                          {q.weeks.map((w, i) => {
                            const v = qWkTotals[i]
                            return (
                              <td key={w} className={cn(
                                'text-center py-2 font-bold tabular-nums',
                                w === q.weeks[0] ? 'border-l-2 border-violet-200' : '',
                                w > todayWk ? 'text-gray-100' : v === 0 ? 'text-gray-300' : 'text-gray-700',
                              )}>
                                {w > todayWk ? '·' : v}
                              </td>
                            )
                          })}
                          <td className="text-center py-2 border-l border-violet-100 bg-violet-50/50 font-bold text-violet-700">
                            {qAvg > 0 ? qAvg.toFixed(1) : '—'}
                          </td>
                        </React.Fragment>
                      )
                    })}
                    <td className="text-center py-2 border-l-2 border-gray-200 font-bold text-violet-600 px-2 tabular-nums">
                      {todayWk > 0 ? (grandTotal / todayWk).toFixed(1) : '—'}
                    </td>
                    <td className="text-center py-2 border-l border-gray-100 font-bold text-violet-700 px-2 tabular-nums">
                      {grandTotal}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )
      })()}

      {/* ── Tab Perf hebdo ─────────────────────────────────────── */}
      {tab === 'hebdo' && (
        <WeeklyPerfSection
          perfs={perfs}
          isAdmin={isAdmin}
          sourcedDeals={(entrees as { entry_date: string; source_type: string | null; montant_courant: number; collected: number }[])
            .filter(e => e.source_type === 'webi' || e.source_type === 'vsl')
            .map(e => ({
              entry_date:  e.entry_date,
              source_type: e.source_type as 'webi' | 'vsl',
              montant:     e.montant_courant ?? 0,
              collected:   e.collected ?? 0,
            }))}
        />
      )}

      {/* ── Tab Croissance ──────────────────────────────────────── */}
      {tab === 'croissance' && (
        <div className="space-y-8">

          {/* ── MoM ── */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <TrendingUp size={18} className="text-violet-600" />
              <h2 className="text-base font-semibold text-gray-900">Croissance mensuelle (MoM)</h2>
            </div>

            {momData.length > 1 && (
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={momData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={v => v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)} tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      formatter={(v: unknown) => dollar(v as number)}
                      contentStyle={{ borderRadius: 8, border: '1px solid #f3f4f6', fontSize: 12 }}
                    />
                    <Line type="monotone" dataKey="collected" name="Cash collecté" stroke="#7c3aed" strokeWidth={2.5} dot={{ r: 4, fill: '#7c3aed' }} activeDot={{ r: 6 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide border-b border-gray-100 bg-gray-50">
                      <th className="px-5 py-3 text-left">Mois</th>
                      <th className="px-5 py-3 text-right text-violet-500">Cash collecté</th>
                      <th className="px-5 py-3 text-right">Δ vs mois préc.</th>
                      <th className="px-5 py-3 text-right">% Croissance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {[...momData].reverse().map(m => {
                      const up = (m.growthPct ?? 0) >= 0
                      return (
                        <tr key={m.key} className="hover:bg-gray-50/50">
                          <td className="px-5 py-3 font-medium text-gray-800">{m.label}</td>
                          <td className="px-5 py-3 text-right tabular-nums font-semibold text-violet-700">{dollar(m.collected)}</td>
                          <td className="px-5 py-3 text-right tabular-nums">
                            {m.growth !== null ? (
                              <span className={cn('font-medium', up ? 'text-emerald-600' : 'text-red-500')}>
                                {up ? '+' : ''}{dollar(m.growth)}
                              </span>
                            ) : <span className="text-gray-300">—</span>}
                          </td>
                          <td className="px-5 py-3 text-right">
                            {m.growthPct !== null ? (
                              <span className={cn('inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full',
                                up ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600')}>
                                {up ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
                                {up ? '+' : ''}{m.growthPct.toFixed(1)} %
                              </span>
                            ) : <span className="text-gray-300 text-xs">—</span>}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* ── WoW ── */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <BarChart3 size={18} className="text-blue-600" />
              <h2 className="text-base font-semibold text-gray-900">Croissance hebdomadaire (WoW)</h2>
            </div>

            {wowData.length > 1 && (
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={wowData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={v => v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)} tick={{ fontSize: 10, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                    <ReferenceLine y={0} stroke="#e5e7eb" />
                    <Tooltip
                      formatter={(v: unknown) => dollar(v as number)}
                      contentStyle={{ borderRadius: 8, border: '1px solid #f3f4f6', fontSize: 12 }}
                    />
                    <Line type="monotone" dataKey="total" name="Cash total" stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 4, fill: '#3b82f6' }} activeDot={{ r: 6 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide border-b border-gray-100 bg-gray-50">
                      <th className="px-5 py-3 text-left">Semaine</th>
                      <th className="px-5 py-3 text-right text-blue-500">Cash total</th>
                      <th className="px-5 py-3 text-right">Δ vs sem. préc.</th>
                      <th className="px-5 py-3 text-right">% Croissance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {[...wowData].reverse().map((w, i) => {
                      const up = (w.growthPct ?? 0) >= 0
                      return (
                        <tr key={i} className="hover:bg-gray-50/50">
                          <td className="px-5 py-3 font-medium text-gray-800">{w.label}</td>
                          <td className="px-5 py-3 text-right tabular-nums font-semibold text-blue-700">{dollar(w.total)}</td>
                          <td className="px-5 py-3 text-right tabular-nums">
                            {w.growth !== null ? (
                              <span className={cn('font-medium', up ? 'text-emerald-600' : 'text-red-500')}>
                                {up ? '+' : ''}{dollar(w.growth)}
                              </span>
                            ) : <span className="text-gray-300">—</span>}
                          </td>
                          <td className="px-5 py-3 text-right">
                            {w.growthPct !== null ? (
                              <span className={cn('inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full',
                                up ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600')}>
                                {up ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
                                {up ? '+' : ''}{w.growthPct.toFixed(1)} %
                              </span>
                            ) : <span className="text-gray-300 text-xs">—</span>}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

        </div>
      )}

      {/* Modal nouveau deal */}
      {showNouveauDeal && (
        <ModalNouveauDeal
          closers={closers}
          setters={setters}
          csmMembers={csmMembers}
          onClose={() => setShowNouveauDeal(false)}
        />
      )}

      {/* Modal modifier entrée existante */}
      {modalEntry !== null && (
        <ModalForm
          entry={modalEntry}
          closers={closers}
          setters={setters}
          csmMembers={csmMembers}
          onClose={() => setModalEntry(null)}
        />
      )}

      {/* Modal import */}
      {showImport && <ImportModal onClose={() => setShowImport(false)} />}

      {/* Modal remboursement */}
      {refundTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h2 className="text-sm font-semibold text-gray-900">Confirmer le remboursement</h2>
              <button onClick={handleRefundClose} className="text-gray-300 hover:text-gray-500"><X size={16} /></button>
            </div>
            <form onSubmit={handleRefundConfirm} className="p-6 space-y-4">
              <p className="text-sm text-gray-700">
                Cliente : <span className="font-semibold">{refundTarget.client_name ?? '—'}</span>
              </p>
              <p className="text-xs text-gray-500">
                La commission du closer (10 %) et de la setter (5 %) seront déduites automatiquement de leur paye.
              </p>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-gray-600">Montant remboursé avant taxe ($)</label>
                <input
                  autoFocus
                  type="number"
                  min="0"
                  step="0.01"
                  value={refundMontant}
                  onChange={e => setRefundMontant(e.target.value)}
                  placeholder={`ex. ${refundTarget.montant_courant}`}
                  required
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-400"
                />
              </div>
              <RaisonRemboursement categorie={refundCategorie} raison={refundRaison} onCategorie={setRefundCategorie} onRaison={setRefundRaison} />
              {refundMontant && parseFloat(refundMontant) > 0 && (
                <div className="bg-orange-50 border border-orange-100 rounded-lg px-3 py-2 text-xs text-orange-700 space-y-1">
                  <p>Déduction closer : <span className="font-semibold">−{(parseFloat(refundMontant) * 0.10).toFixed(2)} $</span></p>
                  <p>Déduction setter : <span className="font-semibold">−{(parseFloat(refundMontant) * 0.05).toFixed(2)} $</span></p>
                </div>
              )}
              {refundError && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{refundError}</p>
              )}
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={handleRefundClose} className="px-4 py-2 text-sm text-gray-500 hover:text-gray-700">Annuler</button>
                <button
                  type="submit"
                  disabled={refundPending || !refundMontant || parseFloat(refundMontant) <= 0 || !refundCategorie}
                  className="px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
                >
                  {refundPending ? 'En cours…' : 'Confirmer le remboursement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  )
}
