'use client'

import { useState } from 'react'
import {
  TrendingUp, GraduationCap, CheckCircle2,
  Search, AlertCircle, BarChart2, Users, LineChart,
} from 'lucide-react'
import BackendSalesTab, { type Person, type BackendSale } from './BackendSalesTab'
import BackendSuccessionTab, { type BackendEntry } from './BackendSuccessionTab'
import BackendStatsTab from './BackendStatsTab'
import BackendClientsTab, { type SuiviCsm, type NoteBackend } from './BackendClientsTab'

// ── Types ──────────────────────────────────────────────────────────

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
  deals: BackendSale[]
  people: Person[]
  formationClients: FormationClient[]
  isAdmin: boolean
  canEnterStats: boolean
  suivis: SuiviCsm[]
  notes: NoteBackend[]
  userId: string
  /** Closer backend : ne reçoit que ses propres ventes */
  seulementSesVentes?: boolean
}

// ── Helpers ──────────────────────────────────────────────────────

function dollar(n: number) {
  return `${new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 0 }).format(n)} $`
}

function formatDate(d: string | null) {
  if (!d) return '—'
  return new Date(d + 'T00:00').toLocaleDateString('fr-CA', { year: 'numeric', month: 'short', day: 'numeric' })
}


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

type TabId = 'succession' | 'formation' | 'backend' | 'stats' | 'clients'

// ── Main view ────────────────────────────────────────────────────

export default function BackendView({ entries, deals, people, formationClients, isAdmin, canEnterStats, suivis, notes, userId, seulementSesVentes = false }: BackendViewProps) {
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
          <p className="text-gray-500 text-sm">
            {seulementSesVentes
              ? 'Tes ventes du produit backend et la liste des élèves'
              : 'Suivi des formations et du produit backend'}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-1 rounded-full bg-black/[0.05] border border-gray-200 w-fit">
        <TabBtn id="succession" active={activeTab === 'succession'} onClick={() => setActiveTab('succession')} icon={<BarChart2 size={14} />}   label="Succession" />
        <TabBtn id="formation"  active={activeTab === 'formation'}  onClick={() => setActiveTab('formation')}  icon={<GraduationCap size={14} />} label="Formation" />
        <TabBtn id="backend"    active={activeTab === 'backend'}    onClick={() => setActiveTab('backend')}    icon={<TrendingUp size={14} />}    label="Produit backend" />
        <TabBtn id="stats"      active={activeTab === 'stats'}      onClick={() => setActiveTab('stats')}      icon={<LineChart size={14} />}     label="Stats" />
        <TabBtn id="clients"    active={activeTab === 'clients'}    onClick={() => setActiveTab('clients')}    icon={<Users size={14} />}         label="Clients" />
      </div>

      {activeTab === 'succession' && <BackendSuccessionTab entries={entries} isAdmin={canEnterStats} />}
      {activeTab === 'formation'  && <FormationTab clients={formationClients} />}
      {activeTab === 'backend'    && <BackendSalesTab sales={deals} people={people} isAdmin={canEnterStats} />}
      {activeTab === 'stats'      && <BackendStatsTab sales={deals} entries={entries} people={people} />}
      {activeTab === 'clients'    && <BackendClientsTab clients={deals} people={people} suivis={suivis} notes={notes} userId={userId} isAdmin={isAdmin} />}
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
            className="bg-white border border-black/[0.1] rounded-[12px] pl-8 pr-3 py-1.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-violet-500 w-52"
          />
        </div>

        {/* Date d'entrée */}
        <input
          type="date"
          value={dateFilter}
          onChange={e => setDateFilter(e.target.value)}
          title="Filtrer par date d'entrée"
          className="bg-white border border-black/[0.1] rounded-[12px] px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
        />

        {/* Statut paiement */}
        <select
          value={paiementFilter}
          onChange={e => setPaiementFilter(e.target.value as PaiementFilter)}
          className="bg-white border border-black/[0.1] rounded-[12px] px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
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
          className="bg-white border border-black/[0.1] rounded-[12px] px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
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
      <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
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
