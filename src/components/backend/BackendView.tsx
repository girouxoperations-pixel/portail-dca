'use client'

import { useState, useTransition } from 'react'
import { TrendingUp, Plus, ChevronDown, ChevronRight, CheckCircle2, Circle, Loader2 } from 'lucide-react'
import { creerBackendDeal, marquerVersementBackend, annulerVersementBackend } from '@/app/(portal)/backend/actions'

type Occurrence = {
  id: string
  mois: number
  annee: number
  date_attendue: string
  montant_attendu: number
  montant_recu: number | null
  recu: boolean
  date_recue: string | null
  cash_entry_id: string | null
  paye_entry_id: string | null
  recurring_deal_id: string
}

type BackendDeal = {
  id: string
  client_name: string
  montant_mensuel: number
  date_debut: string
  versements_total: number
  notes: string | null
  actif: boolean
  is_backend: boolean
  recurring_occurrences: Occurrence[]
}

interface BackendViewProps {
  deals: BackendDeal[]
  isAdmin: boolean
}

function formatMontant(n: number) {
  return n.toLocaleString('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 })
}

function formatDate(d: string) {
  return new Date(d + 'T00:00').toLocaleDateString('fr-CA', { year: 'numeric', month: 'short', day: 'numeric' })
}

const MONTHS_FR = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc']

export default function BackendView({ deals, isAdmin }: BackendViewProps) {
  const [showModal, setShowModal] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear())

  // Build year list from deals
  const years = Array.from(
    new Set(deals.map(d => new Date(d.date_debut + 'T00:00').getFullYear()))
  ).sort((a, b) => b - a)
  if (!years.includes(selectedYear) && years.length > 0) {
    // fall back to most recent year if current year has no deals
  }
  const displayYear = years.includes(selectedYear) ? selectedYear : (years[0] ?? selectedYear)

  const filtered = deals.filter(d => new Date(d.date_debut + 'T00:00').getFullYear() === displayYear)

  const fullyPaid = filtered.filter(d => d.recurring_occurrences.length > 0 && d.recurring_occurrences.every(o => o.recu))
  const inProgress = filtered.filter(d => !(d.recurring_occurrences.length > 0 && d.recurring_occurrences.every(o => o.recu)))

  const totalClients = filtered.length
  const paidCount = fullyPaid.length

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-violet-600/20 flex items-center justify-center">
            <TrendingUp size={18} className="text-violet-400" />
          </div>
          <div>
            <h1 className="text-white font-semibold text-lg">Backend — Tracker Upsell</h1>
            <p className="text-gray-500 text-sm">Suivi des plans de paiement She Closes</p>
          </div>
        </div>
        {isAdmin && (
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-500 transition-colors"
          >
            <Plus size={14} />
            Ajouter une cliente
          </button>
        )}
      </div>

      {/* Year tabs */}
      {years.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          {years.map(y => (
            <button
              key={y}
              onClick={() => setSelectedYear(y)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
                displayYear === y
                  ? 'bg-violet-600 text-white'
                  : 'bg-white/[0.06] text-gray-400 hover:text-white'
              }`}
            >
              {y}
            </button>
          ))}
        </div>
      )}

      {/* Summary bar */}
      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] p-4">
          <p className="text-gray-500 text-xs">Total clientes</p>
          <p className="text-white text-2xl font-semibold mt-1">{totalClients}</p>
        </div>
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-4">
          <p className="text-emerald-400 text-xs">Programme complété</p>
          <p className="text-emerald-300 text-2xl font-semibold mt-1">{paidCount}</p>
          <p className="text-emerald-500 text-xs mt-0.5">→ Cibles upsell</p>
        </div>
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-4">
          <p className="text-amber-400 text-xs">En cours de paiement</p>
          <p className="text-amber-300 text-2xl font-semibold mt-1">{inProgress.length}</p>
        </div>
      </div>

      {filtered.length === 0 && (
        <div className="text-center py-16 text-gray-600">
          Aucune cliente enregistrée pour {displayYear}
        </div>
      )}

      {/* Fully paid - upsell targets */}
      {fullyPaid.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-emerald-400 text-sm font-semibold uppercase tracking-wide">
            Programme complété — Cibles upsell ({fullyPaid.length})
          </h2>
          <div className="space-y-1">
            {fullyPaid.map(deal => (
              <DealRow
                key={deal.id}
                deal={deal}
                isAdmin={isAdmin}
                expanded={expandedId === deal.id}
                onToggle={() => setExpandedId(prev => prev === deal.id ? null : deal.id)}
                paid
              />
            ))}
          </div>
        </section>
      )}

      {/* In progress */}
      {inProgress.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-gray-400 text-sm font-semibold uppercase tracking-wide">
            En cours ({inProgress.length})
          </h2>
          <div className="space-y-1">
            {inProgress.map(deal => (
              <DealRow
                key={deal.id}
                deal={deal}
                isAdmin={isAdmin}
                expanded={expandedId === deal.id}
                onToggle={() => setExpandedId(prev => prev === deal.id ? null : deal.id)}
                paid={false}
              />
            ))}
          </div>
        </section>
      )}

      {showModal && (
        <ModalAjout onClose={() => setShowModal(false)} />
      )}
    </div>
  )
}

function DealRow({
  deal,
  isAdmin,
  expanded,
  onToggle,
  paid,
}: {
  deal: BackendDeal
  isAdmin: boolean
  expanded: boolean
  onToggle: () => void
  paid: boolean
}) {
  const occs = deal.recurring_occurrences
  const paidOccs = occs.filter(o => o.recu).length
  const totalOccs = occs.length
  const totalMontant = occs.reduce((s, o) => s + o.montant_attendu, 0)
  const paidMontant = occs.reduce((s, o) => s + (o.montant_recu ?? 0), 0)
  const pct = totalOccs > 0 ? Math.round((paidOccs / totalOccs) * 100) : 0

  return (
    <div className={`rounded-xl border transition-colors ${
      paid
        ? 'bg-emerald-500/[0.07] border-emerald-500/20'
        : 'bg-white/[0.03] border-white/[0.06]'
    }`}>
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-3 px-4 py-3 text-left"
      >
        {expanded
          ? <ChevronDown size={14} className="text-gray-500 shrink-0" />
          : <ChevronRight size={14} className="text-gray-500 shrink-0" />
        }
        <span className={`font-medium text-sm flex-1 ${paid ? 'text-emerald-300' : 'text-white'}`}>
          {deal.client_name}
        </span>
        {paid && (
          <span className="text-xs bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-full font-medium">
            Payé ✓
          </span>
        )}
        <span className="text-gray-500 text-xs">{paidOccs}/{totalOccs} versements</span>
        <div className="w-24 h-1.5 rounded-full bg-white/10 overflow-hidden ml-2">
          <div
            className={`h-full rounded-full ${paid ? 'bg-emerald-500' : 'bg-violet-500'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="text-gray-400 text-xs w-24 text-right">
          {formatMontant(paidMontant)} / {formatMontant(totalMontant)}
        </span>
      </button>

      {expanded && (
        <div className="px-4 pb-4 space-y-2">
          <div className="text-xs text-gray-600">
            Depuis le {formatDate(deal.date_debut)}
            {deal.notes && <span className="ml-3 text-gray-500">— {deal.notes}</span>}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 mt-2">
            {occs.map(occ => (
              <OccurrenceCard
                key={occ.id}
                occ={occ}
                isAdmin={isAdmin}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function OccurrenceCard({ occ, isAdmin }: { occ: Occurrence; isAdmin: boolean }) {
  const [pending, startTransition] = useTransition()
  const label = `${MONTHS_FR[occ.mois - 1]} ${occ.annee}`

  const toggle = () => {
    if (!isAdmin) return
    startTransition(async () => {
      if (occ.recu) {
        await annulerVersementBackend(occ.id)
      } else {
        await marquerVersementBackend(occ.id, occ.montant_attendu)
      }
    })
  }

  return (
    <div
      className={`rounded-lg border p-2.5 transition-colors ${
        occ.recu
          ? 'bg-emerald-500/10 border-emerald-500/25'
          : 'bg-white/[0.03] border-white/[0.06]'
      } ${isAdmin ? 'cursor-pointer hover:border-violet-500/40' : ''}`}
      onClick={toggle}
    >
      <div className="flex items-center justify-between gap-1">
        <span className={`text-xs font-medium ${occ.recu ? 'text-emerald-300' : 'text-gray-400'}`}>
          {label}
        </span>
        {pending
          ? <Loader2 size={12} className="animate-spin text-gray-500" />
          : occ.recu
            ? <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
            : <Circle size={13} className="text-gray-600 shrink-0" />
        }
      </div>
      <p className={`text-xs mt-1 ${occ.recu ? 'text-emerald-400' : 'text-gray-500'}`}>
        {formatMontant(occ.recu ? (occ.montant_recu ?? occ.montant_attendu) : occ.montant_attendu)}
      </p>
      {occ.recu && occ.date_recue && (
        <p className="text-[10px] text-emerald-600 mt-0.5">
          {formatDate(occ.date_recue)}
        </p>
      )}
    </div>
  )
}

function ModalAjout({ onClose }: { onClose: () => void }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const clientName = (fd.get('client_name') as string).trim()
    const montant = Number(fd.get('montant_mensuel'))
    const dateDebut = fd.get('date_debut') as string
    const versements = Number(fd.get('versements_total'))
    const notes = (fd.get('notes') as string).trim() || null

    if (!clientName || !montant || !dateDebut || !versements) {
      setError('Tous les champs obligatoires sont requis.')
      return
    }
    setError(null)

    startTransition(async () => {
      try {
        await creerBackendDeal({ client_name: clientName, montant_mensuel: montant, date_debut: dateDebut, versements_total: versements, notes })
        onClose()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur inconnue')
      }
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="bg-[#13131f] border border-white/[0.08] rounded-2xl w-full max-w-md p-6 shadow-2xl">
        <h2 className="text-white font-semibold text-base mb-5">Ajouter une cliente backend</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Nom de la cliente *</label>
            <input
              name="client_name"
              className="w-full bg-white/[0.05] border border-white/[0.08] rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-violet-500"
              placeholder="Prénom Nom"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-gray-500 mb-1">Montant / versement ($) *</label>
              <input
                name="montant_mensuel"
                type="number"
                min="1"
                className="w-full bg-white/[0.05] border border-white/[0.08] rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-violet-500"
                placeholder="ex: 1000"
                required
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Nb de versements *</label>
              <input
                name="versements_total"
                type="number"
                min="1"
                defaultValue={3}
                className="w-full bg-white/[0.05] border border-white/[0.08] rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-violet-500"
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Date du 1er versement *</label>
            <input
              name="date_debut"
              type="date"
              className="w-full bg-white/[0.05] border border-white/[0.08] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-violet-500"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Notes</label>
            <input
              name="notes"
              className="w-full bg-white/[0.05] border border-white/[0.08] rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-violet-500"
              placeholder="Optionnel"
            />
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm text-gray-400 hover:text-white transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={pending}
              className="px-4 py-2 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-500 disabled:opacity-50 transition-colors flex items-center gap-2"
            >
              {pending && <Loader2 size={13} className="animate-spin" />}
              Créer
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
