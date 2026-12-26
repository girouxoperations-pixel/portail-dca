'use client'

import React, { useState, useTransition, useMemo, useOptimistic } from 'react'
import { Plus, Pencil, Phone, TrendingUp, Target, CheckCircle2, Wallet, DollarSign, ArrowUp, ArrowDown, Minus, Zap, RefreshCw, UserSearch, Trash2, AlertCircle, Clock, Circle } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { ajouterEntree, modifierEntree, creerDealCloser } from '@/app/(portal)/closer/actions'
import { addProspectFollowup, toggleProspectFollowup, deleteProspectFollowup, setProspectStatut, batchAddFollowups } from '@/app/(portal)/todo/actions'
import { MOIS_COURT, dollar, formatDate } from '@/lib/constants'
import MetricCard   from '@/components/ui/MetricCard'
import PeriodFilter, { usePeriodFilter, computePrevRange } from '@/components/ui/PeriodFilter'
import Modal        from '@/components/ui/Modal'
import PageHeader   from '@/components/layout/PageHeader'
import FunnelCard   from '@/components/dashboard/FunnelCard'
import TrendChart   from '@/components/dashboard/TrendChart'
import type { TrendPoint } from '@/components/dashboard/TrendChart'
import { cn }      from '@/lib/utils'

// ── Types ─────────────────────────────────────────────────────────────

interface CloserEntry {
  id:              string
  user_id:         string
  entry_date:      string
  scheduled_calls: number
  show_calls:      number
  pitch_calls:     number
  closes:          number
  cash_collected:  number
  revenue:         number
  notes:           string | null
}

interface Deal {
  id:              string
  entry_date:      string
  client_name:     string | null
  montant_courant: number
  collected:       number
  methode:         string | null
  close_type:      string | null
  notes:           string | null
}

interface RecurringOcc {
  id:              string
  mois:            number
  annee:           number
  date_attendue:   string
  montant_attendu: number
  recu:            boolean
  date_recue:      string | null
  montant_recu:    number | null
}

interface RecurringDeal {
  id:                    string
  client_name:           string
  montant_mensuel:       number
  date_debut:            string
  actif:                 boolean
  notes:                 string | null
  recurring_occurrences: RecurringOcc[]
}

// ── Helpers ───────────────────────────────────────────────────────────

const INPUT_CLS =
  'w-full px-3 py-2.5 rounded-[12px] border border-black/[0.1] bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-violet-500'

const CHAMPS_APPELS = [
  { name: 'scheduled_calls', label: 'RDV prévus'  },
  { name: 'show_calls',      label: 'Présents'      },
  { name: 'pitch_calls',     label: 'Pitchés'    },
  { name: 'closes',          label: 'Ventes'     },
] as const

function pct(a: number, b: number) {
  return b > 0 ? Math.round((a / b) * 100) : 0
}

function DeltaBadge({ current, prev }: { current: number; prev: number }) {
  if (prev === 0 && current === 0) return <span className="text-xs text-gray-300">—</span>
  if (prev === 0) return <span className="text-xs text-green-600 font-medium flex items-center gap-0.5"><ArrowUp size={10} />Nouveau</span>
  const delta = Math.round(((current - prev) / prev) * 100)
  if (Math.abs(delta) < 1) return <span className="text-xs text-gray-400 flex items-center gap-0.5"><Minus size={10} />Stable</span>
  const up = delta > 0
  return (
    <span className={cn('text-xs font-medium flex items-center gap-0.5', up ? 'text-green-600' : 'text-red-500')}>
      {up ? <ArrowUp size={10} /> : <ArrowDown size={10} />}{Math.abs(delta)} %
    </span>
  )
}

function PctBadge({ value, bold = false }: { value: number; bold?: boolean }) {
  const cls =
    value >= 40 ? 'bg-green-50 text-green-700 ring-1 ring-green-200' :
    value >= 20 ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200' :
                  'bg-red-50 text-red-600 ring-1 ring-red-200'
  return (
    <span className={cn('inline-flex items-center whitespace-nowrap px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums', cls, bold && 'font-bold')}>
      {value} %
    </span>
  )
}

function CloseTypeBadge({ type }: { type: string | null }) {
  if (!type) return <span className="text-gray-300 text-xs">—</span>
  if (type === 'on_the_spot') return <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 ring-1 ring-amber-200"><Zap size={10} />Spot</span>
  if (type === 'follow_up')   return <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 ring-1 ring-blue-200"><RefreshCw size={10} />FU</span>
  if (type === 'financement') return <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200"><RefreshCw size={10} />Financement</span>
  return <span className="text-gray-300 text-xs">—</span>
}

// ── Modal ajout entrée journalière ────────────────────────────────────

type PendingFu = { id: string; name: string; date: string }

function ModalEntree({
  entry, userId, onClose,
}: {
  entry:   CloserEntry | null
  userId:  string
  onClose: () => void
}) {
  const [pending, startTransition] = useTransition()
  const [pendingFus, setPendingFus] = useState<PendingFu[]>([])
  const [newFuName, setNewFuName]   = useState('')
  const [newFuDate, setNewFuDate]   = useState('')
  const isEdit = entry !== null
  const today  = new Date().toISOString().slice(0, 10)

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      if (isEdit) {
        await modifierEntree(entry.id, fd)
      } else {
        fd.set('user_id', userId)
        await ajouterEntree(fd)
      }
      if (pendingFus.length > 0) {
        await batchAddFollowups(pendingFus.map(f => ({ closer_id: userId, prospect_name: f.name, followup_date: f.date })))
      }
      onClose()
    })
  }

  function handleAddFu(e: React.FormEvent) {
    e.preventDefault()
    if (!newFuName.trim() || !newFuDate) return
    setPendingFus(prev => [...prev, { id: Math.random().toString(36), name: newFuName.trim(), date: newFuDate }])
    setNewFuName('')
    setNewFuDate('')
  }

  return (
    <Modal
      titre={isEdit ? "Modifier l'entrée" : 'Saisie de fin de journée'}
      onClose={onClose}
      maxWidth="max-w-lg"
      scrollable
    >
      <form onSubmit={handleSubmit} className="p-6 space-y-5">
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Date</label>
          <input
            name="entry_date" type="date" required
            defaultValue={entry?.entry_date ?? today}
            className={INPUT_CLS}
          />
        </div>

        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Appels</p>
          <div className="grid grid-cols-2 gap-3">
            {CHAMPS_APPELS.map(f => (
              <div key={f.name} className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-gray-700">{f.label}</label>
                <input
                  name={f.name} type="number" min="0"
                  defaultValue={entry ? entry[f.name] : 0}
                  className={INPUT_CLS}
                />
              </div>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Financier</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-gray-700">Cash collecté ($)</label>
              <input
                name="cash_collected" type="number" min="0" step="0.01"
                defaultValue={entry?.cash_collected ?? 0}
                className={INPUT_CLS}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-gray-700">Revenue ($)</label>
              <input
                name="revenue" type="number" min="0" step="0.01"
                defaultValue={entry?.revenue ?? 0}
                className={INPUT_CLS}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Notes (optionnel)</label>
          <textarea
            name="notes" rows={2} placeholder="Remarques..."
            defaultValue={entry?.notes ?? ''}
            className={`${INPUT_CLS} resize-none`}
          />
        </div>

        {/* Follow ups à ajouter */}
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Follow ups</p>
          {pendingFus.length > 0 && (
            <div className="mb-2 space-y-1.5">
              {pendingFus.map(f => (
                <div key={f.id} className="flex items-center gap-2 px-3 py-2 bg-violet-50 rounded-lg text-xs">
                  <span className="flex-1 font-medium text-violet-800 truncate">{f.name}</span>
                  <span className="text-violet-500 shrink-0">{fmtFuDate(f.date)}</span>
                  <button
                    type="button"
                    onClick={() => setPendingFus(prev => prev.filter(x => x.id !== f.id))}
                    className="text-violet-300 hover:text-red-400 transition-colors shrink-0"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <input
              value={newFuName}
              onChange={e => setNewFuName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleAddFu(e as unknown as React.FormEvent) } }}
              placeholder="Nom du prospect"
              className="flex-1 min-w-0 px-3 py-2.5 rounded-[12px] border border-black/[0.1] bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-violet-500"
            />
            <input
              type="date"
              value={newFuDate}
              onChange={e => setNewFuDate(e.target.value)}
              className="w-32 shrink-0 px-2 py-2.5 rounded-[12px] border border-black/[0.1] bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-violet-500"
            />
            <button
              type="button"
              onClick={handleAddFu}
              disabled={!newFuName.trim() || !newFuDate}
              className="shrink-0 px-3 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-full transition-colors disabled:opacity-50"
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button" onClick={onClose}
            className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors"
          >
            Annuler
          </button>
          <button
            type="submit" disabled={pending}
            className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-full transition-colors disabled:opacity-60"
          >
            {pending ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ── Modal ajout deal ──────────────────────────────────────────────────

type PlanPaiement = 'pif' | 'versements_2' | 'versements_3' | 'financement'
const PLAN_LABELS: Record<PlanPaiement, string> = {
  pif:         'PIF',
  versements_2: '2 vers.',
  versements_3: '3 vers.',
  financement: 'Fin. mensuel',
}

function ModalDeal({
  setters,
  onClose,
}: {
  setters: { id: string; full_name: string | null }[]
  onClose: () => void
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError]         = useState<string | null>(null)
  const [plan, setPlan]           = useState<PlanPaiement>('pif')
  const [sourceType, setSourceType] = useState<'webi' | 'vsl' | ''>('')
  const today = new Date().toISOString().slice(0, 10)

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    const fd = new FormData(e.currentTarget)
    fd.set('plan_paiement', plan)
    if (sourceType) fd.set('source_type', sourceType)
    startTransition(async () => {
      try {
        await creerDealCloser(fd)
        onClose()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur inconnue')
      }
    })
  }

  return (
    <Modal titre="Nouveau deal" onClose={onClose} maxWidth="max-w-md" scrollable>
      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        {/* Date + Client */}
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-gray-600">Date</label>
            <input name="entry_date" type="date" defaultValue={today} required className={INPUT_CLS} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-gray-600">Client</label>
            <input name="client_name" type="text" placeholder="Nom du client" className={INPUT_CLS} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-gray-600">Téléphone</label>
            <input name="client_phone" type="tel" placeholder="+1 (514) 000-0000" className={INPUT_CLS} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-gray-600">Email</label>
            <input name="client_email" type="email" placeholder="client@exemple.com" className={INPUT_CLS} />
          </div>
        </div>

        {/* Setter */}
        {setters.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-gray-600">Setter (optionnel)</label>
            <select name="set_by" className={INPUT_CLS}>
              <option value="">— Sans setter —</option>
              {setters.map(s => (
                <option key={s.id} value={s.id}>{s.full_name ?? s.id}</option>
              ))}
            </select>
          </div>
        )}

        {/* Montant + Cash */}
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-gray-600">Montant deal ($)</label>
            <input name="montant_courant" type="number" min="0" step="0.01" defaultValue={0} required className={INPUT_CLS} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-gray-600">Cash collecté ($)</label>
            <input name="collected" type="number" min="0" step="0.01" defaultValue={0} required className={INPUT_CLS} />
          </div>
        </div>

        {/* Plan de paiement */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-gray-600">Plan de paiement</label>
          <div className="grid grid-cols-4 rounded-lg border border-gray-300 overflow-hidden text-xs">
            {(Object.keys(PLAN_LABELS) as PlanPaiement[]).map((p, i) => (
              <button
                key={p}
                type="button"
                onClick={() => setPlan(p)}
                className={cn(
                  'py-2.5 font-medium transition-colors',
                  i > 0 ? 'border-l border-gray-300' : '',
                  plan === p ? 'bg-violet-600 text-white' : 'text-gray-500 hover:bg-gray-50',
                )}
              >
                {PLAN_LABELS[p]}
              </button>
            ))}
          </div>
        </div>

        {/* Versements: date prochain + montant calculé */}
        {(plan === 'versements_2' || plan === 'versements_3') && (
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-gray-600">Date prochain versement</label>
            <input name="prochain_versement" type="date" required className={INPUT_CLS} />
            <p className="text-xs text-gray-400">
              {plan === 'versements_2' ? '1 versement restant sera créé automatiquement.' : '2 versements restants seront créés (2e = +30 jours).'}
            </p>
          </div>
        )}

        {/* Financement mensuel */}
        {plan === 'financement' && (
          <>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-gray-600">Date 1ère mensualité</label>
              <input name="prochain_versement" type="date" required className={INPUT_CLS} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-gray-600">Montant mensuel ($)</label>
                <input name="montant_mensuel" type="number" min="0" step="0.01" defaultValue={0} required className={INPUT_CLS} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-gray-600">Durée (mois)</label>
                <input name="nb_mois" type="number" min="1" max="60" defaultValue={12} required className={INPUT_CLS} />
              </div>
            </div>
          </>
        )}

        {/* Source */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-gray-600">Source</label>
          <div className="grid grid-cols-3 rounded-lg border border-gray-300 overflow-hidden text-sm">
            {([['', 'Non précisé'], ['webi', 'Webi'], ['vsl', 'VSL']] as const).map(([val, label], i) => (
              <button
                key={val}
                type="button"
                onClick={() => setSourceType(val as typeof sourceType)}
                className={cn(
                  'py-2.5 font-medium transition-colors',
                  i > 0 ? 'border-l border-gray-300' : '',
                  sourceType === val
                    ? val === 'webi' ? 'bg-orange-500 text-white'
                      : val === 'vsl' ? 'bg-sky-500 text-white'
                      : 'bg-gray-500 text-white'
                    : 'text-gray-500 hover:bg-gray-50',
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Type de close */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-gray-600">Type de close</label>
          <div className="flex rounded-lg border border-gray-300 overflow-hidden text-sm">
            {(['on_the_spot', 'follow_up', 'financement'] as const).map((v, i) => (
              <label key={v} className={cn(
                'flex-1 text-center py-2.5 cursor-pointer font-medium transition-colors',
                i < 2 ? 'border-r border-gray-300' : '',
                'has-[:checked]:bg-violet-600 has-[:checked]:text-white text-gray-500 hover:bg-gray-50',
              )}>
                <input type="radio" name="close_type" value={v} defaultChecked={v === 'on_the_spot'} className="sr-only" />
                {v === 'on_the_spot' ? '⚡ On the spot' : v === 'follow_up' ? '🔄 Follow up' : '💳 Financement'}
              </label>
            ))}
          </div>
        </div>

        {/* Méthode */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-gray-600">Méthode de paiement</label>
          <select name="methode" className={INPUT_CLS}>
            <option value="">— Non spécifiée —</option>
            <option value="stripe">Stripe</option>
            <option value="virement">Virement</option>
            <option value="cheque">Chèque</option>
            <option value="cash">Cash</option>
            <option value="autre">Autre</option>
          </select>
        </div>

        {/* Notes */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-gray-600">Notes (optionnel)</label>
          <input name="notes" type="text" placeholder="Remarques..." className={INPUT_CLS} />
        </div>

        {error && <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100 rounded-full transition-colors">
            Annuler
          </button>
          <button type="submit" disabled={pending} className={cn('px-5 py-2 text-sm font-semibold rounded-lg text-white transition-colors', pending ? 'bg-violet-400 cursor-not-allowed' : 'bg-violet-600 hover:bg-violet-700')}>
            {pending ? 'Ajout…' : 'Ajouter'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ── Ligne occurrence récurrente (lecture seule pour le closer) ────────

function RecuOccRow({ occ }: { occ: RecurringOcc & { client_name: string } }) {
  return (
    <tr className={cn('transition-colors', occ.recu ? 'bg-green-50/30' : 'hover:bg-gray-50/50')}>
      <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">{formatDate(occ.date_attendue, MOIS_COURT)}</td>
      <td className="px-4 py-3 font-medium text-gray-800">{occ.client_name}</td>
      <td className="px-4 py-3 text-right tabular-nums text-gray-700">{dollar(occ.montant_attendu)}</td>
      <td className="px-4 py-3">
        {occ.recu
          ? <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-green-50 text-green-700 ring-1 ring-green-200">
              <CheckCircle2 size={10} />
              {occ.date_recue ? `Reçu · ${formatDate(occ.date_recue, MOIS_COURT)}` : 'Reçu'}
            </span>
          : <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 ring-1 ring-amber-200">
              En attente
            </span>
        }
      </td>
      <td className="px-4 py-3 text-right tabular-nums">
        {occ.recu
          ? <span className="text-green-700 font-medium">{dollar(occ.montant_recu ?? occ.montant_attendu)}</span>
          : <span className="text-gray-300">—</span>
        }
      </td>
    </tr>
  )
}

// ── Follow-up prospects ───────────────────────────────────────────────

interface ProspectFollowup {
  id:            string
  prospect_name: string
  followup_date: string
  notes:         string | null
  done:          boolean
  done_date:     string | null
  statut:        string
}

function fmtFuDate(d: string) {
  return new Date(d + 'T00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

function FuRow({ p }: { p: ProspectFollowup }) {
  const todayStr = new Date().toISOString().split('T')[0]
  const [optimisticStatut, setOptimistic] = useOptimistic(p.statut)
  const [, startTransition] = useTransition()

  function changeStatut(s: 'actif' | 'contacté' | 'closé' | 'perdu') {
    const next: typeof s = optimisticStatut === s ? 'actif' : s
    startTransition(async () => {
      setOptimistic(next)
      await setProspectStatut(p.id, next)
    })
  }

  function del() {
    startTransition(async () => {
      await deleteProspectFollowup(p.id)
    })
  }

  const isDone  = optimisticStatut === 'closé' || optimisticStatut === 'perdu'
  const overdue = !isDone && p.followup_date < todayStr
  const isToday = !isDone && p.followup_date === todayStr

  return (
    <div className={cn('px-4 py-3 border-b border-gray-100 last:border-0', isDone && 'opacity-60')}>
      <div className="flex items-center gap-3">
        <div className="shrink-0">
          {isDone
            ? optimisticStatut === 'closé'
              ? <CheckCircle2 size={16} className="text-green-500" />
              : <Circle size={16} className="text-gray-300" />
            : overdue ? <AlertCircle size={16} className="text-red-400" />
            : isToday ? <Clock size={16} className="text-amber-400" />
            : <Circle size={16} className="text-gray-200" />
          }
        </div>
        <p className={cn('flex-1 min-w-0 text-sm font-medium truncate', isDone ? 'line-through text-gray-400' : 'text-gray-800')}>
          {p.prospect_name}
        </p>
        <span className={cn(
          'text-[10px] px-2 py-0.5 rounded-full font-medium shrink-0',
          overdue ? 'bg-red-50 text-red-600' :
          isToday ? 'bg-amber-50 text-amber-600' :
          isDone  ? 'bg-gray-100 text-gray-400' :
          'bg-gray-100 text-gray-500',
        )}>
          {fmtFuDate(p.followup_date)}
        </span>
        <button onClick={del} className="shrink-0 p-1 text-gray-200 hover:text-red-400 transition-colors">
          <Trash2 size={13} />
        </button>
      </div>
      {p.notes && <p className="text-xs text-gray-400 mt-0.5 pl-7 truncate">{p.notes}</p>}
      <div className="flex items-center gap-1.5 mt-2 pl-7">
        {(['contacté', 'closé', 'perdu'] as const).map(s => (
          <button
            key={s}
            onClick={() => changeStatut(s)}
            className={cn(
              'text-[10px] px-2.5 py-1 rounded-full font-medium transition-colors',
              optimisticStatut === s
                ? s === 'contacté' ? 'bg-blue-100 text-blue-700'
                  : s === 'closé'  ? 'bg-green-100 text-green-700'
                  : 'bg-gray-200 text-gray-600'
                : 'bg-gray-50 text-gray-400 hover:bg-gray-100 border border-gray-100',
            )}
          >
            {s.charAt(0).toUpperCase() + s.slice(1)}
          </button>
        ))}
      </div>
    </div>
  )
}

function FuAddForm({ onDone }: { onDone: () => void }) {
  const [, startTransition] = useTransition()
  const today = new Date().toISOString().slice(0, 10)

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await addProspectFollowup(fd)
      onDone()
    })
  }

  return (
    <form onSubmit={handleSubmit} className="px-4 py-3 bg-violet-50 border-b border-violet-100 space-y-2">
      <div className="flex gap-2">
        <input
          name="prospect_name" required
          placeholder="Nom du prospect"
          className="flex-1 px-3 py-1.5 rounded-[12px] border border-violet-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-400"
        />
        <input
          name="followup_date" type="date" required defaultValue={today}
          className="px-3 py-1.5 rounded-[12px] border border-violet-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-400"
        />
      </div>
      <input
        name="notes"
        placeholder="Notes (optionnel)"
        className="w-full px-3 py-1.5 rounded-[12px] border border-violet-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-violet-400"
      />
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onDone} className="px-3 py-1 text-xs text-gray-500 hover:text-gray-700">Annuler</button>
        <button type="submit" className="px-3 py-1 bg-violet-600 text-white text-xs font-medium rounded-full">Ajouter</button>
      </div>
    </form>
  )
}

// ── Progression vs objectif mensuel ──────────────────────────────────

function GoalProgressCard({ cashCollected, prevCashCollected, targetCash, closes }: {
  cashCollected:     number
  prevCashCollected: number
  targetCash:        number
  closes:            number
}) {
  const hasGoal   = targetCash > 0
  const pctGoal   = hasGoal ? Math.min(Math.round((cashCollected / targetCash) * 100), 100) : 0
  const remaining = hasGoal ? Math.max(targetCash - cashCollected, 0) : 0
  const achieved  = hasGoal && cashCollected >= targetCash

  return (
    <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-5">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Cash collecté</p>
          <p className="text-3xl font-bold text-gray-900 tabular-nums">{dollar(cashCollected)}</p>
          <div className="flex items-center gap-2 mt-1">
            <span className="text-xs text-gray-400">{closes} close{closes !== 1 ? 's' : ''}</span>
            <DeltaBadge current={cashCollected} prev={prevCashCollected} />
          </div>
        </div>
        {hasGoal && (
          <div className="text-right shrink-0">
            <p className="text-xs text-gray-400 mb-0.5">Objectif</p>
            <p className="text-lg font-bold text-gray-700 tabular-nums">{dollar(targetCash)}</p>
            {achieved ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-green-50 text-green-700 ring-1 ring-green-200 mt-1">
                <CheckCircle2 size={10} />Atteint
              </span>
            ) : (
              <span className={cn(
                'inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full mt-1',
                pctGoal >= 75 ? 'bg-green-50 text-green-700' :
                pctGoal >= 50 ? 'bg-amber-50 text-amber-700' :
                                'bg-red-50 text-red-600',
              )}>
                {pctGoal} %
              </span>
            )}
          </div>
        )}
      </div>

      {hasGoal && (
        <>
          <div className="h-3 bg-gray-100 rounded-full overflow-hidden mb-2">
            <div
              className={cn(
                'h-full rounded-full transition-all',
                achieved ? 'bg-green-500' :
                pctGoal >= 75 ? 'bg-violet-500' :
                pctGoal >= 50 ? 'bg-amber-400' : 'bg-red-400',
              )}
              style={{ width: `${pctGoal}%` }}
            />
          </div>
          <div className="flex justify-between text-xs text-gray-400">
            <span>{dollar(cashCollected)} collecté</span>
            {achieved
              ? <span className="text-green-600 font-medium">Objectif atteint ✓</span>
              : <span><span className="font-medium text-gray-600">{dollar(remaining)}</span> restant pour atteindre l&apos;objectif</span>
            }
          </div>
        </>
      )}
    </div>
  )
}

// ── Projection fin de mois ────────────────────────────────────────────

function ProjectionCard({ cashCollected, targetCash, dayOfMonth, daysInMonth }: {
  cashCollected: number
  targetCash:    number
  dayOfMonth:    number
  daysInMonth:   number
}) {
  const daysRemaining = daysInMonth - dayOfMonth
  const dailyRate     = dayOfMonth > 0 ? cashCollected / dayOfMonth : 0
  const projected     = Math.round(cashCollected + dailyRate * daysRemaining)
  const monthPct      = Math.round((dayOfMonth / daysInMonth) * 100)
  const onTrack       = targetCash > 0 ? projected >= targetCash : null

  return (
    <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-5">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Projection fin de mois</p>
          <p className="text-[26px] font-semibold text-gray-900 mt-1 tabular-nums tracking-tight">{dollar(projected)}</p>
          <p className="text-xs text-gray-400 mt-0.5">
            {dollar(Math.round(dailyRate))}/jour · {daysRemaining} jour{daysRemaining !== 1 ? 's' : ''} restant{daysRemaining !== 1 ? 's' : ''}
          </p>
        </div>
        {onTrack !== null && (
          <span className={cn(
            'shrink-0 flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full',
            onTrack
              ? 'bg-green-50 text-green-700 ring-1 ring-green-200'
              : 'bg-red-50 text-red-600 ring-1 ring-red-200',
          )}>
            {onTrack ? <ArrowUp size={11} /> : <ArrowDown size={11} />}
            {onTrack ? 'En bonne voie' : "Sous l'objectif"}
          </span>
        )}
      </div>

      <div className="space-y-1.5 mb-3">
        <div className="flex justify-between text-xs text-gray-400">
          <span>Avancement du mois</span>
          <span>{monthPct} % ({dayOfMonth}/{daysInMonth} jours)</span>
        </div>
        <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
          <div className="h-full bg-gray-300 rounded-full" style={{ width: `${monthPct}%` }} />
        </div>
      </div>

      {targetCash > 0 && (
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-gray-400">
            <span>Cash collecté</span>
            <span className="tabular-nums">{dollar(cashCollected)} / {dollar(targetCash)}</span>
          </div>
          <div className="h-2 bg-gray-100 rounded-full overflow-hidden relative">
            <div className="absolute h-full bg-violet-100 rounded-full" style={{ width: `${Math.min((projected / targetCash) * 100, 100)}%` }} />
            <div className="absolute h-full bg-violet-600 rounded-full" style={{ width: `${Math.min((cashCollected / targetCash) * 100, 100)}%` }} />
          </div>
          <div className="flex items-center gap-3 text-xs text-gray-400 mt-1">
            <span className="flex items-center gap-1"><span className="w-2.5 h-1.5 rounded-sm bg-violet-600 inline-block" />Collecté</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-1.5 rounded-sm bg-violet-100 inline-block" />Projeté</span>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Composant principal ───────────────────────────────────────────────

export default function CloserView({ entrees, deals, setters, recurrents, userId, prenom, targetCash = 0, prospects = [], tableauDeBord }: {
  entrees:    CloserEntry[]
  deals:      Deal[]
  setters:    { id: string; full_name: string | null }[]
  recurrents: RecurringDeal[]
  userId:     string
  prenom:     string
  targetCash?: number
  prospects?: ProspectFollowup[]
  tableauDeBord?: React.ReactNode
}) {
  const { periode, offset, range, onChange: onPeriodChange, onCustomRange, customStart, customEnd } = usePeriodFilter()
  const [tab, setTab]           = useState<'tableau' | 'activite' | 'deals' | 'recurrents' | 'followup'>(tableauDeBord ? 'tableau' : 'activite')
  const [modalEntry, setModalEntry] = useState<CloserEntry | null | 'new'>(null)
  const [modalDeal, setModalDeal]   = useState(false)
  const [fuShowForm, setFuShowForm] = useState(false)
  const [fuShowDone, setFuShowDone] = useState(false)

  const fuActif   = useMemo(() => prospects.filter(p => p.statut === 'actif' || p.statut === 'contacté').sort((a, b) => a.followup_date.localeCompare(b.followup_date)), [prospects])
  const fuDone    = useMemo(() => prospects.filter(p => p.statut === 'closé' || p.statut === 'perdu'), [prospects])
  const todayStr  = new Date().toISOString().split('T')[0]
  const fuOverdue = fuActif.filter(p => p.followup_date < todayStr).length

  const prevRange = useMemo(() => computePrevRange(periode, offset, range), [periode, offset, range])

  // ── Activité ──────────────────────────────────────────────────────
  const filtrees     = useMemo(
    () => !range.start ? [] : entrees.filter(e => e.entry_date >= range.start && e.entry_date <= range.end),
    [entrees, range],
  )
  const filtreesPrev = useMemo(
    () => !prevRange.start ? [] : entrees.filter(e => e.entry_date >= prevRange.start && e.entry_date <= prevRange.end),
    [entrees, prevRange],
  )

  function computeKpis(rows: CloserEntry[]) {
    const scheduled      = rows.reduce((s, e) => s + e.scheduled_calls, 0)
    const shows          = rows.reduce((s, e) => s + e.show_calls,      0)
    const pitches        = rows.reduce((s, e) => s + e.pitch_calls,     0)
    const closes         = rows.reduce((s, e) => s + e.closes,          0)
    const cash_collected = rows.reduce((s, e) => s + e.cash_collected,  0)
    const revenue        = rows.reduce((s, e) => s + e.revenue,         0)
    return {
      scheduled, shows, pitches, closes, cash_collected, revenue,
      showRate:  pct(shows, scheduled),
      pitchRate: pct(pitches, shows),
      closeRate: pct(closes, pitches),
    }
  }

  const kpis     = useMemo(() => computeKpis(filtrees),     [filtrees])
  const kpisPrev = useMemo(() => computeKpis(filtreesPrev), [filtreesPrev])

  const chartData = useMemo(() => [
    { name: 'RDV prévus', current: kpis.scheduled, prev: kpisPrev.scheduled },
    { name: 'Présents',     current: kpis.shows,      prev: kpisPrev.shows      },
    { name: 'Pitchés',   current: kpis.pitches,    prev: kpisPrev.pitches    },
    { name: 'Ventes',    current: kpis.closes,     prev: kpisPrev.closes     },
  ], [kpis, kpisPrev])

  // ── Projection / Funnel / Tendance ────────────────────────────────
  const now          = new Date()
  const dayOfMonth   = now.getDate()
  const daysInMonth  = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const isMoisCourant = periode === 'mois' && offset === 0

  const trendData = useMemo((): TrendPoint[] => {
    const map = new Map<string, { cash: number; closes: number; revenue: number }>()
    for (const e of entrees) {
      const [y, m] = e.entry_date.split('-').map(Number)
      const key = `${y}-${String(m).padStart(2, '0')}`
      const cur = map.get(key) ?? { cash: 0, closes: 0, revenue: 0 }
      map.set(key, { cash: cur.cash + e.cash_collected, closes: cur.closes + e.closes, revenue: cur.revenue + e.revenue })
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-12)
      .map(([key, v]) => {
        const mIdx = parseInt(key.split('-')[1])
        return { mois: MOIS_COURT[mIdx - 1], ...v }
      })
  }, [entrees])

  const funnelSteps = [
    { label: 'RDV prévus', value: kpis.scheduled, pct: 100,                                  convRate: 100 },
    { label: 'Présents',     value: kpis.shows,     pct: pct(kpis.shows,   kpis.scheduled),    convRate: pct(kpis.shows,   kpis.scheduled) },
    { label: 'Pitchés',   value: kpis.pitches,   pct: pct(kpis.pitches, kpis.scheduled),    convRate: pct(kpis.pitches, kpis.shows) },
    { label: 'Ventes',    value: kpis.closes,    pct: pct(kpis.closes,  kpis.scheduled),    convRate: pct(kpis.closes,  kpis.pitches) },
  ]

  // ── Deals ─────────────────────────────────────────────────────────
  const filteredDeals = useMemo(
    () => !range.start ? [] : deals.filter(d => d.entry_date >= range.start && d.entry_date <= range.end),
    [deals, range],
  )
  const dealKpis = useMemo(() => ({
    total:     filteredDeals.reduce((s, d) => s + d.montant_courant, 0),
    collected: filteredDeals.reduce((s, d) => s + d.collected, 0),
    count:     filteredDeals.length,
    spot:      filteredDeals.filter(d => d.close_type === 'on_the_spot').length,
    fu:        filteredDeals.filter(d => d.close_type === 'follow_up').length,
  }), [filteredDeals])

  // ── Récurrents ────────────────────────────────────────────────
  const allOccs = useMemo(
    () => recurrents.flatMap(d => d.recurring_occurrences.map(o => ({ ...o, client_name: d.client_name }))),
    [recurrents],
  )
  const filteredOccs = useMemo(
    () => !range.start ? [] : allOccs.filter(o => o.date_attendue >= range.start && o.date_attendue <= range.end),
    [allOccs, range],
  )
  const recurKpis = useMemo(() => {
    const activeDeals  = recurrents.filter(d => d.actif)
    const received     = filteredOccs.filter(o => o.recu)
    const pending      = filteredOccs.filter(o => !o.recu)
    return {
      activeCount:    activeDeals.length,
      mensuelTotal:   activeDeals.reduce((s, d) => s + d.montant_mensuel, 0),
      totalReceived:  received.reduce((s, o) => s + (o.montant_recu ?? o.montant_attendu), 0),
      totalPending:   pending.reduce((s, o) => s + o.montant_attendu, 0),
      receivedCount:  received.length,
      pendingCount:   pending.length,
    }
  }, [recurrents, filteredOccs])

  const tabCls = (t: typeof tab) => cn(
    'px-4 py-2 text-sm font-medium rounded-full transition-colors',
    tab === t ? 'bg-white shadow-sm text-gray-900' : 'text-gray-500 hover:text-gray-700',
  )

  return (
    <div className={cn('p-6 mx-auto space-y-6', tab === 'tableau' ? 'max-w-6xl' : 'max-w-5xl')}>

      <PageHeader
        titre="Mon Suivi Closing"
        subtitle={`Bienvenue, ${prenom} — activité et performance`}
        action={tab !== 'followup' && tab !== 'tableau' && !(tableauDeBord && tab === 'activite') ? (
          <button
            onClick={() => tab === 'deals' ? setModalDeal(true) : setModalEntry('new')}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-full transition-colors"
          >
            <Plus size={15} />
            {tab === 'deals' ? 'Nouveau deal' : 'Saisir ma journée'}
          </button>
        ) : undefined}
      />

      {/* Tab switcher */}
      <div className="flex items-center gap-1 bg-black/[0.05] rounded-full p-1 w-fit">
        {tableauDeBord && <button className={tabCls('tableau')} onClick={() => setTab('tableau')}>Tableau de bord</button>}
        {!tableauDeBord && <button className={tabCls('activite')}   onClick={() => setTab('activite')}>Mon Activité</button>}
        <button className={tabCls('deals')}      onClick={() => setTab('deals')}>
          Mes Deals
          {deals.length > 0 && <span className="ml-1.5 text-xs bg-violet-100 text-violet-700 px-1.5 py-0.5 rounded-full">{deals.length}</span>}
        </button>
        <button className={tabCls('recurrents')} onClick={() => setTab('recurrents')}>
          Récurrents
          {recurrents.length > 0 && <span className="ml-1.5 text-xs bg-violet-100 text-violet-700 px-1.5 py-0.5 rounded-full">{recurrents.length}</span>}
        </button>
        <button className={tabCls('followup')} onClick={() => setTab('followup')}>
          Follow up
          {fuActif.length > 0 && (
            <span className={cn(
              'ml-1.5 text-xs px-1.5 py-0.5 rounded-full',
              fuOverdue > 0 ? 'bg-red-100 text-red-600' : 'bg-violet-100 text-violet-700',
            )}>
              {fuActif.length}
            </span>
          )}
        </button>
      </div>

      {tab !== 'followup' && tab !== 'tableau' && (
        <PeriodFilter
          periode={periode} offset={offset} onChange={onPeriodChange}
          customStart={customStart} customEnd={customEnd} onCustomRange={onCustomRange}
        />
      )}

      {/* ── Tab: Activité ─────────────────────────────────────────── */}
      {tab === 'tableau' && tableauDeBord}

      {tab === 'activite' && (
        <>
          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Activité</p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard label="RDV prévus"  value={kpis.scheduled}        icon={Phone}        color="violet" sub={`${filtrees.length} jour${filtrees.length !== 1 ? 's' : ''} saisi${filtrees.length !== 1 ? 's' : ''}`} footer={<DeltaBadge current={kpis.scheduled} prev={kpisPrev.scheduled} />} />
              <MetricCard label="Taux de présence"  value={`${kpis.showRate} %`}  icon={TrendingUp}   color="blue"   sub={`${kpis.shows} / ${kpis.scheduled}`} footer={<DeltaBadge current={kpis.showRate} prev={kpisPrev.showRate} />} />
              <MetricCard label="Taux de pitch" value={`${kpis.pitchRate} %`} icon={Target}       color="amber"  sub={`${kpis.pitches} / ${kpis.shows}`} footer={<DeltaBadge current={kpis.pitchRate} prev={kpisPrev.pitchRate} />} />
              <MetricCard label="Taux de closing" value={`${kpis.closeRate} %`} icon={CheckCircle2} color="green"  sub={`${kpis.closes} / ${kpis.pitches} pitches`} footer={<DeltaBadge current={kpis.closeRate} prev={kpisPrev.closeRate} />} />
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Financier</p>
            <GoalProgressCard
              cashCollected={kpis.cash_collected}
              prevCashCollected={kpisPrev.cash_collected}
              targetCash={targetCash}
              closes={kpis.closes}
            />
          </div>

          {/* ── Projection fin de mois (mois courant uniquement) ── */}
          {isMoisCourant && (
            <ProjectionCard
              cashCollected={kpis.cash_collected}
              targetCash={targetCash}
              dayOfMonth={dayOfMonth}
              daysInMonth={daysInMonth}
            />
          )}

          {/* ── Funnel + Tendance ── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-5">
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-4">Funnel de conversion</p>
              <FunnelCard steps={funnelSteps} />
            </div>
            {trendData.length > 0 && <TrendChart data={trendData} />}
          </div>

          <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-gray-900">Comparatif période précédente</h3>
                <p className="text-xs text-gray-400 mt-0.5">{range.label} vs {prevRange.label}</p>
              </div>
              <div className="flex items-center gap-4 text-xs text-gray-500">
                <span className="flex items-center gap-1.5"><span className="w-3 h-2 rounded-sm inline-block bg-violet-600" />{range.label}</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-2 rounded-sm inline-block bg-gray-200" />{prevRange.label}</span>
              </div>
            </div>
            <div className="p-5">
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={chartData} barGap={4} barCategoryGap="30%">
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 8, border: '1px solid #f3f4f6', fontSize: 12 }} cursor={{ fill: '#f9fafb' }} />
                  <Bar dataKey="current" name={range.label}    fill="#831e3e" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="prev"    name={prevRange.label} fill="#e5e7eb" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-3">
              <h3 className="text-sm font-semibold text-gray-900">Mon historique</h3>
              <span className="text-xs text-gray-400 bg-gray-50 px-2 py-0.5 rounded-full">
                {filtrees.length} jour{filtrees.length !== 1 ? 's' : ''}
              </span>
            </div>

            {filtrees.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <p className="text-sm text-gray-400">Aucune entrée pour cette période</p>
                <p className="text-xs text-gray-300 mt-1">Clique sur &ldquo;Saisir ma journée&rdquo; pour enregistrer tes stats du jour.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm [&_td]:whitespace-nowrap">
                  <thead>
                    <tr className="border-b border-gray-100 text-xs font-medium text-gray-400 uppercase tracking-wide">
                      <th className="px-4 py-2.5 text-left">Date</th>
                      <th className="px-4 py-2.5 text-right">Prévus</th>
                      <th className="px-4 py-2.5 text-right">Présents</th>
                      <th className="px-4 py-2.5 text-right">Présence</th>
                      <th className="px-4 py-2.5 text-right">Pitchés</th>
                      <th className="px-4 py-2.5 text-right">Pitch</th>
                      <th className="px-4 py-2.5 text-right">Ventes</th>
                      <th className="px-4 py-2.5 text-right">Closing</th>
                      <th className="px-4 py-2.5 text-right">Cash</th>
                      <th className="px-4 py-2.5 text-right">Valeur</th>
                      <th className="px-4 py-2.5 text-left">Notes</th>
                      <th className="px-4 py-2.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {filtrees.map(e => (
                      <tr key={e.id} className="hover:bg-gray-50/50 transition-colors">
                        <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">{formatDate(e.entry_date, MOIS_COURT)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-gray-600">{e.scheduled_calls}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-gray-600">{e.show_calls}</td>
                        <td className="px-4 py-3 text-right"><PctBadge value={pct(e.show_calls, e.scheduled_calls)} /></td>
                        <td className="px-4 py-3 text-right tabular-nums text-gray-600">{e.pitch_calls}</td>
                        <td className="px-4 py-3 text-right"><PctBadge value={pct(e.pitch_calls, e.show_calls)} /></td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-800">{e.closes}</td>
                        <td className="px-4 py-3 text-right"><PctBadge value={pct(e.closes, e.pitch_calls)} bold /></td>
                        <td className="px-4 py-3 text-right tabular-nums text-blue-700 font-medium">
                          {e.cash_collected > 0 ? dollar(e.cash_collected) : <span className="text-gray-300">—</span>}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-gray-600">
                          {e.revenue > 0 ? dollar(e.revenue) : <span className="text-gray-300">—</span>}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-400 max-w-[120px] truncate">{e.notes ?? '—'}</td>
                        <td className="px-4 py-3 text-right">
                          <button onClick={() => setModalEntry(e)} title="Modifier" className="p-1.5 text-gray-200 hover:text-violet-600 hover:bg-violet-50 rounded transition-colors">
                            <Pencil size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-gray-100 bg-gray-50/50 font-semibold text-gray-700 text-xs">
                      <td className="px-4 py-3 text-gray-500 uppercase tracking-wide">Totaux</td>
                      <td className="px-4 py-3 text-right tabular-nums">{kpis.scheduled}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{kpis.shows}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={kpis.showRate} /></td>
                      <td className="px-4 py-3 text-right tabular-nums">{kpis.pitches}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={kpis.pitchRate} /></td>
                      <td className="px-4 py-3 text-right tabular-nums">{kpis.closes}</td>
                      <td className="px-4 py-3 text-right"><PctBadge value={kpis.closeRate} bold /></td>
                      <td className="px-4 py-3 text-right tabular-nums text-blue-700">{dollar(kpis.cash_collected)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{dollar(kpis.revenue)}</td>
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ── Tab: Deals ────────────────────────────────────────────── */}
      {tab === 'deals' && (
        <>
          {/* KPI summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-4">
              <p className="text-xs text-gray-400 mb-1">Deals signés</p>
              <p className="text-[26px] font-semibold text-gray-900 tabular-nums tracking-tight">{dealKpis.count}</p>
              <p className="text-xs text-gray-400 mt-0.5">
                <span className="text-amber-600">⚡ {dealKpis.spot}</span> · <span className="text-blue-600">🔄 {dealKpis.fu}</span>
              </p>
            </div>
            <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-4">
              <p className="text-xs text-gray-400 mb-1">Valeur totale</p>
              <p className="text-[26px] font-semibold text-gray-900 tabular-nums tracking-tight">{dollar(dealKpis.total)}</p>
              <p className="text-xs text-gray-400 mt-0.5">Montant des deals</p>
            </div>
            <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-4">
              <p className="text-xs text-gray-400 mb-1">Cash collecté</p>
              <p className="text-[26px] font-semibold text-blue-700 tabular-nums tracking-tight">{dollar(dealKpis.collected)}</p>
              <p className="text-xs text-gray-400 mt-0.5">Reçu en caisse</p>
            </div>
            <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-4">
              <p className="text-xs text-gray-400 mb-1">À collecter</p>
              <p className={cn('text-[26px] font-semibold tabular-nums tracking-tight', dealKpis.total - dealKpis.collected > 0 ? 'text-amber-600' : 'text-gray-300')}>
                {dollar(Math.max(0, dealKpis.total - dealKpis.collected))}
              </p>
              <p className="text-xs text-gray-400 mt-0.5">Reste à encaisser</p>
            </div>
          </div>

          {/* Deals table */}
          <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-3">
              <h3 className="text-sm font-semibold text-gray-900">Mes deals</h3>
              <span className="text-xs text-gray-400 bg-gray-50 px-2 py-0.5 rounded-full">{filteredDeals.length} deal{filteredDeals.length !== 1 ? 's' : ''}</span>
            </div>

            {filteredDeals.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <p className="text-sm text-gray-400">Aucun deal pour cette période</p>
                <button onClick={() => setModalDeal(true)} className="mt-3 text-xs text-violet-600 hover:underline">
                  + Ajouter un deal
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm [&_td]:whitespace-nowrap">
                  <thead>
                    <tr className="border-b border-gray-100 text-xs font-medium text-gray-400 uppercase tracking-wide">
                      <th className="px-4 py-2.5 text-left">Date</th>
                      <th className="px-4 py-2.5 text-left">Client</th>
                      <th className="px-4 py-2.5 text-right">Montant</th>
                      <th className="px-4 py-2.5 text-right">Cash collecté</th>
                      <th className="px-4 py-2.5 text-right">Reste</th>
                      <th className="px-4 py-2.5 text-center">Type</th>
                      <th className="px-4 py-2.5 text-left">Méthode</th>
                      <th className="px-4 py-2.5 text-left">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {filteredDeals.map(d => {
                      const reste = Math.max(0, d.montant_courant - d.collected)
                      return (
                        <tr key={d.id} className="hover:bg-gray-50/50 transition-colors">
                          <td className="px-4 py-3 text-gray-500 text-xs whitespace-nowrap">{formatDate(d.entry_date, MOIS_COURT)}</td>
                          <td className="px-4 py-3 font-medium text-gray-800">{d.client_name ?? <span className="text-gray-300">—</span>}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-gray-700">{dollar(d.montant_courant)}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-blue-700 font-medium">{dollar(d.collected)}</td>
                          <td className="px-4 py-3 text-right tabular-nums">
                            {reste > 0 ? <span className="text-amber-600 font-medium">{dollar(reste)}</span> : <span className="text-green-600 text-xs">✓ Payé</span>}
                          </td>
                          <td className="px-4 py-3 text-center"><CloseTypeBadge type={d.close_type} /></td>
                          <td className="px-4 py-3 text-xs text-gray-500 capitalize">{d.methode ?? <span className="text-gray-300">—</span>}</td>
                          <td className="px-4 py-3 text-xs text-gray-400 max-w-[120px] truncate">{d.notes ?? '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-gray-100 bg-gray-50/50 text-xs font-semibold text-gray-700">
                      <td colSpan={2} className="px-4 py-3 text-gray-500 uppercase tracking-wide">Totaux</td>
                      <td className="px-4 py-3 text-right tabular-nums">{dollar(dealKpis.total)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-blue-700">{dollar(dealKpis.collected)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-amber-600">{dollar(Math.max(0, dealKpis.total - dealKpis.collected))}</td>
                      <td colSpan={3} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ── Tab: Récurrents ───────────────────────────────────────── */}
      {tab === 'recurrents' && (
        <>
          {/* KPI cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-4">
              <p className="text-xs text-gray-400 mb-1">Deals actifs</p>
              <p className="text-[26px] font-semibold text-gray-900 tabular-nums tracking-tight">{recurKpis.activeCount}</p>
              <p className="text-xs text-gray-400 mt-0.5">{recurrents.length} au total</p>
            </div>
            <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-4">
              <p className="text-xs text-gray-400 mb-1">Mensuel total</p>
              <p className="text-[26px] font-semibold text-gray-900 tabular-nums tracking-tight">{dollar(recurKpis.mensuelTotal)}</p>
              <p className="text-xs text-gray-400 mt-0.5">Deals actifs</p>
            </div>
            <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-4">
              <p className="text-xs text-gray-400 mb-1">Reçu</p>
              <p className="text-[26px] font-semibold text-green-700 tabular-nums tracking-tight">{dollar(recurKpis.totalReceived)}</p>
              <p className="text-xs text-gray-400 mt-0.5">{recurKpis.receivedCount} versement{recurKpis.receivedCount !== 1 ? 's' : ''}</p>
            </div>
            <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-4">
              <p className="text-xs text-gray-400 mb-1">En attente</p>
              <p className={cn('text-[26px] font-semibold tabular-nums tracking-tight', recurKpis.totalPending > 0 ? 'text-amber-600' : 'text-gray-300')}>
                {dollar(recurKpis.totalPending)}
              </p>
              <p className="text-xs text-gray-400 mt-0.5">{recurKpis.pendingCount} versement{recurKpis.pendingCount !== 1 ? 's' : ''}</p>
            </div>
          </div>

          {/* Occurrences table */}
          <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-3">
              <h3 className="text-sm font-semibold text-gray-900">Versements sur la période</h3>
              <span className="text-xs text-gray-400 bg-gray-50 px-2 py-0.5 rounded-full">{filteredOccs.length} versement{filteredOccs.length !== 1 ? 's' : ''}</span>
            </div>

            {filteredOccs.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <p className="text-sm text-gray-400">Aucun versement pour cette période</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm [&_td]:whitespace-nowrap">
                  <thead>
                    <tr className="border-b border-gray-100 text-xs font-medium text-gray-400 uppercase tracking-wide">
                      <th className="px-4 py-2.5 text-left">Date attendue</th>
                      <th className="px-4 py-2.5 text-left">Client</th>
                      <th className="px-4 py-2.5 text-right">Montant</th>
                      <th className="px-4 py-2.5 text-left">Statut / Action</th>
                      <th className="px-4 py-2.5 text-right">Reçu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {[...filteredOccs].sort((a, b) => a.date_attendue.localeCompare(b.date_attendue)).map(o => (
                      <RecuOccRow key={o.id} occ={o} />
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-gray-100 bg-gray-50/50 text-xs font-semibold text-gray-700">
                      <td colSpan={2} className="px-4 py-3 text-gray-500 uppercase tracking-wide">Totaux</td>
                      <td className="px-4 py-3 text-right tabular-nums">{dollar(filteredOccs.reduce((s, o) => s + o.montant_attendu, 0))}</td>
                      <td />
                      <td className="px-4 py-3 text-right tabular-nums text-green-700">{dollar(recurKpis.totalReceived)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>

          {/* Deals summary */}
          <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100">
              <h3 className="text-sm font-semibold text-gray-900">Mes deals récurrents</h3>
            </div>
            {recurrents.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-gray-400">Aucun deal récurrent</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm [&_td]:whitespace-nowrap">
                  <thead>
                    <tr className="border-b border-gray-100 text-xs font-medium text-gray-400 uppercase tracking-wide">
                      <th className="px-4 py-2.5 text-left">Client</th>
                      <th className="px-4 py-2.5 text-right">$/mois</th>
                      <th className="px-4 py-2.5 text-right">Début</th>
                      <th className="px-4 py-2.5 text-right">Progression</th>
                      <th className="px-4 py-2.5 text-center">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {recurrents.map(d => {
                      const total   = d.recurring_occurrences.length
                      const recu    = d.recurring_occurrences.filter(o => o.recu).length
                      return (
                        <tr key={d.id} className="hover:bg-gray-50/50 transition-colors">
                          <td className="px-4 py-3 font-medium text-gray-800">{d.client_name}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-gray-700">{dollar(d.montant_mensuel)}</td>
                          <td className="px-4 py-3 text-right text-xs text-gray-500 whitespace-nowrap">{formatDate(d.date_debut, MOIS_COURT)}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <div className="w-20 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                                <div className="h-full bg-green-500 rounded-full" style={{ width: total > 0 ? `${(recu / total) * 100}%` : '0%' }} />
                              </div>
                              <span className="text-xs text-gray-500 tabular-nums">{recu}/{total}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center">
                            {d.actif
                              ? <span className="text-xs px-2 py-0.5 rounded-full bg-green-50 text-green-700 ring-1 ring-green-200">Actif</span>
                              : <span className="text-xs px-2 py-0.5 rounded-full bg-gray-50 text-gray-400 ring-1 ring-gray-200">Terminé</span>
                            }
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ── Tab: Follow up ────────────────────────────────────────── */}
      {tab === 'followup' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">
              {fuActif.length} actif{fuActif.length !== 1 ? 's' : ''}
              {fuOverdue > 0 && <span className="text-red-500 font-medium"> · {fuOverdue} en retard</span>}
              {fuDone.length > 0 && <> · {fuDone.length} fait{fuDone.length !== 1 ? 's' : ''}</>}
            </p>
            <button
              onClick={() => setFuShowForm(v => !v)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium rounded-full transition-colors"
            >
              <Plus size={13} />
              Ajouter
            </button>
          </div>

          <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
            {fuShowForm && <FuAddForm onDone={() => setFuShowForm(false)} />}

            {fuActif.length === 0 && !fuShowForm ? (
              <div className="py-10 text-center">
                <UserSearch size={28} className="mx-auto text-gray-200 mb-2" />
                <p className="text-sm text-gray-400">Aucun follow up actif</p>
                <button onClick={() => setFuShowForm(true)} className="mt-3 text-xs text-violet-600 hover:underline">
                  + Ajouter un prospect
                </button>
              </div>
            ) : (
              fuActif.map(p => <FuRow key={p.id} p={p} />)
            )}
          </div>

          {fuDone.length > 0 && (
            <div>
              <button
                onClick={() => setFuShowDone(v => !v)}
                className="text-xs text-gray-400 hover:text-gray-600 transition-colors mb-2"
              >
                {fuShowDone ? '▲' : '▼'} Complétés ({fuDone.length})
              </button>
              {fuShowDone && (
                <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
                  {fuDone.map(p => <FuRow key={p.id} p={p} />)}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {modalEntry !== null && (
        <ModalEntree
          entry={modalEntry === 'new' ? null : modalEntry}
          userId={userId}
          onClose={() => setModalEntry(null)}
        />
      )}
      {modalDeal && <ModalDeal setters={setters} onClose={() => setModalDeal(false)} />}
    </div>
  )
}
