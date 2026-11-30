'use client'

import { useState, useTransition } from 'react'
import {
  TrendingUp, Plus, ChevronDown, ChevronRight,
  CheckCircle2, Circle, Loader2, GraduationCap,
  Search,
} from 'lucide-react'
import { creerBackendDeal, marquerVersementBackend, annulerVersementBackend } from '@/app/(portal)/backend/actions'

// ── Types ──────────────────────────────────────────────────────────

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

type FormationClient = {
  id: string
  year: number
  name: string
  phone: string | null
  email: string | null
  entry_date: string | null
  exit_date: string | null
  methode: string | null
  montant_courant: number | null
  montant_reste: number
  payment_type: string | null
  status: string
}

interface BackendViewProps {
  deals: BackendDeal[]
  formationClients: FormationClient[]
  isAdmin: boolean
}

// ── Helpers ──────────────────────────────────────────────────────

function formatMontant(n: number) {
  return n.toLocaleString('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 })
}

function formatDate(d: string | null) {
  if (!d) return '—'
  return new Date(d + 'T00:00').toLocaleDateString('fr-CA', { year: 'numeric', month: 'short', day: 'numeric' })
}

const MONTHS_FR = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc']

function isPif(c: FormationClient) {
  return c.payment_type === 'pif' || (!c.montant_reste || c.montant_reste <= 0)
}

// ── Main view ────────────────────────────────────────────────────

type TabId = 'formation' | 'backend'

export default function BackendView({ deals, formationClients, isAdmin }: BackendViewProps) {
  const [activeTab, setActiveTab] = useState<TabId>('formation')

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-violet-600/20 flex items-center justify-center">
          <TrendingUp size={18} className="text-violet-400" />
        </div>
        <div>
          <h1 className="text-white font-semibold text-lg">Backend — Upsell</h1>
          <p className="text-gray-500 text-sm">Suivi des formations et du produit backend</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.06] w-fit">
        <TabBtn id="formation" active={activeTab === 'formation'} onClick={() => setActiveTab('formation')} icon={<GraduationCap size={14} />} label="Formation" />
        <TabBtn id="backend"   active={activeTab === 'backend'}   onClick={() => setActiveTab('backend')}   icon={<TrendingUp size={14} />}   label="Produit backend" />
      </div>

      {activeTab === 'formation' && (
        <FormationTab clients={formationClients} />
      )}
      {activeTab === 'backend' && (
        <BackendTrackerTab deals={deals} isAdmin={isAdmin} />
      )}
    </div>
  )
}

function TabBtn({ active, onClick, icon, label }: { id: TabId; active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
        active ? 'bg-violet-600 text-white' : 'text-gray-400 hover:text-white'
      }`}
    >
      {icon}{label}
    </button>
  )
}

// ── Formation tab ─────────────────────────────────────────────────

function FormationTab({ clients }: { clients: FormationClient[] }) {
  const years = Array.from(new Set(clients.map(c => c.year))).sort((a, b) => b - a)
  const [selectedYear, setSelectedYear] = useState<number>(years[0] ?? new Date().getFullYear())
  const [search, setSearch] = useState('')

  const byYear = clients.filter(c => c.year === selectedYear)
  const filtered = byYear.filter(c =>
    !search || c.name.toLowerCase().includes(search.toLowerCase())
  )

  // Exclude 'dropped' from counts
  const active = byYear.filter(c => c.status?.toLowerCase() !== 'dropped')
  const pifClients = active.filter(c => isPif(c))
  const balanceClients = active.filter(c => !isPif(c))
  const dropped = byYear.filter(c => c.status?.toLowerCase() === 'dropped')
  const totalBalance = balanceClients.reduce((s, c) => s + c.montant_reste, 0)

  return (
    <div className="space-y-5">
      {/* Year tabs */}
      {years.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          {years.map(y => {
            const yCount = clients.filter(c => c.year === y && c.status?.toLowerCase() !== 'dropped').length
            return (
              <button
                key={y}
                onClick={() => setSelectedYear(y)}
                className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
                  selectedYear === y
                    ? 'bg-violet-600 text-white'
                    : 'bg-white/[0.06] text-gray-400 hover:text-white'
                }`}
              >
                {y} <span className="text-xs opacity-60">({yCount})</span>
              </button>
            )
          })}
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard label="Total clientes" value={active.length} />
        <StatCard label="PIF ✓" value={pifClients.length} color="emerald" />
        <StatCard label="Balance restante" value={balanceClients.length} color="amber" sub={formatMontant(totalBalance)} />
        <StatCard label="Sorties" value={dropped.length} color="red" />
      </div>

      {/* Search */}
      <div className="relative max-w-sm">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Rechercher par nom…"
          className="w-full bg-white/[0.04] border border-white/[0.07] rounded-lg pl-9 pr-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-violet-500"
        />
      </div>

      {/* Table */}
      <div className="rounded-xl border border-white/[0.07] overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-white/[0.06]" style={{ backgroundColor: 'rgba(255,255,255,0.03)' }}>
              <th className="text-left px-4 py-2.5 text-xs text-gray-500 font-medium">#</th>
              <th className="text-left px-4 py-2.5 text-xs text-gray-500 font-medium">Nom</th>
              <th className="text-left px-4 py-2.5 text-xs text-gray-500 font-medium hidden md:table-cell">Date entrée</th>
              <th className="text-left px-4 py-2.5 text-xs text-gray-500 font-medium hidden lg:table-cell">Méthode</th>
              <th className="text-right px-4 py-2.5 text-xs text-gray-500 font-medium">Statut paiement</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="text-center py-10 text-gray-600">Aucune cliente</td>
              </tr>
            )}
            {filtered.map((c, i) => {
              const pif = isPif(c)
              const dropped = c.status?.toLowerCase() === 'dropped'
              return (
                <tr
                  key={c.id}
                  className={`border-b border-white/[0.04] transition-colors ${
                    dropped
                      ? 'opacity-40'
                      : pif
                        ? 'bg-emerald-500/[0.04] hover:bg-emerald-500/[0.07]'
                        : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <td className="px-4 py-2.5 text-gray-600 text-xs">{i + 1}</td>
                  <td className="px-4 py-2.5">
                    <span className={`font-medium ${pif ? 'text-emerald-300' : dropped ? 'text-gray-500' : 'text-white'}`}>
                      {c.name}
                    </span>
                    {dropped && <span className="ml-2 text-[10px] text-red-500 font-semibold">Sortie</span>}
                  </td>
                  <td className="px-4 py-2.5 text-gray-500 text-xs hidden md:table-cell">{formatDate(c.entry_date)}</td>
                  <td className="px-4 py-2.5 hidden lg:table-cell">
                    {c.methode ? (
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        c.methode === 'Financement'
                          ? 'bg-purple-500/20 text-purple-300'
                          : 'bg-white/[0.06] text-gray-400'
                      }`}>
                        {c.methode}
                      </span>
                    ) : <span className="text-gray-600">—</span>}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {dropped ? (
                      <span className="text-xs text-gray-600">—</span>
                    ) : pif ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                        <CheckCircle2 size={11} />PIF
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-amber-400">
                        manque {formatMontant(c.montant_reste)}
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function StatCard({ label, value, color = 'default', sub }: { label: string; value: number; color?: 'emerald' | 'amber' | 'red' | 'default'; sub?: string }) {
  const colors = {
    default: 'bg-white/[0.04] border-white/[0.06]',
    emerald: 'bg-emerald-500/10 border-emerald-500/20',
    amber:   'bg-amber-500/10 border-amber-500/20',
    red:     'bg-red-500/10 border-red-500/20',
  }
  const textColors = {
    default: 'text-gray-400',
    emerald: 'text-emerald-400',
    amber:   'text-amber-400',
    red:     'text-red-400',
  }
  const valueColors = {
    default: 'text-white',
    emerald: 'text-emerald-300',
    amber:   'text-amber-300',
    red:     'text-red-300',
  }
  return (
    <div className={`rounded-xl border p-4 ${colors[color]}`}>
      <p className={`text-xs ${textColors[color]}`}>{label}</p>
      <p className={`text-2xl font-semibold mt-1 ${valueColors[color]}`}>{value}</p>
      {sub && <p className={`text-xs mt-0.5 ${textColors[color]}`}>{sub}</p>}
    </div>
  )
}

// ── Backend product tracker tab ───────────────────────────────────

function BackendTrackerTab({ deals, isAdmin }: { deals: BackendDeal[]; isAdmin: boolean }) {
  const [showModal, setShowModal] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [selectedYear, setSelectedYear] = useState<number>(() => new Date().getFullYear())

  const years = Array.from(
    new Set(deals.map(d => new Date(d.date_debut + 'T00:00').getFullYear()))
  ).sort((a, b) => b - a)

  const displayYear = years.includes(selectedYear) ? selectedYear : (years[0] ?? selectedYear)
  const filtered = deals.filter(d => new Date(d.date_debut + 'T00:00').getFullYear() === displayYear)
  const fullyPaid = filtered.filter(d => d.recurring_occurrences.length > 0 && d.recurring_occurrences.every(o => o.recu))
  const inProgress = filtered.filter(d => !(d.recurring_occurrences.length > 0 && d.recurring_occurrences.every(o => o.recu)))

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-gray-500 text-sm">Plans de paiement pour le produit backend (IA)</p>
        {isAdmin && (
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-500 transition-colors"
          >
            <Plus size={14} />Ajouter une cliente
          </button>
        )}
      </div>

      {years.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          {years.map(y => (
            <button
              key={y}
              onClick={() => setSelectedYear(y)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
                displayYear === y ? 'bg-violet-600 text-white' : 'bg-white/[0.06] text-gray-400 hover:text-white'
              }`}
            >
              {y}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-3 gap-4">
        <StatCard label="Total clientes" value={filtered.length} />
        <StatCard label="Produit payé ✓" value={fullyPaid.length} color="emerald" />
        <StatCard label="En cours" value={inProgress.length} color="amber" />
      </div>

      {filtered.length === 0 && (
        <div className="text-center py-16 text-gray-600">Aucune cliente enregistrée{years.length === 0 ? '' : ` pour ${displayYear}`}</div>
      )}

      {fullyPaid.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-emerald-400 text-sm font-semibold uppercase tracking-wide">Produit payé complet ({fullyPaid.length})</h2>
          <div className="space-y-1">
            {fullyPaid.map(deal => (
              <DealRow key={deal.id} deal={deal} isAdmin={isAdmin} expanded={expandedId === deal.id} onToggle={() => setExpandedId(prev => prev === deal.id ? null : deal.id)} paid />
            ))}
          </div>
        </section>
      )}

      {inProgress.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-gray-400 text-sm font-semibold uppercase tracking-wide">En cours ({inProgress.length})</h2>
          <div className="space-y-1">
            {inProgress.map(deal => (
              <DealRow key={deal.id} deal={deal} isAdmin={isAdmin} expanded={expandedId === deal.id} onToggle={() => setExpandedId(prev => prev === deal.id ? null : deal.id)} paid={false} />
            ))}
          </div>
        </section>
      )}

      {showModal && <ModalAjout onClose={() => setShowModal(false)} />}
    </div>
  )
}

function DealRow({ deal, isAdmin, expanded, onToggle, paid }: {
  deal: BackendDeal; isAdmin: boolean; expanded: boolean; onToggle: () => void; paid: boolean
}) {
  const occs = deal.recurring_occurrences
  const paidOccs = occs.filter(o => o.recu).length
  const totalOccs = occs.length
  const totalMontant = occs.reduce((s, o) => s + o.montant_attendu, 0)
  const paidMontant = occs.reduce((s, o) => s + (o.montant_recu ?? 0), 0)
  const pct = totalOccs > 0 ? Math.round((paidOccs / totalOccs) * 100) : 0

  return (
    <div className={`rounded-xl border transition-colors ${paid ? 'bg-emerald-500/[0.07] border-emerald-500/20' : 'bg-white/[0.03] border-white/[0.06]'}`}>
      <button onClick={onToggle} className="w-full flex items-center gap-3 px-4 py-3 text-left">
        {expanded ? <ChevronDown size={14} className="text-gray-500 shrink-0" /> : <ChevronRight size={14} className="text-gray-500 shrink-0" />}
        <span className={`font-medium text-sm flex-1 ${paid ? 'text-emerald-300' : 'text-white'}`}>{deal.client_name}</span>
        {paid && <span className="text-xs bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-full font-medium">Payé ✓</span>}
        <span className="text-gray-500 text-xs">{paidOccs}/{totalOccs} versements</span>
        <div className="w-24 h-1.5 rounded-full bg-white/10 overflow-hidden ml-2">
          <div className={`h-full rounded-full ${paid ? 'bg-emerald-500' : 'bg-violet-500'}`} style={{ width: `${pct}%` }} />
        </div>
        <span className="text-gray-400 text-xs w-28 text-right">{formatMontant(paidMontant)} / {formatMontant(totalMontant)}</span>
      </button>

      {expanded && (
        <div className="px-4 pb-4 space-y-2">
          <div className="text-xs text-gray-600">
            Depuis le {formatDate(deal.date_debut)}
            {deal.notes && <span className="ml-3 text-gray-500">— {deal.notes}</span>}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 mt-2">
            {occs.map(occ => <OccurrenceCard key={occ.id} occ={occ} isAdmin={isAdmin} />)}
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
      className={`rounded-lg border p-2.5 transition-colors ${occ.recu ? 'bg-emerald-500/10 border-emerald-500/25' : 'bg-white/[0.03] border-white/[0.06]'} ${isAdmin ? 'cursor-pointer hover:border-violet-500/40' : ''}`}
      onClick={toggle}
    >
      <div className="flex items-center justify-between gap-1">
        <span className={`text-xs font-medium ${occ.recu ? 'text-emerald-300' : 'text-gray-400'}`}>{label}</span>
        {pending ? <Loader2 size={12} className="animate-spin text-gray-500" /> : occ.recu ? <CheckCircle2 size={13} className="text-emerald-400 shrink-0" /> : <Circle size={13} className="text-gray-600 shrink-0" />}
      </div>
      <p className={`text-xs mt-1 ${occ.recu ? 'text-emerald-400' : 'text-gray-500'}`}>
        {formatMontant(occ.recu ? (occ.montant_recu ?? occ.montant_attendu) : occ.montant_attendu)}
      </p>
      {occ.recu && occ.date_recue && (
        <p className="text-[10px] text-emerald-600 mt-0.5">{formatDate(occ.date_recue)}</p>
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
        <h2 className="text-white font-semibold text-base mb-5">Ajouter une cliente — produit backend</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Nom de la cliente *</label>
            <input name="client_name" className="w-full bg-white/[0.05] border border-white/[0.08] rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-violet-500" placeholder="Prénom Nom" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-gray-500 mb-1">Montant / versement ($) *</label>
              <input name="montant_mensuel" type="number" min="1" className="w-full bg-white/[0.05] border border-white/[0.08] rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-violet-500" placeholder="ex: 1000" required />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">Nb de versements *</label>
              <input name="versements_total" type="number" min="1" defaultValue={3} className="w-full bg-white/[0.05] border border-white/[0.08] rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-violet-500" required />
            </div>
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Date du 1er versement *</label>
            <input name="date_debut" type="date" className="w-full bg-white/[0.05] border border-white/[0.08] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-violet-500" required />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Notes</label>
            <input name="notes" className="w-full bg-white/[0.05] border border-white/[0.08] rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-violet-500" placeholder="Optionnel" />
          </div>
          {error && <p className="text-red-400 text-xs">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-gray-400 hover:text-white transition-colors">Annuler</button>
            <button type="submit" disabled={pending} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-500 disabled:opacity-50 transition-colors flex items-center gap-2">
              {pending && <Loader2 size={13} className="animate-spin" />}
              Créer
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
