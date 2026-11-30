'use client'

import { useState, useTransition } from 'react'
import {
  TrendingUp, Plus, ChevronDown, ChevronRight,
  CheckCircle2, Circle, Loader2, GraduationCap,
  Search, AlertCircle, BarChart2,
} from 'lucide-react'
import { creerBackendDeal, marquerVersementBackend, annulerVersementBackend } from '@/app/(portal)/backend/actions'
import BackendSuccessionTab, { type BackendEntry } from './BackendSuccessionTab'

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
  entries: BackendEntry[]
  deals: BackendDeal[]
  formationClients: FormationClient[]
  isAdmin: boolean
}

// ── Helpers ──────────────────────────────────────────────────────

function dollar(n: number) {
  return `${new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 0 }).format(n)} $`
}

function formatDate(d: string | null) {
  if (!d) return '—'
  return new Date(d + 'T00:00').toLocaleDateString('fr-CA', { year: 'numeric', month: 'short', day: 'numeric' })
}

const MONTHS_FR = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc']

function isPif(c: FormationClient) {
  return c.payment_type === 'pif' || (!c.montant_reste || c.montant_reste <= 0)
}

function MethBadge({ m }: { m: string | null }) {
  if (!m) return <span className="text-gray-300">—</span>
  const ml = m.toLowerCase()
  const cls = ml.includes('financement') ? 'bg-purple-50 text-purple-700'
    : ml.includes('crédit') || ml.includes('credit') || ml === 'cc' ? 'bg-blue-50 text-blue-700'
    : 'bg-gray-100 text-gray-600'
  const label = ml.includes('financement') ? 'Financement'
    : ml.includes('crédit') || ml.includes('credit') || ml === 'cc' ? 'Crédit'
    : m
  return <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${cls}`}>{label}</span>
}

type TabId = 'succession' | 'formation' | 'backend'

// ── Main view ────────────────────────────────────────────────────

export default function BackendView({ entries, deals, formationClients, isAdmin }: BackendViewProps) {
  const [activeTab, setActiveTab] = useState<TabId>('succession')

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-violet-100 flex items-center justify-center">
          <TrendingUp size={18} className="text-violet-600" />
        </div>
        <div>
          <h1 className="text-gray-900 font-semibold text-lg">Backend — Upsell</h1>
          <p className="text-gray-500 text-sm">Suivi des formations et du produit backend</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-1 rounded-xl bg-gray-100 border border-gray-200 w-fit">
        <TabBtn id="succession" active={activeTab === 'succession'} onClick={() => setActiveTab('succession')} icon={<BarChart2 size={14} />}   label="Succession" />
        <TabBtn id="formation"  active={activeTab === 'formation'}  onClick={() => setActiveTab('formation')}  icon={<GraduationCap size={14} />} label="Formation" />
        <TabBtn id="backend"    active={activeTab === 'backend'}    onClick={() => setActiveTab('backend')}    icon={<TrendingUp size={14} />}    label="Produit backend" />
      </div>

      {activeTab === 'succession' && <BackendSuccessionTab entries={entries} isAdmin={isAdmin} />}
      {activeTab === 'formation'  && <FormationTab clients={formationClients} />}
      {activeTab === 'backend'    && <BackendTrackerTab deals={deals} isAdmin={isAdmin} />}
    </div>
  )
}

function TabBtn({ active, onClick, icon, label }: { id: TabId; active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
        active ? 'bg-violet-600 text-white shadow-sm' : 'text-gray-600 hover:text-gray-900'
      }`}
    >
      {icon}{label}
    </button>
  )
}

// ── Formation tab ─────────────────────────────────────────────────

type PaiementFilter = 'tous' | 'pif' | 'balance' | 'sortie'
type MethFilter = 'toutes' | 'financement' | 'interac' | 'credit'

function FormationTab({ clients }: { clients: FormationClient[] }) {
  const years = Array.from(new Set(clients.map(c => c.year))).sort((a, b) => b - a)
  const [selectedYear, setSelectedYear] = useState<number>(years[0] ?? new Date().getFullYear())
  const [search, setSearch] = useState('')
  const [dateFilter, setDateFilter] = useState('')
  const [paiementFilter, setPaiementFilter] = useState<PaiementFilter>('tous')
  const [methFilter, setMethFilter] = useState<MethFilter>('toutes')

  const byYear = clients.filter(c => c.year === selectedYear)

  const filtered = byYear.filter(c => {
    if (search && !c.name.toLowerCase().includes(search.toLowerCase())) return false
    if (dateFilter && (!c.entry_date || !c.entry_date.startsWith(dateFilter))) return false
    if (paiementFilter === 'pif'     && !isPif(c))                              return false
    if (paiementFilter === 'balance' && (isPif(c) || c.status?.toLowerCase() === 'dropped')) return false
    if (paiementFilter === 'sortie'  && c.status?.toLowerCase() !== 'dropped')  return false
    if (methFilter !== 'toutes') {
      const ml = (c.methode ?? '').toLowerCase()
      if (methFilter === 'financement' && !ml.includes('financement')) return false
      if (methFilter === 'interac'     && !ml.includes('interac'))     return false
      if (methFilter === 'credit'      && !ml.includes('crédit') && !ml.includes('credit') && ml !== 'cc') return false
    }
    return true
  })

  const active = byYear.filter(c => c.status?.toLowerCase() !== 'dropped')
  const pifClients   = active.filter(c => isPif(c))
  const balanceClients = active.filter(c => !isPif(c))
  const dropped = byYear.filter(c => c.status?.toLowerCase() === 'dropped')
  const totalBalance = balanceClients.reduce((s, c) => s + c.montant_reste, 0)

  const hasFilters = !!dateFilter || paiementFilter !== 'tous' || methFilter !== 'toutes' || !!search
  const clearFilters = () => { setSearch(''); setDateFilter(''); setPaiementFilter('tous'); setMethFilter('toutes') }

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
                className={`px-4 py-1.5 rounded-full text-sm font-medium border transition-colors ${
                  selectedYear === y
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-white text-gray-600 border-gray-200 hover:border-violet-400 hover:text-violet-600'
                }`}
              >
                {y} <span className="text-xs opacity-70">({yCount})</span>
              </button>
            )
          })}
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard label="Total clientes" value={active.length} />
        <StatCard label="PIF ✓" value={pifClients.length} color="emerald" />
        <StatCard label="Balance restante" value={balanceClients.length} color="amber" sub={dollar(totalBalance)} />
        <StatCard label="Sorties" value={dropped.length} color="red" />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 items-center">
        {/* Search by name */}
        <div className="relative">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Rechercher par nom…"
            className="bg-white border border-gray-200 rounded-lg pl-8 pr-3 py-1.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-violet-500 w-52"
          />
        </div>

        {/* Date d'entrée */}
        <input
          type="date"
          value={dateFilter}
          onChange={e => setDateFilter(e.target.value)}
          title="Filtrer par date d'entrée"
          className="bg-white border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
        />

        {/* Statut paiement */}
        <select
          value={paiementFilter}
          onChange={e => setPaiementFilter(e.target.value as PaiementFilter)}
          className="bg-white border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
        >
          <option value="tous">Tous statuts</option>
          <option value="pif">PIF seulement</option>
          <option value="balance">Balance restante</option>
          <option value="sortie">Sorties</option>
        </select>

        {/* Méthode */}
        <select
          value={methFilter}
          onChange={e => setMethFilter(e.target.value as MethFilter)}
          className="bg-white border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
        >
          <option value="toutes">Toutes méthodes</option>
          <option value="financement">Financement</option>
          <option value="interac">Interac</option>
          <option value="credit">Crédit</option>
        </select>

        {hasFilters && (
          <button onClick={clearFilters} className="text-xs text-gray-400 hover:text-red-500 transition-colors px-2 py-1.5">
            Réinitialiser
          </button>
        )}

        <span className="text-xs text-gray-400 ml-auto">{filtered.length} résultat{filtered.length !== 1 ? 's' : ''}</span>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-sm">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-semibold w-10">#</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-semibold">Nom</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-semibold hidden md:table-cell">Date entrée</th>
              <th className="text-left px-4 py-3 text-xs text-gray-500 font-semibold hidden lg:table-cell">Méthode</th>
              <th className="text-right px-4 py-3 text-xs text-gray-500 font-semibold">Statut paiement</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="text-center py-10 text-gray-400">Aucune cliente</td>
              </tr>
            )}
            {filtered.map((c, i) => {
              const pif = isPif(c)
              const isDropped = c.status?.toLowerCase() === 'dropped'
              return (
                <tr
                  key={c.id}
                  className={`transition-colors ${
                    isDropped
                      ? 'opacity-50 bg-gray-50'
                      : pif
                        ? 'bg-green-50/50 hover:bg-green-50'
                        : 'bg-white hover:bg-gray-50'
                  }`}
                >
                  <td className="px-4 py-3 text-gray-400 text-xs">{i + 1}</td>
                  <td className="px-4 py-3">
                    <span className={`font-medium ${pif ? 'text-green-700' : isDropped ? 'text-gray-400' : 'text-gray-900'}`}>
                      {c.name}
                    </span>
                    {isDropped && <span className="ml-2 text-[10px] text-red-500 font-semibold bg-red-50 px-1.5 py-0.5 rounded-full">Sortie</span>}
                  </td>
                  <td className="px-4 py-3 text-gray-500 text-xs hidden md:table-cell">{formatDate(c.entry_date)}</td>
                  <td className="px-4 py-3 hidden lg:table-cell">
                    <MethBadge m={c.methode} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    {isDropped ? (
                      <span className="text-xs text-gray-400">—</span>
                    ) : pif ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-green-100 text-green-700">
                        <CheckCircle2 size={10} />PIF
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-red-50 text-red-700">
                        <AlertCircle size={10} />manque {dollar(c.montant_reste)}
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

function StatCard({ label, value, color = 'default', sub }: {
  label: string; value: number; color?: 'emerald' | 'amber' | 'red' | 'default'; sub?: string
}) {
  const styles = {
    default: { card: 'bg-white border-gray-200',       label: 'text-gray-500', value: 'text-gray-900', sub: 'text-gray-400' },
    emerald: { card: 'bg-green-50 border-green-200',   label: 'text-green-700', value: 'text-green-700', sub: 'text-green-500' },
    amber:   { card: 'bg-amber-50 border-amber-200',   label: 'text-amber-700', value: 'text-amber-700', sub: 'text-amber-500' },
    red:     { card: 'bg-red-50 border-red-200',       label: 'text-red-600',   value: 'text-red-600',   sub: 'text-red-400'  },
  }
  const s = styles[color]
  return (
    <div className={`rounded-xl border p-4 shadow-sm ${s.card}`}>
      <p className={`text-xs font-medium ${s.label}`}>{label}</p>
      <p className={`text-2xl font-bold mt-1 ${s.value}`}>{value}</p>
      {sub && <p className={`text-xs mt-0.5 ${s.sub}`}>{sub}</p>}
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
  const fullyPaid  = filtered.filter(d => d.recurring_occurrences.length > 0 && d.recurring_occurrences.every(o => o.recu))
  const inProgress = filtered.filter(d => !(d.recurring_occurrences.length > 0 && d.recurring_occurrences.every(o => o.recu)))

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-gray-500 text-sm">Plans de paiement pour le produit backend (IA)</p>
        {isAdmin && (
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-700 transition-colors shadow-sm"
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
              className={`px-4 py-1.5 rounded-full text-sm font-medium border transition-colors ${
                displayYear === y
                  ? 'bg-violet-600 text-white border-violet-600'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-violet-400'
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
        <div className="bg-white rounded-xl border border-gray-200 py-16 text-center text-gray-400 text-sm">
          Aucune cliente enregistrée{years.length === 0 ? '' : ` pour ${displayYear}`}
        </div>
      )}

      {fullyPaid.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-green-700 text-xs font-semibold uppercase tracking-wide">Produit payé complet ({fullyPaid.length})</h2>
          <div className="space-y-1">
            {fullyPaid.map(deal => (
              <DealRow key={deal.id} deal={deal} isAdmin={isAdmin} expanded={expandedId === deal.id} onToggle={() => setExpandedId(prev => prev === deal.id ? null : deal.id)} paid />
            ))}
          </div>
        </section>
      )}

      {inProgress.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-gray-500 text-xs font-semibold uppercase tracking-wide">En cours ({inProgress.length})</h2>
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
  const paidMontant  = occs.reduce((s, o) => s + (o.montant_recu ?? 0), 0)
  const pct = totalOccs > 0 ? Math.round((paidOccs / totalOccs) * 100) : 0

  return (
    <div className={`rounded-xl border shadow-sm transition-colors ${paid ? 'bg-green-50 border-green-200' : 'bg-white border-gray-200'}`}>
      <button onClick={onToggle} className="w-full flex items-center gap-3 px-4 py-3 text-left">
        {expanded ? <ChevronDown size={14} className="text-gray-400 shrink-0" /> : <ChevronRight size={14} className="text-gray-400 shrink-0" />}
        <span className={`font-medium text-sm flex-1 ${paid ? 'text-green-800' : 'text-gray-900'}`}>{deal.client_name}</span>
        {paid && (
          <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-semibold">Payé ✓</span>
        )}
        <span className="text-gray-500 text-xs">{paidOccs}/{totalOccs} versements</span>
        <div className="w-24 h-1.5 rounded-full bg-gray-200 overflow-hidden ml-2">
          <div className={`h-full rounded-full ${paid ? 'bg-green-500' : 'bg-violet-500'}`} style={{ width: `${pct}%` }} />
        </div>
        <span className="text-gray-600 text-xs w-28 text-right">{dollar(paidMontant)} / {dollar(totalMontant)}</span>
      </button>

      {expanded && (
        <div className="px-4 pb-4 space-y-2 border-t border-gray-100 pt-3">
          <div className="text-xs text-gray-500">
            Depuis le {formatDate(deal.date_debut)}
            {deal.notes && <span className="ml-3 text-gray-400">— {deal.notes}</span>}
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
      if (occ.recu) await annulerVersementBackend(occ.id)
      else await marquerVersementBackend(occ.id, occ.montant_attendu)
    })
  }

  return (
    <div
      className={`rounded-lg border p-2.5 transition-colors ${
        occ.recu ? 'bg-green-50 border-green-200' : 'bg-gray-50 border-gray-200'
      } ${isAdmin ? 'cursor-pointer hover:border-violet-400' : ''}`}
      onClick={toggle}
    >
      <div className="flex items-center justify-between gap-1">
        <span className={`text-xs font-medium ${occ.recu ? 'text-green-700' : 'text-gray-600'}`}>{label}</span>
        {pending
          ? <Loader2 size={12} className="animate-spin text-gray-400" />
          : occ.recu
            ? <CheckCircle2 size={13} className="text-green-500 shrink-0" />
            : <Circle size={13} className="text-gray-300 shrink-0" />
        }
      </div>
      <p className={`text-xs mt-1 font-medium ${occ.recu ? 'text-green-600' : 'text-gray-500'}`}>
        {dollar(occ.recu ? (occ.montant_recu ?? occ.montant_attendu) : occ.montant_attendu)}
      </p>
      {occ.recu && occ.date_recue && (
        <p className="text-[10px] text-green-500 mt-0.5">{formatDate(occ.date_recue)}</p>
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
    const montant    = Number(fd.get('montant_mensuel'))
    const dateDebut  = fd.get('date_debut') as string
    const versements = Number(fd.get('versements_total'))
    const notes      = (fd.get('notes') as string).trim() || null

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl border border-gray-200 w-full max-w-md p-6 shadow-2xl">
        <h2 className="text-gray-900 font-semibold text-base mb-5">Ajouter une cliente — produit backend</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Nom de la cliente *</label>
            <input name="client_name" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-gray-900 text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-violet-500" placeholder="Prénom Nom" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Montant / versement ($) *</label>
              <input name="montant_mensuel" type="number" min="1" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-gray-900 text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-violet-500" placeholder="ex: 1000" required />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Nb de versements *</label>
              <input name="versements_total" type="number" min="1" defaultValue={3} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-gray-900 text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-violet-500" required />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Date du 1er versement *</label>
            <input name="date_debut" type="date" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500" required />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Notes</label>
            <input name="notes" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-gray-900 text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-violet-500" placeholder="Optionnel" />
          </div>
          {error && <p className="text-red-600 text-xs bg-red-50 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-gray-500 hover:text-gray-700 transition-colors">Annuler</button>
            <button type="submit" disabled={pending} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-700 disabled:opacity-50 transition-colors flex items-center gap-2 shadow-sm">
              {pending && <Loader2 size={13} className="animate-spin" />}
              Créer
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
