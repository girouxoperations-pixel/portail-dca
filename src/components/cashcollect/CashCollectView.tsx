'use client'

import { useState, useTransition, useMemo } from 'react'
import { Plus, Pencil, Trash2, Wallet, TrendingDown, Zap, RefreshCw, X, RefreshCcw, Search, Monitor, Film, XCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  creerCashCollect, modifierCashEntry, supprimerCashCollect, ajouterVersementNouveauRecurrent,
} from '@/app/(portal)/cashcollect/actions'
import { encaisserProchainVersement } from '@/app/(portal)/recurrents/actions'
import { MOIS_FR, MOIS_COURT, PALIERS, dollar, currentMonthKey, formatDate, getPalier } from '@/lib/constants'
import MetricCard  from '@/components/ui/MetricCard'
import MonthFilter from '@/components/ui/MonthFilter'
import Modal       from '@/components/ui/Modal'
import BonusCard   from '@/components/ui/BonusCard'
import PageHeader  from '@/components/layout/PageHeader'

// ── Types ─────────────────────────────────────────────────────────────

interface CashEntry {
  id: string
  entry_date: string
  client_name: string | null
  montant_courant: number
  collected: number
  a_collecter: number
  close_type: string | null
  methode: string | null
  set_by: string | null
  closed_by: string | null
  month: number | null
  year: number | null
  notes: string | null
  source_type: 'webi' | 'vsl' | null
}

const TYPE_CONFIG: Record<string, { label: string; cls: string }> = {
  on_the_spot: { label: 'On the Spot', cls: 'bg-amber-50 text-amber-700'   },
  follow_up:   { label: 'Follow Up',   cls: 'bg-blue-50 text-blue-700'     },
  recurring:   { label: 'Récurrent',   cls: 'bg-violet-50 text-violet-700' },
}

interface Profil {
  id: string
  full_name: string | null
}

// ── Helpers ───────────────────────────────────────────────────────────

const METHODES = ['Interac', 'Crédit', 'Financement']

const INPUT_CLS =
  'w-full px-3 py-2.5 rounded-[12px] border border-black/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-violet-500'

// ── Section bonus ──────────────────────────────────────────────────────

function SectionBonus({
  closers, setters, filtrees, onEditEntry,
}: {
  closers:     Profil[]
  setters:     Profil[]
  filtrees:    CashEntry[]
  onEditEntry: (entry: CashEntry) => void
}) {
  const [selectedId,   setSelectedId]   = useState<string | null>(null)
  const [selectedRole, setSelectedRole] = useState<'closer' | 'setter' | null>(null)

  const closerCash = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of filtrees) {
      if (e.closed_by) m.set(e.closed_by, (m.get(e.closed_by) ?? 0) + (e.collected ?? 0))
    }
    return m
  }, [filtrees])

  const setterCash = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of filtrees) {
      if (e.set_by) m.set(e.set_by, (m.get(e.set_by) ?? 0) + (e.collected ?? 0))
    }
    return m
  }, [filtrees])

  const bonusClosers = closers
    .map(p => ({ id: p.id, nom: p.full_name ?? 'Inconnu', collected: closerCash.get(p.id) ?? 0, palier: getPalier(closerCash.get(p.id) ?? 0) }))
    .sort((a, b) => b.collected - a.collected)

  const bonusSetters = setters
    .map(p => ({ id: p.id, nom: p.full_name ?? 'Inconnu', collected: setterCash.get(p.id) ?? 0, palier: getPalier(setterCash.get(p.id) ?? 0) }))
    .sort((a, b) => b.collected - a.collected)

  function handleSelect(id: string, role: 'closer' | 'setter') {
    if (selectedId === id && selectedRole === role) {
      setSelectedId(null); setSelectedRole(null)
    } else {
      setSelectedId(id); setSelectedRole(role)
    }
  }

  const memberDeals = useMemo(() => {
    if (!selectedId || !selectedRole) return []
    return filtrees.filter(e =>
      selectedRole === 'closer' ? e.closed_by === selectedId : e.set_by === selectedId,
    ).sort((a, b) => (b.entry_date ?? '').localeCompare(a.entry_date ?? ''))
  }, [filtrees, selectedId, selectedRole])

  const selectedNom = useMemo(() => {
    if (!selectedId) return null
    const list = selectedRole === 'closer' ? closers : setters
    return list.find(p => p.id === selectedId)?.full_name ?? null
  }, [selectedId, selectedRole, closers, setters])

  return (
    <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
      <div className="px-5 py-4 border-b border-gray-100">
        <h3 className="text-sm font-semibold text-gray-900">Bonus automatiques — ce mois</h3>
        <p className="text-xs text-gray-400 mt-0.5">
          Paliers : 50 k$ → 700$/350$ · 70 k$ → 1 000$/500$ · 85 k$ → 1 200$/600$ ·
          100 k$ → 1 500$/750$ · 130 k$ → 1 800$/900$
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-gray-50">
        <div className="px-5">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide py-3">Closers</p>
          {bonusClosers.length === 0
            ? <p className="text-sm text-gray-400 pb-4">Aucune donnée</p>
            : bonusClosers.map(b => (
                <BonusCard
                  key={b.id} nom={b.nom} collected={b.collected} palier={b.palier} type="closer"
                  onClick={() => handleSelect(b.id, 'closer')}
                  isSelected={selectedId === b.id && selectedRole === 'closer'}
                />
              ))
          }
        </div>
        <div className="px-5">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide py-3">Setters</p>
          {bonusSetters.length === 0
            ? <p className="text-sm text-gray-400 pb-4">Aucune donnée</p>
            : bonusSetters.map(b => (
                <BonusCard
                  key={b.id} nom={b.nom} collected={b.collected} palier={b.palier} type="setter"
                  onClick={() => handleSelect(b.id, 'setter')}
                  isSelected={selectedId === b.id && selectedRole === 'setter'}
                />
              ))
          }
        </div>
      </div>

      {/* ── Drill-down deals du membre ── */}
      {selectedId && (
        <div className="border-t border-violet-100 bg-violet-50/20">
          <div className="px-5 py-3 flex items-center justify-between border-b border-violet-100">
            <div>
              <p className="text-sm font-semibold text-violet-800">
                {selectedNom} — {selectedRole === 'closer' ? 'Closer' : 'Setter'}
              </p>
              <p className="text-xs text-violet-500 mt-0.5">
                {memberDeals.length} deal{memberDeals.length !== 1 ? 's' : ''}
                {' · '}
                <span className="font-semibold">{dollar(memberDeals.reduce((s, e) => s + e.collected, 0))}</span> collecté
              </p>
            </div>
            <button onClick={() => { setSelectedId(null); setSelectedRole(null) }} className="text-gray-300 hover:text-gray-500 transition-colors">
              <X size={14} />
            </button>
          </div>
          {memberDeals.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-gray-400">Aucun deal pour ce membre cette période</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-violet-50/60 text-xs font-medium text-violet-400 uppercase tracking-wide">
                    <th className="px-4 py-2.5 text-left whitespace-nowrap">Date</th>
                    <th className="px-4 py-2.5 text-left">Client</th>
                    <th className="px-4 py-2.5 text-right whitespace-nowrap">Montant ($)</th>
                    <th className="px-4 py-2.5 text-right whitespace-nowrap">Collecté ($)</th>
                    <th className="px-4 py-2.5 text-left">Notes</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-violet-50">
                  {memberDeals.map(e => (
                    <tr key={e.id} className="hover:bg-violet-50/40 transition-colors">
                      <td className="px-4 py-2.5 text-xs text-gray-500 whitespace-nowrap">{formatDate(e.entry_date, MOIS_COURT)}</td>
                      <td className="px-4 py-2.5 font-medium text-gray-800 max-w-[140px] truncate">{e.client_name ?? '—'}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-gray-700">{dollar(e.montant_courant)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-blue-700">{dollar(e.collected)}</td>
                      <td className="px-4 py-2.5 text-xs text-gray-400 max-w-[120px] truncate">{e.notes ?? '—'}</td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          onClick={() => onEditEntry(e)}
                          className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-violet-600 bg-violet-100 hover:bg-violet-200 rounded transition-colors ml-auto"
                        >
                          <Pencil size={10} />Modifier
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-violet-100 bg-violet-50/50 font-semibold text-sm">
                    <td className="px-4 py-2.5 text-xs text-gray-500 uppercase tracking-wide" colSpan={2}>Total</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-gray-700">{dollar(memberDeals.reduce((s, e) => s + e.montant_courant, 0))}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-blue-700">{dollar(memberDeals.reduce((s, e) => s + e.collected, 0))}</td>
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

// ── Modal ajout ───────────────────────────────────────────────────────

function ModalAjout({ closers, setters, csmMembers, onClose }: { closers: Profil[]; setters: Profil[]; csmMembers: Profil[]; onClose: () => void }) {
  const [pending, startTransition] = useTransition()
  const today = new Date().toISOString().slice(0, 10)

  const [versementsMode, setVersementsMode] = useState<'1' | '2' | '3' | 'autre'>('1')
  const [autreDates,     setAutreDates]     = useState<string[]>([''])
  const [autreAmounts,   setAutreAmounts]   = useState<number[]>([0, 0])
  const [entryDate,      setEntryDate]      = useState(today)
  const [montant,        setMontant]        = useState(0)
  const [isFinancement,  setIsFinancement]  = useState(false)
  const [submitError,    setSubmitError]    = useState<string | null>(null)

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
    setSubmitError(null)
    const fd = new FormData(e.currentTarget)
    if (!isFinancement && versements > 1) {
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
      try {
        await creerCashCollect(fd)
        onClose()
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Erreur lors de la création')
      }
    })
  }

  return (
    <Modal titre="Nouveau deal" onClose={onClose} scrollable>
      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Date du deal</label>
            <input
              name="entry_date" type="date" required
              value={entryDate} onChange={e => setEntryDate(e.target.value)}
              className={INPUT_CLS}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Méthode de paiement</label>
            <select name="methode" className={INPUT_CLS}>
              <option value="">— Aucune —</option>
              {METHODES.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Nom du client</label>
            <input name="client_name" placeholder="Marie Tremblay" className={INPUT_CLS} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Date d&apos;onboarding</label>
            <input name="onboarding_date" type="date" className={INPUT_CLS} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Téléphone</label>
            <input name="client_phone" type="tel" placeholder="+1 (514) 000-0000" className={INPUT_CLS} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Email</label>
            <input name="client_email" type="email" placeholder="client@exemple.com" className={INPUT_CLS} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Montant du deal ($)</label>
            <input
              name="montant_courant" type="number" min="0" step="0.01" required
              value={montant || ''}
              onChange={e => setMontant(Number(e.target.value))}
              placeholder="4000"
              className={INPUT_CLS}
            />
          </div>
          {!isFinancement && (
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Versements</label>
            <div className="flex rounded-lg border border-gray-200 overflow-hidden text-sm">
              {(['1', '2', '3', 'autre'] as const).map((n, i) => (
                <button
                  key={n} type="button"
                  onClick={() => { setVersementsMode(n); if (n === 'autre') { setAutreDates(['']); setAutreAmounts([0, 0]) } }}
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
          </div>
          )}
        </div>

        {/* Plan de versements */}
        {versements > 1 && (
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
                      onChange={ev => { const next = [...autreAmounts]; next[0] = Number(ev.target.value); setAutreAmounts(next) }}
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
                          type="date" value={date}
                          onChange={e => { const next = [...autreDates]; next[i] = e.target.value; setAutreDates(next) }}
                          required
                          className="px-2 py-1.5 rounded border border-violet-200 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-violet-500"
                        />
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <label className="text-[11px] text-violet-600 font-medium">Montant ($)</label>
                        <input
                          type="number" min="0" step="0.01" placeholder="0.00"
                          value={autreAmounts[i + 1] || ''}
                          onChange={ev => { const next = [...autreAmounts]; next[i + 1] = Number(ev.target.value); setAutreAmounts(next) }}
                          required
                          className="px-2 py-1.5 rounded border border-violet-200 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-violet-500 tabular-nums"
                        />
                      </div>
                    </div>
                    {autreDates.length > 1 && (
                      <button type="button"
                        onClick={() => { setAutreDates(autreDates.filter((_, j) => j !== i)); setAutreAmounts(autreAmounts.filter((_, j) => j !== i + 1)) }}
                        className="text-gray-300 hover:text-red-400 transition-colors shrink-0"
                      ><X size={13} /></button>
                    )}
                  </div>
                ))}
                <button type="button"
                  onClick={() => { setAutreDates([...autreDates, '']); setAutreAmounts([...autreAmounts, 0]) }}
                  className="flex items-center gap-1 text-xs font-semibold text-violet-600 hover:text-violet-800 transition-colors"
                >
                  <Plus size={12} />Ajouter un versement
                </button>
              </>
            ) : (
              <>
            {/* Versement 1 : aujourd'hui */}
            <div className="flex items-center justify-between text-sm">
              <div className="flex items-center gap-2">
                <span className="text-green-500 font-bold">✓</span>
                <span className="font-medium text-violet-800">
                  Aujourd&apos;hui ({versementDates[0]?.label ?? entryDate})
                </span>
              </div>
              <span className="font-semibold tabular-nums text-violet-900">{dollar(versementAmount)}</span>
            </div>
              {/* Versements suivants — date à choisir (mode 2× ou 3×) */}
              {Array.from({ length: versements - 1 }, (_, i) => {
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
              })}
              </>
            )}

            <div className="pt-1 border-t border-violet-100">
              <label className="text-[11px] text-violet-600 font-semibold block mb-1">Méthode de paiement <span className="text-red-400">*</span></label>
              <select name="methode_paiement" required
                className="w-full px-2 py-1.5 rounded border border-violet-200 bg-white text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-violet-500">
                <option value="" disabled selected>— Choisir —</option>
                <option value="carte">💳 Carte de crédit</option>
                <option value="virement">🏦 Virement</option>
              </select>
              <p className="text-[11px] text-violet-500 mt-1">Ces dates apparaîtront dans l&apos;onglet Récurrents comme rappel de contact.</p>
            </div>
          </div>
        )}

        {versementsMode === '1' && (
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Déjà collecté ($)</label>
            <input name="collected" type="number" min="0" step="0.01" defaultValue="0" className={INPUT_CLS} />
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Closer</label>
            <select name="closed_by" className={INPUT_CLS}>
              <option value="">— Aucun —</option>
              {closers.map(c => <option key={c.id} value={c.id}>{c.full_name ?? c.id}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Setter</label>
            <select name="set_by" className={INPUT_CLS}>
              <option value="">— Aucun —</option>
              {setters.map(s => <option key={s.id} value={s.id}>{s.full_name ?? s.id}</option>)}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">CSM</label>
          <select name="csm_id" className={INPUT_CLS}>
            <option value="">— Aucune CSM —</option>
            {csmMembers.map(m => <option key={m.id} value={m.id}>{m.full_name ?? m.id}</option>)}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Source</label>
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
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Notes (optionnel)</label>
          <textarea name="notes" rows={2} placeholder="Remarques..." className={`${INPUT_CLS} resize-none`} />
        </div>

        <label className="flex items-center gap-2.5 cursor-pointer select-none rounded-full border border-gray-200 px-3 py-2.5 hover:bg-gray-50 transition-colors">
          <input
            type="hidden" name="is_financement" value={isFinancement ? 'true' : ''}
          />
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

        {submitError && (
          <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">{submitError}</p>
        )}

        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose}
            className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors">
            Annuler
          </button>
          <button type="submit" disabled={pending}
            className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-full transition-colors disabled:opacity-60">
            {pending ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ── Modal modifier deal complet ────────────────────────────────────────

function ModalModifier({ entry, closers, setters, onClose }: { entry: CashEntry; closers: Profil[]; setters: Profil[]; onClose: () => void }) {
  const [collected, setCollected] = useState(entry.collected)
  const [montant,   setMontant]   = useState(entry.montant_courant)
  const [pending, startTransition] = useTransition()
  const aCollecter = Math.max(0, montant - collected)

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await modifierCashEntry(entry.id, fd)
      onClose()
    })
  }

  return (
    <Modal titre="Modifier le deal" onClose={onClose} scrollable>
      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Date du deal</label>
            <input name="entry_date" type="date" required defaultValue={entry.entry_date?.slice(0, 10)} className={INPUT_CLS} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Méthode de paiement</label>
            <select name="methode" defaultValue={entry.methode ?? ''} className={INPUT_CLS}>
              <option value="">— Aucune —</option>
              {METHODES.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Nom du client</label>
          <input name="client_name" defaultValue={entry.client_name ?? ''} className={INPUT_CLS} />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Montant du deal ($)</label>
            <input name="montant_courant" type="number" min="0" step="0.01" required
              value={montant} onChange={e => setMontant(Number(e.target.value))} className={INPUT_CLS} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Déjà collecté ($)</label>
            <input name="collected" type="number" min="0" step="0.01"
              value={collected} onChange={e => setCollected(Number(e.target.value))} className={INPUT_CLS} />
          </div>
        </div>

        <div className={cn(
          'rounded-lg px-4 py-3 flex items-center justify-between',
          aCollecter > 0 ? 'bg-red-50' : 'bg-green-50',
        )}>
          <span className="text-xs font-medium text-gray-600">Reste à collecter</span>
          <span className={cn('text-sm font-bold tabular-nums', aCollecter > 0 ? 'text-red-600' : 'text-green-600')}>
            {dollar(aCollecter)}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Closer</label>
            <select name="closed_by" defaultValue={entry.closed_by ?? ''} className={INPUT_CLS}>
              <option value="">— Aucun —</option>
              {closers.map(c => <option key={c.id} value={c.id}>{c.full_name ?? c.id}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Setter</label>
            <select name="set_by" defaultValue={entry.set_by ?? ''} className={INPUT_CLS}>
              <option value="">— Aucun —</option>
              {setters.map(s => <option key={s.id} value={s.id}>{s.full_name ?? s.id}</option>)}
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Source</label>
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
                <input type="radio" name="source_type" value={value} defaultChecked={entry.source_type === value} className="sr-only" />
                <Icon size={13} />{label}
              </label>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Notes (optionnel)</label>
          <textarea name="notes" rows={2} defaultValue={entry.notes ?? ''} className={`${INPUT_CLS} resize-none`} />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors">Annuler</button>
          <button type="submit" disabled={pending}
            className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-full transition-colors disabled:opacity-60"
          >
            {pending ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ── Modal versement récurrent ─────────────────────────────────────────

interface RecurringDeal {
  id: string
  client_name: string
  montant_mensuel: number
  closer_id: string | null
  setter_id: string | null
}

function ModalVersementRecurrent({ closers, setters, recurringDeals, onClose }: {
  closers:       Profil[]
  setters:       Profil[]
  recurringDeals: RecurringDeal[]
  onClose:       () => void
}) {
  const [mode, setMode]           = useState<'existant' | 'nouveau'>('existant')
  const [selectedDeal, setSelectedDeal] = useState<RecurringDeal | null>(recurringDeals[0] ?? null)
  const [montant, setMontant]     = useState(selectedDeal?.montant_mensuel ?? 0)
  const [pending, startT]         = useTransition()
  const [error, setError]         = useState<string | null>(null)
  const [success, setSuccess]     = useState(false)
  const today = new Date().toISOString().slice(0, 10)

  function handleSelectDeal(id: string) {
    const d = recurringDeals.find(r => r.id === id) ?? null
    setSelectedDeal(d)
    setMontant(d?.montant_mensuel ?? 0)
  }

  function handleExistant() {
    if (!selectedDeal) return
    startT(async () => {
      try {
        await encaisserProchainVersement(selectedDeal.id, montant)
        setSuccess(true)
        setTimeout(() => { onClose() }, 1000)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Erreur')
      }
    })
  }

  function handleNouveau(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startT(async () => {
      try {
        await ajouterVersementNouveauRecurrent(fd)
        setSuccess(true)
        setTimeout(() => { onClose() }, 1000)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur')
      }
    })
  }

  if (success) {
    return (
      <Modal titre="Versement récurrent" onClose={onClose}>
        <div className="p-10 text-center">
          <p className="text-green-600 font-semibold text-sm">Versement enregistré ✓</p>
        </div>
      </Modal>
    )
  }

  return (
    <Modal titre="Versement récurrent" onClose={onClose} scrollable>
      {/* Toggle mode */}
      <div className="px-6 pt-5 pb-4">
        <div className="flex rounded-lg border border-gray-200 overflow-hidden text-sm">
          {(['existant', 'nouveau'] as const).map((m, i) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cn(
                'flex-1 py-2.5 font-medium transition-colors',
                i > 0 && 'border-l border-gray-200',
                mode === m ? 'bg-violet-600 text-white' : 'text-gray-500 hover:bg-gray-50',
              )}
            >
              {m === 'existant' ? 'Deal existant' : 'Nouveau client'}
            </button>
          ))}
        </div>
      </div>

      {/* Existant */}
      {mode === 'existant' && (
        <div className="px-6 pb-6 space-y-4">
          {recurringDeals.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-4">Aucun deal récurrent actif</p>
          ) : (
            <>
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-gray-700">Client récurrent</label>
                <select
                  value={selectedDeal?.id ?? ''}
                  onChange={e => handleSelectDeal(e.target.value)}
                  className={INPUT_CLS}
                >
                  {recurringDeals.map(d => (
                    <option key={d.id} value={d.id}>{d.client_name}</option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium text-gray-700">Montant reçu ($)</label>
                <input
                  type="number" min="0" step="0.01"
                  value={montant}
                  onChange={e => setMontant(Number(e.target.value))}
                  className={INPUT_CLS}
                />
              </div>
              {error && <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
              <div className="flex justify-end gap-3 pt-1">
                <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors">Annuler</button>
                <button
                  type="button"
                  onClick={handleExistant}
                  disabled={pending || !selectedDeal}
                  className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-full transition-colors disabled:opacity-60"
                >
                  {pending ? 'Enregistrement…' : 'Encaisser'}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Nouveau */}
      {mode === 'nouveau' && (
        <form onSubmit={handleNouveau} className="px-6 pb-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-gray-700">Date</label>
              <input name="entry_date" type="date" defaultValue={today} required className={INPUT_CLS} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-gray-700">Montant reçu ($)</label>
              <input name="montant" type="number" min="0" step="0.01" required defaultValue="0" className={INPUT_CLS} />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Nom du client</label>
            <input name="client_name" required placeholder="Marie Tremblay" className={INPUT_CLS} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-gray-700">Closer</label>
              <select name="closed_by" className={INPUT_CLS}>
                <option value="">— Aucun —</option>
                {closers.map(c => <option key={c.id} value={c.id}>{c.full_name}</option>)}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-gray-700">Setter</label>
              <select name="set_by" className={INPUT_CLS}>
                <option value="">— Aucun —</option>
                {setters.map(s => <option key={s.id} value={s.id}>{s.full_name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Notes (optionnel)</label>
            <input name="notes" placeholder="Remarques…" className={INPUT_CLS} />
          </div>
          {error && <p className="text-xs text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex justify-end gap-3 pt-1">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors">Annuler</button>
            <button type="submit" disabled={pending} className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-full transition-colors disabled:opacity-60">
              {pending ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}

// ── DealRow ───────────────────────────────────────────────────────────

function DealRow({ e, profileMap, pending, isAdmin, onEdit, onDelete }: {
  e: CashEntry
  profileMap: Map<string, string>
  pending: boolean
  isAdmin: boolean
  onEdit: () => void
  onDelete: () => void
}) {
  const sourceBadge = e.source_type === 'webi'
    ? <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-50 text-sky-600"><Monitor size={9} />Webi</span>
    : e.source_type === 'vsl'
    ? <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-purple-50 text-purple-600"><Film size={9} />VSL</span>
    : null

  return (
    <tr className="hover:bg-gray-50/50 transition-colors">
      <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{formatDate(e.entry_date, MOIS_COURT)}</td>
      <td className="px-4 py-3 max-w-[140px]">
        <div className="font-medium text-gray-800 truncate">{e.client_name ?? '—'}</div>
        {sourceBadge && <div className="mt-0.5">{sourceBadge}</div>}
      </td>
      <td className="px-4 py-3 text-right tabular-nums font-medium text-gray-800">{dollar(e.montant_courant)}</td>
      <td className="px-4 py-3 text-right tabular-nums text-blue-700">{dollar(e.collected)}</td>
      <td className="px-4 py-3 text-right tabular-nums">
        <span className={cn('font-medium', (e.a_collecter ?? 0) > 0 ? 'text-red-600' : 'text-gray-400')}>
          {dollar(e.a_collecter ?? 0)}
        </span>
      </td>
      <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{e.methode ?? '—'}</td>
      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{e.set_by    ? (profileMap.get(e.set_by)    ?? '—') : '—'}</td>
      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{e.closed_by ? (profileMap.get(e.closed_by) ?? '—') : '—'}</td>
      <td className="px-4 py-3 text-xs text-gray-400 max-w-[120px] truncate">{e.notes ?? '—'}</td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-end gap-2">
          <button onClick={onEdit} disabled={pending} title="Modifier"
            className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-violet-600 bg-violet-50 hover:bg-violet-100 rounded transition-colors disabled:opacity-40">
            <Pencil size={10} />Modifier
          </button>
          {isAdmin && (
            <button onClick={onDelete} disabled={pending} title="Supprimer"
              className="p-1.5 text-gray-200 hover:text-red-500 hover:bg-red-50 rounded transition-colors disabled:opacity-40">
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </td>
    </tr>
  )
}

// ── Composant principal ───────────────────────────────────────────────

type ModalState = { type: 'add' } | { type: 'edit'; entry: CashEntry } | null

function isRecurring(e: CashEntry, recurringIds: Set<string>) {
  return recurringIds.has(e.id) || (e.notes?.startsWith('Récurrent') ?? false)
}

export default function CashCollectView({
  entrees, closers, setters, csmMembers, isAdmin, recurringCashIds, recurringDeals,
}: {
  entrees:          CashEntry[]
  closers:          Profil[]
  setters:          Profil[]
  csmMembers:       Profil[]
  isAdmin:          boolean
  recurringCashIds: string[]
  recurringDeals:   RecurringDeal[]
}) {
  const [moisSelect, setMoisSelect]   = useState(currentMonthKey)
  const [modal,      setModal]        = useState<ModalState>(null)
  const [versRecOpen, setVersRecOpen] = useState(false)
  const [sortBy,     setSortBy]       = useState<'date' | 'type'>('date')
  const [search,     setSearch]       = useState('')
  const [pending, startTransition]    = useTransition()

  const recurringIds = useMemo(() => new Set(recurringCashIds), [recurringCashIds])

  const profileMap = useMemo(() => {
    const all = [...closers, ...setters]
    return new Map(all.map(p => [p.id, p.full_name ?? 'Inconnu']))
  }, [closers, setters])

  const moisOptions = useMemo(() => {
    const seen = new Set<string>()
    const opts: { value: string; label: string }[] = []
    for (const e of entrees) {
      if (e.month && e.year) {
        const key = `${e.year}-${String(e.month).padStart(2, '0')}`
        if (!seen.has(key)) {
          seen.add(key)
          opts.push({ value: key, label: `${MOIS_FR[e.month - 1]} ${e.year}` })
        }
      }
    }
    return opts.sort((a, b) => b.value.localeCompare(a.value))
  }, [entrees])

  const moisOptionsWithCount = useMemo(() => moisOptions.map(o => ({
    ...o,
    count: entrees.filter(e => {
      const key = `${e.year}-${String(e.month).padStart(2, '0')}`
      return key === o.value
    }).length,
  })), [moisOptions, entrees])

  const filtrees = useMemo(() => {
    const q = search.trim().toLowerCase()
    return entrees.filter(e => {
      if (moisSelect !== 'tout') {
        const [y, m] = moisSelect.split('-').map(Number)
        if (e.year !== y || e.month !== m) return false
      }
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
  }, [entrees, moisSelect, search, profileMap])

  const { deals, recurrents, refunds } = useMemo(() => {
    const deals:      CashEntry[] = []
    const recurrents: CashEntry[] = []
    const refunds:    CashEntry[] = []
    for (const e of filtrees) {
      if (e.close_type === 'refund') refunds.push(e)
      else if (isRecurring(e, recurringIds)) recurrents.push(e)
      else deals.push(e)
    }
    return { deals, recurrents, refunds }
  }, [filtrees, recurringIds])

  const totauxDeals = useMemo(() => ({
    montant:    deals.reduce((s, e) => s + (e.montant_courant ?? 0), 0),
    collected:  deals.reduce((s, e) => s + (e.collected       ?? 0), 0),
    aCollecter: deals.reduce((s, e) => s + (e.a_collecter     ?? 0), 0),
  }), [deals])

  const sourceStats = useMemo(() => {
    const webi = deals.filter(e => e.source_type === 'webi')
    const vsl  = deals.filter(e => e.source_type === 'vsl')
    const none = deals.filter(e => !e.source_type)
    return {
      webi: { n: webi.length, cash: webi.reduce((s, e) => s + e.collected, 0) },
      vsl:  { n: vsl.length,  cash: vsl.reduce((s, e) => s + e.collected, 0)  },
      none: { n: none.length, cash: none.reduce((s, e) => s + e.collected, 0) },
    }
  }, [deals])

  const totauxRec = useMemo(() => ({
    collected: recurrents.reduce((s, e) => s + (e.collected ?? 0), 0),
  }), [recurrents])

  const totalCollecte = totauxDeals.collected + totauxRec.collected

  const dealsParType = useMemo(() => {
    const ORDER = ['on_the_spot', 'follow_up', 'recurring'] as const
    const groups = new Map<string, CashEntry[]>(ORDER.map(k => [k, []]))
    for (const e of deals) {
      const key = e.close_type ?? 'on_the_spot'
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(e)
    }
    return ORDER.map(key => ({
      key,
      label:   TYPE_CONFIG[key]?.label ?? key,
      cls:     TYPE_CONFIG[key]?.cls   ?? 'bg-gray-50 text-gray-600',
      entries: groups.get(key) ?? [],
    })).filter(g => g.entries.length > 0)
  }, [deals])

  function handleDelete(id: string) {
    if (!confirm('Supprimer ce deal ?')) return
    startTransition(async () => { await supprimerCashCollect(id) })
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">

      <PageHeader
        titre="Cash Collect"
        subtitle="Suivi des encaissements et bonus automatiques"
        action={
          <div className="flex items-center gap-2">
            <button
              onClick={() => setVersRecOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-violet-200 text-violet-700 hover:bg-violet-50 text-sm font-medium rounded-full transition-colors"
            >
              <RefreshCcw size={15} />
              Versement récurrent
            </button>
            <button
              onClick={() => setModal({ type: 'add' })}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-full transition-colors"
            >
              <Plus size={15} />
              Nouveau deal
            </button>
          </div>
        }
      />

      <div className="flex items-center gap-3 flex-wrap">
        <MonthFilter
          selected={moisSelect}
          onChange={setMoisSelect}
          options={moisOptionsWithCount}
          allCount={entrees.length}
        />
        <div className="relative ml-auto">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Rechercher cliente, closer, setter…"
            className="pl-7 pr-7 py-1.5 text-xs rounded-[12px] border border-black/[0.1] focus:outline-none focus:ring-2 focus:ring-violet-500 w-60"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-300 hover:text-gray-500">
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <MetricCard
          label="Total cash collecté"
          value={dollar(totalCollecte)}
          icon={Wallet}
          color="blue"
          sub={`${deals.length} deal${deals.length !== 1 ? 's' : ''} · ${recurrents.length} récurrent${recurrents.length !== 1 ? 's' : ''}`}
        />
        <MetricCard
          label="Deals — montant"
          value={dollar(totauxDeals.montant)}
          icon={Zap}
          color="green"
          sub={totauxDeals.montant > 0 ? `${Math.round(totauxDeals.collected / totauxDeals.montant * 100)} % encaissé` : '—'}
        />
        <MetricCard
          label="Récurrents reçus"
          value={dollar(totauxRec.collected)}
          icon={RefreshCw}
          color="violet"
          sub={`${recurrents.length} paiement${recurrents.length !== 1 ? 's' : ''}`}
        />
        <MetricCard
          label="Solde à collecter"
          value={dollar(totauxDeals.aCollecter)}
          icon={TrendingDown}
          color="red"
          sub={`Total reçu : ${dollar(totalCollecte)}`}
        />
      </div>

      {/* ── Source stats (Webi / VSL) ─────────────────────────── */}
      {deals.length > 0 && (
        <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] px-5 py-4 flex flex-wrap items-center gap-4">
          <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Source deals</span>
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-lg bg-sky-50 text-sky-700">
              <Monitor size={11} />Webi
            </span>
            <span className="text-sm font-semibold text-gray-800 tabular-nums">{sourceStats.webi.n} deal{sourceStats.webi.n !== 1 ? 's' : ''}</span>
            <span className="text-xs text-gray-400">·</span>
            <span className="text-sm font-semibold text-sky-600 tabular-nums">{dollar(sourceStats.webi.cash)}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-lg bg-purple-50 text-purple-700">
              <Film size={11} />VSL
            </span>
            <span className="text-sm font-semibold text-gray-800 tabular-nums">{sourceStats.vsl.n} deal{sourceStats.vsl.n !== 1 ? 's' : ''}</span>
            <span className="text-xs text-gray-400">·</span>
            <span className="text-sm font-semibold text-purple-600 tabular-nums">{dollar(sourceStats.vsl.cash)}</span>
          </div>
          {sourceStats.none.n > 0 && (
            <div className="flex items-center gap-1.5 text-gray-400">
              <span className="text-xs">Non tagué :</span>
              <span className="text-sm font-medium">{sourceStats.none.n}</span>
            </div>
          )}
        </div>
      )}

      {/* ── Section Nouvelles deals ───────────────────────────── */}
      <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-3">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-green-100">
            <Zap size={13} className="text-green-600" />
          </span>
          <h3 className="text-sm font-semibold text-gray-900">Nouvelles deals</h3>
          <span className="text-xs text-gray-400 bg-gray-50 px-2 py-0.5 rounded-full">
            {deals.length} deal{deals.length !== 1 ? 's' : ''}
          </span>
          {deals.length > 0 && (
            <div className="ml-auto flex items-center gap-3 text-xs">
              <button
                onClick={() => setSortBy(s => s === 'type' ? 'date' : 'type')}
                className={cn('px-2.5 py-1 rounded-full font-medium transition-colors border', sortBy === 'type' ? 'bg-violet-100 text-violet-700 border-violet-200' : 'text-gray-400 border-gray-200 hover:bg-gray-50')}
              >
                Par type
              </button>
              <span className="text-gray-400">Collecté <span className="font-semibold text-blue-600 tabular-nums">{dollar(totauxDeals.collected)}</span></span>
              {totauxDeals.aCollecter > 0 && (
                <span className="text-gray-400">Reste <span className="font-semibold text-red-600 tabular-nums">{dollar(totauxDeals.aCollecter)}</span></span>
              )}
            </div>
          )}
        </div>

        {deals.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm text-gray-400">Aucune nouvelle deal pour cette période</p>
            <p className="text-xs text-gray-300 mt-1">Cliquez sur &ldquo;Nouveau deal&rdquo; pour commencer.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-xs font-medium text-gray-400">
                  <th className="px-4 py-2.5 text-left whitespace-nowrap">Date</th>
                  <th className="px-4 py-2.5 text-left">Client</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">Deal ($)</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">Collecté ($)</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">Reste ($)</th>
                  <th className="px-4 py-2.5 text-left">Méthode</th>
                  <th className="px-4 py-2.5 text-left">Setter</th>
                  <th className="px-4 py-2.5 text-left">Closer</th>
                  <th className="px-4 py-2.5 text-left">Notes</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              {sortBy === 'date' ? (
                <>
                  <tbody className="divide-y divide-gray-50">
                    {deals.map(e => <DealRow key={e.id} e={e} profileMap={profileMap} pending={pending} isAdmin={isAdmin} onEdit={() => setModal({ type: 'edit', entry: e })} onDelete={() => handleDelete(e.id)} />)}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-gray-100 bg-gray-50/50 font-semibold text-gray-700">
                      <td className="px-4 py-3 text-xs text-gray-500 uppercase tracking-wide" colSpan={2}>Total</td>
                      <td className="px-4 py-3 text-right tabular-nums">{dollar(totauxDeals.montant)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-blue-700">{dollar(totauxDeals.collected)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-red-600">{totauxDeals.aCollecter > 0 ? dollar(totauxDeals.aCollecter) : '—'}</td>
                      <td colSpan={5} />
                    </tr>
                  </tfoot>
                </>
              ) : (
                <>
                  {dealsParType.map(group => {
                    const sub = {
                      montant:    group.entries.reduce((s, e) => s + e.montant_courant, 0),
                      collected:  group.entries.reduce((s, e) => s + e.collected, 0),
                      aCollecter: group.entries.reduce((s, e) => s + (e.a_collecter ?? 0), 0),
                    }
                    return (
                      <tbody key={group.key} className="divide-y divide-gray-50">
                        <tr>
                          <td colSpan={10} className="px-4 py-2">
                            <span className={cn('text-[11px] font-bold px-2 py-0.5 rounded uppercase tracking-wide', group.cls)}>
                              {group.label} — {group.entries.length}
                            </span>
                          </td>
                        </tr>
                        {group.entries.map(e => <DealRow key={e.id} e={e} profileMap={profileMap} pending={pending} isAdmin={isAdmin} onEdit={() => setModal({ type: 'edit', entry: e })} onDelete={() => handleDelete(e.id)} />)}
                        <tr className="bg-gray-50/60 text-xs font-semibold text-gray-500">
                          <td className="px-4 py-2" colSpan={2}>Sous-total</td>
                          <td className="px-4 py-2 text-right tabular-nums text-gray-700">{dollar(sub.montant)}</td>
                          <td className="px-4 py-2 text-right tabular-nums text-blue-600">{dollar(sub.collected)}</td>
                          <td className="px-4 py-2 text-right tabular-nums text-red-500">{sub.aCollecter > 0 ? dollar(sub.aCollecter) : '—'}</td>
                          <td colSpan={5} />
                        </tr>
                      </tbody>
                    )
                  })}
                  <tfoot>
                    <tr className="border-t-2 border-gray-200 bg-gray-50/50 font-semibold text-gray-700">
                      <td className="px-4 py-3 text-xs text-gray-500 uppercase tracking-wide" colSpan={2}>Total</td>
                      <td className="px-4 py-3 text-right tabular-nums">{dollar(totauxDeals.montant)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-blue-700">{dollar(totauxDeals.collected)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-red-600">{totauxDeals.aCollecter > 0 ? dollar(totauxDeals.aCollecter) : '—'}</td>
                      <td colSpan={5} />
                    </tr>
                  </tfoot>
                </>
              )}
            </table>
          </div>
        )}
      </div>

      {/* ── Section Récurrents collectés ──────────────────────── */}
      <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-3">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-blue-100">
            <RefreshCw size={13} className="text-blue-600" />
          </span>
          <h3 className="text-sm font-semibold text-gray-900">Récurrents collectés</h3>
          <span className="text-xs text-gray-400 bg-gray-50 px-2 py-0.5 rounded-full">
            {recurrents.length} paiement{recurrents.length !== 1 ? 's' : ''}
          </span>
          {recurrents.length > 0 && (
            <span className="ml-auto text-xs text-gray-400">
              Total reçu <span className="font-semibold text-blue-600 tabular-nums">{dollar(totauxRec.collected)}</span>
            </span>
          )}
        </div>

        {recurrents.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm text-gray-400">Aucun paiement récurrent reçu ce mois</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-xs font-medium text-gray-400">
                  <th className="px-4 py-2.5 text-left whitespace-nowrap">Date reçue</th>
                  <th className="px-4 py-2.5 text-left">Client</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">Montant reçu</th>
                  <th className="px-4 py-2.5 text-left">Méthode</th>
                  <th className="px-4 py-2.5 text-left">Setter</th>
                  <th className="px-4 py-2.5 text-left">Closer</th>
                  <th className="px-4 py-2.5 text-left">Période</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {recurrents.map(e => {
                  const periodeNote = e.notes?.replace('Récurrent — ', '') ?? null
                  return (
                    <tr key={e.id} className="hover:bg-blue-50/30 transition-colors">
                      <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                        {formatDate(e.entry_date, MOIS_COURT)}
                      </td>
                      <td className="px-4 py-3 font-medium text-gray-800 max-w-[150px] truncate">
                        {e.client_name ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-blue-700">
                        {dollar(e.collected)}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500">{e.methode ?? '—'}</td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {e.set_by    ? (profileMap.get(e.set_by)    ?? '—') : '—'}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {e.closed_by ? (profileMap.get(e.closed_by) ?? '—') : '—'}
                      </td>
                      <td className="px-4 py-3">
                        {periodeNote && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-blue-50 text-blue-600">
                            <RefreshCw size={8} />{periodeNote}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => setModal({ type: 'edit', entry: e })}
                            disabled={pending}
                            title="Modifier"
                            className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-violet-600 bg-violet-50 hover:bg-violet-100 rounded transition-colors disabled:opacity-40"
                          >
                            <Pencil size={10} />Modifier
                          </button>
                          {isAdmin && (
                            <button
                              onClick={() => handleDelete(e.id)}
                              disabled={pending}
                              title="Supprimer"
                              className="p-1.5 text-gray-200 hover:text-red-500 hover:bg-red-50 rounded transition-colors disabled:opacity-40"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-gray-100 bg-blue-50/30 font-semibold">
                  <td className="px-4 py-3 text-xs text-gray-500 uppercase tracking-wide" colSpan={2}>Total récurrents</td>
                  <td className="px-4 py-3 text-right tabular-nums text-blue-700">{dollar(totauxRec.collected)}</td>
                  <td colSpan={5} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* ── Section Remboursements ────────────────────────────── */}
      {refunds.length > 0 && (
        <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] border-2 border-red-100 overflow-hidden">
          <div className="px-5 py-4 border-b border-red-50 flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-red-100">
              <XCircle size={13} className="text-red-500" />
            </span>
            <h3 className="text-sm font-semibold text-red-700">Remboursements</h3>
            <span className="text-xs text-red-400 bg-red-50 px-2 py-0.5 rounded-full">
              {refunds.length} deal{refunds.length !== 1 ? 's' : ''}
            </span>
            <span className="ml-auto text-xs text-red-400">
              Montant remboursé <span className="font-semibold tabular-nums">{dollar(refunds.reduce((s, e) => s + e.montant_courant, 0))}</span>
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-red-50 text-xs font-medium text-red-300 uppercase tracking-wide">
                  <th className="px-4 py-2.5 text-left whitespace-nowrap">Date deal</th>
                  <th className="px-4 py-2.5 text-left">Client</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">Montant deal</th>
                  <th className="px-4 py-2.5 text-left">Setter</th>
                  <th className="px-4 py-2.5 text-left">Closer</th>
                  <th className="px-4 py-2.5 text-left">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-red-50">
                {refunds.map(e => (
                  <tr key={e.id} className="bg-red-50/30 opacity-75">
                    <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{formatDate(e.entry_date, MOIS_COURT)}</td>
                    <td className="px-4 py-3 font-medium text-gray-700 max-w-[150px] truncate">{e.client_name ?? '—'}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-500 line-through">{dollar(e.montant_courant)}</td>
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{e.set_by    ? (profileMap.get(e.set_by)    ?? '—') : '—'}</td>
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{e.closed_by ? (profileMap.get(e.closed_by) ?? '—') : '—'}</td>
                    <td className="px-4 py-3 text-xs text-red-400 max-w-[160px] truncate">{e.notes ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-red-100 bg-red-50/50 font-semibold">
                  <td className="px-4 py-3 text-xs text-red-400 uppercase tracking-wide" colSpan={2}>Total remboursé</td>
                  <td className="px-4 py-3 text-right tabular-nums text-red-500 line-through">{dollar(refunds.reduce((s, e) => s + e.montant_courant, 0))}</td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      <SectionBonus
        closers={closers}
        setters={setters}
        filtrees={filtrees}
        onEditEntry={e => setModal({ type: 'edit', entry: e })}
      />

      {modal?.type === 'add' && (
        <ModalAjout closers={closers} setters={setters} csmMembers={csmMembers} onClose={() => setModal(null)} />
      )}
      {modal?.type === 'edit' && (
        <ModalModifier entry={modal.entry} closers={closers} setters={setters} onClose={() => setModal(null)} />
      )}
      {versRecOpen && (
        <ModalVersementRecurrent
          closers={closers}
          setters={setters}
          recurringDeals={recurringDeals}
          onClose={() => setVersRecOpen(false)}
        />
      )}
    </div>
  )
}
