'use client'

import { useMemo, useState, useTransition } from 'react'
import {
  Plus, ChevronDown, ChevronRight, CheckCircle2, Circle, Loader2,
  Wallet, DollarSign, TrendingDown, BarChart3, Zap, Pencil, Trash2,
  Undo2, RotateCcw,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  creerBackendDeal, marquerVersementBackend, annulerVersementBackend,
  modifierBackendDeal, supprimerBackendDeal, modifierVersementBackend,
  ajouterVersementBackend, supprimerVersementBackend,
  rembourserBackendDeal, annulerRemboursementBackend,
} from '@/app/(portal)/backend/actions'

// ── Types ──────────────────────────────────────────────────────────

export type BackendOccurrence = {
  id: string
  mois: number
  annee: number
  date_attendue: string
  montant_attendu: number
  montant_recu: number | null
  recu: boolean
  date_recue: string | null
}

export type BackendSale = {
  id: string
  client_name: string
  montant_mensuel: number
  date_debut: string
  versements_total: number
  notes: string | null
  closer_id: string | null
  setter_id: string | null
  methode_paiement: string | null
  rembourse_le?: string | null
  montant_rembourse?: number | null
  raison_remboursement?: string | null
  recurring_occurrences: BackendOccurrence[]
}

export type Person = { id: string; full_name: string; role: string | null; roles: string[] | null }

// ── Helpers ────────────────────────────────────────────────────────

const MOIS_FR = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']
const MOIS_COURT = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc']

function dollar(n: number) {
  return `${new Intl.NumberFormat('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} $`
}

function formatDate(d: string | null) {
  if (!d) return '—'
  return new Date(d + 'T00:00').toLocaleDateString('fr-CA', { year: 'numeric', month: 'short', day: 'numeric' })
}

const METHODES: { value: string; label: string }[] = [
  { value: 'interac', label: 'Interac' },
  { value: 'carte', label: 'Carte' },
  { value: 'alveo', label: 'Alveo' },
  { value: 'virement', label: 'Virement' },
]

function methodeLabel(m: string | null) {
  if (!m) return '—'
  return METHODES.find(x => x.value === m.toLowerCase())?.label ?? m
}

function planLabel(n: number) {
  return n <= 1 ? 'PIF' : `${n} versements`
}

function totals(s: BackendSale) {
  const occs = s.recurring_occurrences
  const rembourse = !!s.rembourse_le
  const montant = occs.reduce((t, o) => t + (o.montant_attendu ?? 0), 0)
  const collecteBrut = occs.filter(o => o.recu).reduce((t, o) => t + (o.montant_recu ?? o.montant_attendu ?? 0), 0)
  const montantRembourse = rembourse ? Number(s.montant_rembourse ?? 0) : 0
  // Cash collecté net : le remboursement est retiré du cash
  const collecte = collecteBrut - montantRembourse
  // Une vente remboursée n'a plus rien à collecter
  const aCollecter = rembourse ? 0 : occs.filter(o => !o.recu).reduce((t, o) => t + (o.montant_attendu ?? 0), 0)
  const paye = !rembourse && occs.length > 0 && occs.every(o => o.recu)
  return { montant, collecteBrut, collecte, montantRembourse, rembourse, aCollecter, paye, recus: occs.filter(o => o.recu).length, total: occs.length }
}

// ── KPI card (même look que Cash / Stats) ──────────────────────────

function KpiCard({ title, value, subtitle, color, icon: Icon }: {
  title: string; value: string; subtitle?: string
  color: 'green' | 'blue' | 'red' | 'violet'
  icon: React.ComponentType<{ size?: number; className?: string }>
}) {
  const c = {
    green:  { bg: 'bg-green-100',  text: 'text-green-600'  },
    blue:   { bg: 'bg-blue-100',   text: 'text-blue-600'   },
    red:    { bg: 'bg-red-100',    text: 'text-red-600'    },
    violet: { bg: 'bg-violet-100', text: 'text-violet-600' },
  }[color]
  return (
    <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-5">
      <div className={cn('inline-flex rounded-lg p-2.5 mb-3', c.bg)}>
        <Icon size={18} className={c.text} />
      </div>
      <p className="text-[26px] font-semibold tabular-nums text-gray-900 tracking-tight">{value}</p>
      <p className="text-xs font-medium text-gray-500 mt-0.5">{title}</p>
      {subtitle && (
        <p className="text-xs text-gray-400 border-t border-gray-100 pt-2.5 mt-3 truncate">{subtitle}</p>
      )}
    </div>
  )
}

// ── Onglet ─────────────────────────────────────────────────────────

export default function BackendSalesTab({ sales, people, isAdmin }: {
  sales: BackendSale[]; people: Person[]; isAdmin: boolean
}) {
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<BackendSale | null>(null)

  const nameById = useMemo(() => new Map(people.map(p => [p.id, p.full_name])), [people])

  // Les ventes remboursées sortent des ventes actives et vont dans la section Remboursements
  const actives = useMemo(() => sales.filter(s => !s.rembourse_le), [sales])
  const remboursees = useMemo(
    () => sales.filter(s => !!s.rembourse_le).sort((a, b) => (b.rembourse_le ?? '').localeCompare(a.rembourse_le ?? '')),
    [sales],
  )

  const all = sales.map(s => ({ s, t: totals(s) }))
  const act = all.filter(x => !x.t.rembourse)
  const totalRembourse = all.reduce((t, x) => t + x.t.montantRembourse, 0)
  const kpi = {
    // Cash collecté de toutes les ventes, moins les remboursements
    collecte:   all.reduce((t, x) => t + x.t.collecte, 0),
    montant:    act.reduce((t, x) => t + x.t.montant, 0),
    aCollecter: act.reduce((t, x) => t + x.t.aCollecter, 0),
    payees:     act.filter(x => x.t.paye).length,
  }
  const pct = kpi.montant > 0 ? Math.round((act.reduce((t, x) => t + x.t.collecte, 0) / kpi.montant) * 100) : 0

  // Regroupement par mois de vente (plus récent en premier)
  const grouped = useMemo(() => {
    const m = new Map<string, BackendSale[]>()
    for (const s of [...actives].sort((a, b) => b.date_debut.localeCompare(a.date_debut))) {
      const k = s.date_debut.slice(0, 7)
      m.set(k, [...(m.get(k) ?? []), s])
    }
    return [...m.entries()]
  }, [actives])

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="text-gray-500 text-sm">Ventes du produit backend (AI She Closes)</p>
        {isAdmin && (
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-violet-600 text-white text-sm font-medium hover:bg-violet-700 transition-colors shadow-sm"
          >
            <Plus size={14} />Ajouter une vente
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <KpiCard title="Cash collecté" value={dollar(kpi.collecte)} icon={Wallet} color="blue"
          subtitle={totalRembourse > 0
            ? `Net après ${dollar(totalRembourse)} remboursé`
            : `${all.reduce((t, x) => t + x.t.recus, 0)} versements reçus`} />
        <KpiCard title="Revenue total" value={dollar(kpi.montant)} icon={DollarSign} color="green"
          subtitle={`${pct} % encaissé`} />
        <KpiCard title="À collecter" value={dollar(kpi.aCollecter)} icon={TrendingDown} color="red"
          subtitle="Solde en attente" />
        <KpiCard title="Ventes" value={String(actives.length)} icon={BarChart3} color="violet"
          subtitle={`${kpi.payees} payées · ${actives.length - kpi.payees} en cours${remboursees.length ? ` · ${remboursees.length} remboursée${remboursees.length > 1 ? 's' : ''}` : ''}`} />
      </div>

      {grouped.length === 0 && remboursees.length === 0 && (
        <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] py-16 text-center text-gray-400 text-sm">
          Aucune vente backend enregistrée
        </div>
      )}

      <div className="space-y-3">
        {grouped.map(([key, list], i) => (
          <MonthSection key={key} monthKey={key} sales={list} nameById={nameById} isAdmin={isAdmin} defaultOpen={i === 0} onEdit={setEditing} />
        ))}
      </div>

      {remboursees.length > 0 && (
        <RefundSection sales={remboursees} nameById={nameById} isAdmin={isAdmin} onEdit={setEditing} />
      )}

      {showModal && <ModalAjout people={people} onClose={() => setShowModal(false)} />}
      {editing && (
        <ModalEdition
          sale={sales.find(x => x.id === editing.id) ?? editing}
          people={people}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

// ── Section mois ───────────────────────────────────────────────────

function MonthSection({ monthKey, sales, nameById, isAdmin, defaultOpen, onEdit }: {
  monthKey: string; sales: BackendSale[]; nameById: Map<string, string>; isAdmin: boolean; defaultOpen: boolean
  onEdit: (s: BackendSale) => void
}) {
  const [open, setOpen] = useState(defaultOpen)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [year, month] = monthKey.split('-').map(Number)

  const ts = sales.map(totals)
  const montant    = ts.reduce((t, x) => t + x.montant, 0)
  const collecte   = ts.reduce((t, x) => t + x.collecte, 0)
  const aCollecter = ts.reduce((t, x) => t + x.aCollecter, 0)

  return (
    <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full px-5 py-4 flex items-center gap-3 hover:bg-gray-50/60 transition-colors text-left"
      >
        <span className="text-gray-400 flex-shrink-0">{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</span>
        <span className="font-semibold text-gray-900 text-sm">{MOIS_FR[month - 1]} {year}</span>
        <div className="flex items-center gap-2 ml-auto">
          <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-green-50 text-green-700">
            <Zap size={8} />{sales.length} vente{sales.length > 1 ? 's' : ''} · {dollar(collecte)}
          </span>
          <span className="text-sm font-bold text-gray-800 tabular-nums">{dollar(collecte)}</span>
          <span className="text-xs text-gray-400">total</span>
        </div>
      </button>

      {open && (
        <div className="border-t border-gray-100 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-xs font-medium text-gray-400 border-b border-gray-100">
                <th className="px-4 py-2.5 text-left whitespace-nowrap">Date</th>
                <th className="px-4 py-2.5 text-left">Cliente</th>
                <th className="px-4 py-2.5 text-left">Closer</th>
                <th className="px-4 py-2.5 text-left">Setter</th>
                <th className="px-4 py-2.5 text-left">Plan</th>
                <th className="px-4 py-2.5 text-right whitespace-nowrap">Montant</th>
                <th className="px-4 py-2.5 text-right whitespace-nowrap">Collecté</th>
                <th className="px-4 py-2.5 text-right whitespace-nowrap">À collecter</th>
                <th className="px-4 py-2.5 text-left">Méthode</th>
                <th className="px-4 py-2.5 text-left">Statut</th>
                {isAdmin && <th className="w-12" />}
              </tr>
            </thead>
            <tbody>
              {sales.map((s, i) => {
                const t = ts[i]
                const isOpen = expanded === s.id
                return (
                  <SaleRow
                    key={s.id} s={s} t={t} isOpen={isOpen} isAdmin={isAdmin}
                    closer={s.closer_id ? nameById.get(s.closer_id) ?? '—' : '—'}
                    setter={s.setter_id ? nameById.get(s.setter_id) ?? '—' : '—'}
                    onToggle={() => setExpanded(p => (p === s.id ? null : s.id))}
                    onEdit={() => onEdit(s)}
                  />
                )
              })}
              <tr className="border-t border-gray-100 bg-gray-50/60 text-xs font-semibold text-gray-600">
                <td colSpan={5} className="px-4 py-2 text-gray-400">Total du mois</td>
                <td className="px-4 py-2 text-right tabular-nums">{dollar(montant)}</td>
                <td className="px-4 py-2 text-right tabular-nums text-blue-600">{dollar(collecte)}</td>
                <td className="px-4 py-2 text-right tabular-nums text-red-600">{aCollecter > 0 ? dollar(aCollecter) : '—'}</td>
                <td colSpan={isAdmin ? 3 : 2} />
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function SaleRow({ s, t, closer, setter, isOpen, isAdmin, onToggle, onEdit }: {
  s: BackendSale; t: ReturnType<typeof totals>; closer: string; setter: string
  isOpen: boolean; isAdmin: boolean; onToggle: () => void; onEdit: () => void
}) {
  return (
    <>
      <tr onClick={onToggle} className="border-b border-gray-100 hover:bg-gray-50/60 cursor-pointer">
        <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{formatDate(s.date_debut)}</td>
        <td className="px-4 py-3 text-gray-900 font-medium whitespace-nowrap">
          <span className="inline-flex items-center gap-1.5">
            {isOpen ? <ChevronDown size={12} className="text-gray-400" /> : <ChevronRight size={12} className="text-gray-400" />}
            {s.client_name}
          </span>
        </td>
        <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{closer}</td>
        <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{setter}</td>
        <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{planLabel(s.versements_total)}</td>
        <td className="px-4 py-3 text-right tabular-nums text-gray-900">{dollar(t.montant)}</td>
        <td className="px-4 py-3 text-right tabular-nums text-blue-600">{dollar(t.collecte)}</td>
        <td className="px-4 py-3 text-right tabular-nums text-red-600">{t.aCollecter > 0 ? dollar(t.aCollecter) : '—'}</td>
        <td className="px-4 py-3 text-gray-500">{methodeLabel(s.methode_paiement)}</td>
        <td className="px-4 py-3 whitespace-nowrap">
          {t.paye
            ? <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-green-50 text-green-700">Payé ✓</span>
            : <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">{t.recus}/{t.total} versements</span>}
        </td>
        {isAdmin && (
          <td className="px-2 py-3 text-right">
            <button
              onClick={e => { e.stopPropagation(); onEdit() }}
              title="Modifier la vente"
              className="p-1.5 rounded text-gray-400 hover:text-violet-600 hover:bg-violet-50 transition-colors"
            >
              <Pencil size={13} />
            </button>
          </td>
        )}
      </tr>
      {isOpen && (
        <tr className="bg-gray-50/40 border-b border-gray-100">
          <td colSpan={isAdmin ? 11 : 10} className="px-4 py-3">
            {s.notes && <p className="text-xs text-gray-400 mb-2">{s.notes}</p>}
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
              {s.recurring_occurrences.map(o => <OccurrenceCard key={o.id} occ={o} isAdmin={isAdmin} />)}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

function OccurrenceCard({ occ, isAdmin }: { occ: BackendOccurrence; isAdmin: boolean }) {
  const [pending, startTransition] = useTransition()
  const toggle = () => {
    if (!isAdmin) return
    startTransition(async () => {
      if (occ.recu) await annulerVersementBackend(occ.id)
      else await marquerVersementBackend(occ.id, occ.montant_attendu)
    })
  }
  return (
    <div
      onClick={toggle}
      className={cn(
        'rounded-lg border p-2.5 bg-white transition-colors',
        occ.recu ? 'bg-green-50 border-green-200' : 'border-gray-200',
        isAdmin && 'cursor-pointer hover:border-violet-400',
      )}
    >
      <div className="flex items-center justify-between gap-1">
        <span className={cn('text-xs font-medium', occ.recu ? 'text-green-700' : 'text-gray-600')}>
          {MOIS_COURT[occ.mois - 1]} {occ.annee}
        </span>
        {pending
          ? <Loader2 size={12} className="animate-spin text-gray-400" />
          : occ.recu ? <CheckCircle2 size={13} className="text-green-500" /> : <Circle size={13} className="text-gray-300" />}
      </div>
      <p className={cn('text-xs mt-1 font-medium tabular-nums', occ.recu ? 'text-green-600' : 'text-gray-500')}>
        {dollar(occ.recu ? (occ.montant_recu ?? occ.montant_attendu) : occ.montant_attendu)}
      </p>
      {occ.recu && occ.date_recue && <p className="text-[10px] text-green-500 mt-0.5">{formatDate(occ.date_recue)}</p>}
    </div>
  )
}

// ── Section Remboursements ─────────────────────────────────────────

function RefundSection({ sales, nameById, isAdmin, onEdit }: {
  sales: BackendSale[]; nameById: Map<string, string>; isAdmin: boolean
  onEdit: (s: BackendSale) => void
}) {
  const [open, setOpen] = useState(false)
  const ts = sales.map(totals)
  const rembourse = ts.reduce((t, x) => t + x.montantRembourse, 0)
  const brut = ts.reduce((t, x) => t + x.collecteBrut, 0)

  return (
    <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] border-red-100 overflow-hidden">
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full px-5 py-4 flex items-center gap-3 hover:bg-red-50/40 transition-colors text-left"
      >
        <span className="text-gray-400 flex-shrink-0">{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</span>
        <Undo2 size={15} className="text-red-500" />
        <span className="font-semibold text-gray-900 text-sm">Remboursements</span>
        <div className="flex items-center gap-2 ml-auto">
          <span className="hidden sm:inline-flex items-center text-[11px] font-medium px-2 py-0.5 rounded-full bg-red-50 text-red-700">
            {sales.length} vente{sales.length > 1 ? 's' : ''} remboursée{sales.length > 1 ? 's' : ''}
          </span>
          <span className="text-sm font-bold text-red-600 tabular-nums">−{dollar(rembourse)}</span>
          <span className="text-xs text-gray-400">retiré du cash</span>
        </div>
      </button>

      {open && (
        <div className="border-t border-gray-100 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-xs font-medium text-gray-400 border-b border-gray-100">
                <th className="px-4 py-2.5 text-left whitespace-nowrap">Remboursée le</th>
                <th className="px-4 py-2.5 text-left">Cliente</th>
                <th className="px-4 py-2.5 text-left whitespace-nowrap">Date de vente</th>
                <th className="px-4 py-2.5 text-left">Closer</th>
                <th className="px-4 py-2.5 text-right whitespace-nowrap">Collecté</th>
                <th className="px-4 py-2.5 text-right whitespace-nowrap">Remboursé</th>
                <th className="px-4 py-2.5 text-right whitespace-nowrap">Net conservé</th>
                <th className="px-4 py-2.5 text-left">Raison</th>
                {isAdmin && <th className="w-12" />}
              </tr>
            </thead>
            <tbody>
              {sales.map((s, i) => {
                const t = ts[i]
                return (
                  <tr key={s.id} className="border-b border-gray-100 hover:bg-gray-50/60">
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{formatDate(s.rembourse_le ?? null)}</td>
                    <td className="px-4 py-3 text-gray-900 font-medium whitespace-nowrap">{s.client_name}</td>
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{formatDate(s.date_debut)}</td>
                    <td className="px-4 py-3 text-gray-700 whitespace-nowrap">{s.closer_id ? nameById.get(s.closer_id) ?? '—' : '—'}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-700">{dollar(t.collecteBrut)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-red-600">−{dollar(t.montantRembourse)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-blue-600">{t.collecte > 0.005 ? dollar(t.collecte) : '—'}</td>
                    <td className="px-4 py-3 text-gray-500 max-w-xs truncate" title={s.raison_remboursement ?? ''}>{s.raison_remboursement || '—'}</td>
                    {isAdmin && (
                      <td className="px-2 py-3 text-right">
                        <button
                          onClick={() => onEdit(s)}
                          title="Modifier la vente"
                          className="p-1.5 rounded text-gray-400 hover:text-violet-600 hover:bg-violet-50 transition-colors"
                        >
                          <Pencil size={13} />
                        </button>
                      </td>
                    )}
                  </tr>
                )
              })}
              <tr className="border-t border-gray-100 bg-gray-50/60 text-xs font-semibold text-gray-600">
                <td colSpan={4} className="px-4 py-2 text-gray-400">Total</td>
                <td className="px-4 py-2 text-right tabular-nums">{dollar(brut)}</td>
                <td className="px-4 py-2 text-right tabular-nums text-red-600">−{dollar(rembourse)}</td>
                <td className="px-4 py-2 text-right tabular-nums text-blue-600">{dollar(brut - rembourse)}</td>
                <td colSpan={isAdmin ? 2 : 1} />
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ── Bloc Remboursement (dans la modale d'édition) ──────────────────

function BlocRemboursement({ sale, pending, run }: {
  sale: BackendSale; pending: boolean
  run: (fn: () => Promise<void>, close?: boolean) => void
}) {
  const t = totals(sale)
  const [ouvert, setOuvert] = useState(false)
  const [montant, setMontant] = useState(t.collecteBrut.toFixed(2))
  const [date, setDate] = useState(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date()))
  const [raison, setRaison] = useState('')

  if (t.rembourse) {
    return (
      <div className="border-t border-gray-100 mt-5 pt-4">
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 flex flex-wrap items-center gap-3">
          <Undo2 size={15} className="text-red-500" />
          <div className="text-sm text-red-800">
            Remboursée le <strong>{formatDate(sale.rembourse_le ?? null)}</strong> : <strong>{dollar(t.montantRembourse)}</strong> retiré du cash collecté
            {sale.raison_remboursement && <span className="block text-xs text-red-600 mt-0.5">{sale.raison_remboursement}</span>}
          </div>
          <button
            type="button" disabled={pending}
            onClick={() => { if (window.confirm(`Annuler le remboursement de ${sale.client_name} ? La vente redevient active.`)) run(() => annulerRemboursementBackend(sale.id), true) }}
            className="ml-auto flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-red-200 bg-white text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
          >
            <RotateCcw size={12} />Annuler le remboursement
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="border-t border-gray-100 mt-5 pt-4">
      {!ouvert ? (
        <button
          type="button" onClick={() => setOuvert(true)} disabled={t.collecteBrut <= 0}
          title={t.collecteBrut <= 0 ? 'Aucun versement reçu à rembourser' : undefined}
          className="flex items-center gap-1.5 px-3 py-2 rounded-full border border-red-200 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-40"
        >
          <Undo2 size={13} />Rembourser la vente
        </button>
      ) : (
        <div className="rounded-lg border border-red-200 bg-red-50/50 p-3 space-y-3">
          <h3 className="text-sm font-semibold text-gray-900">Rembourser la vente</h3>
          <p className="text-xs text-gray-500">
            La vente sort des ventes actives, le montant remboursé est retiré du cash collecté et les versements restants ne sont plus à collecter.
            Cash collecté sur cette vente : <strong>{dollar(t.collecteBrut)}</strong> (avant taxes).
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Montant remboursé avant taxes ($) *</label>
              <input type="number" min="0.01" step="0.01" max={t.collecteBrut} value={montant} onChange={e => setMontant(e.target.value)} className={INPUT} />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Date du remboursement *</label>
              <input type="date" value={date} onChange={e => setDate(e.target.value)} className={INPUT} />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Raison</label>
            <input value={raison} onChange={e => setRaison(e.target.value)} className={INPUT} placeholder="Optionnel" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOuvert(false)} className="px-3 py-1.5 rounded-full text-sm text-gray-500 hover:text-gray-700">Annuler</button>
            <button
              type="button"
              disabled={pending || !date || !(Number(montant) > 0) || Number(montant) > t.collecteBrut + 0.005}
              onClick={() => {
                if (!window.confirm(`Rembourser ${dollar(Number(montant))} à ${sale.client_name} ? Ce montant sera retiré du cash collecté.`)) return
                run(() => rembourserBackendDeal(sale.id, { montant: Number(montant), date, raison: raison.trim() || null }), true)
              }}
              className="px-3 py-1.5 rounded-full bg-red-600 text-white text-sm font-medium hover:bg-red-700 disabled:opacity-50 flex items-center gap-2"
            >
              {pending && <Loader2 size={13} className="animate-spin" />}Confirmer le remboursement
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Modal d'ajout ──────────────────────────────────────────────────

const INPUT = 'w-full border border-black/[0.1] rounded-[12px] px-3 py-2 text-gray-900 text-sm placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-violet-500'

function hasRole(p: Person, r: string) {
  return p.role === r || (p.roles ?? []).includes(r)
}

function ModalAjout({ people, onClose }: { people: Person[]; onClose: () => void }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const closers = people.filter(p => hasRole(p, 'closer_backend') || hasRole(p, 'closer'))
    .sort((a, b) => Number(hasRole(b, 'closer_backend')) - Number(hasRole(a, 'closer_backend')))
  const setters = people.filter(p => hasRole(p, 'setter'))

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const clientName = (fd.get('client_name') as string).trim()
    const montant    = Number(fd.get('montant_mensuel'))
    const dateDebut  = fd.get('date_debut') as string
    const versements = Number(fd.get('versements_total'))
    if (!clientName || !montant || !dateDebut || !versements) {
      setError('Tous les champs obligatoires sont requis.')
      return
    }
    setError(null)
    startTransition(async () => {
      try {
        await creerBackendDeal({
          client_name:      clientName,
          montant_mensuel:  montant,
          date_debut:       dateDebut,
          versements_total: versements,
          notes:            (fd.get('notes') as string).trim() || null,
          closer_id:        (fd.get('closer_id') as string) || null,
          setter_id:        (fd.get('setter_id') as string) || null,
          methode_paiement: (fd.get('methode_paiement') as string) || null,
        })
        onClose()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur inconnue')
      }
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] w-full max-w-md p-6 shadow-2xl">
        <h2 className="text-gray-900 font-semibold text-base mb-5">Ajouter une vente — produit backend</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Nom de la cliente *</label>
            <input name="client_name" className={INPUT} placeholder="Prénom Nom" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Closer</label>
              <select name="closer_id" defaultValue={closers[0]?.id ?? ''} className={INPUT}>
                <option value="">—</option>
                {closers.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Setter</label>
              <select name="setter_id" defaultValue="" className={INPUT}>
                <option value="">—</option>
                {setters.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Montant / versement ($) *</label>
              <input name="montant_mensuel" type="number" min="1" step="0.01" className={INPUT} placeholder="ex: 3500" required />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Nb de versements *</label>
              <input name="versements_total" type="number" min="1" defaultValue={1} className={INPUT} required />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Date de la vente *</label>
              <input name="date_debut" type="date" className={INPUT} required />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Méthode</label>
              <select name="methode_paiement" defaultValue="" className={INPUT}>
                <option value="">—</option>
                {METHODES.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Notes</label>
            <input name="notes" className={INPUT} placeholder="Optionnel" />
          </div>
          {error && <p className="text-red-600 text-xs bg-red-50 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-full text-sm text-gray-500 hover:text-gray-700 transition-colors">Annuler</button>
            <button type="submit" disabled={pending} className="px-4 py-2 rounded-full bg-violet-600 text-white text-sm font-medium hover:bg-violet-700 disabled:opacity-50 transition-colors flex items-center gap-2 shadow-sm">
              {pending && <Loader2 size={13} className="animate-spin" />}
              Créer
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Modal d'édition ────────────────────────────────────────────────

function ModalEdition({ sale, people, onClose }: { sale: BackendSale; people: Person[]; onClose: () => void }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const closers = people.filter(p => hasRole(p, 'closer_backend') || hasRole(p, 'closer'))
  const setters = people.filter(p => hasRole(p, 'setter'))
  const occs = [...sale.recurring_occurrences].sort((a, b) => a.date_attendue.localeCompare(b.date_attendue))

  const run = (fn: () => Promise<void>, close = false) => {
    setError(null)
    startTransition(async () => {
      try { await fn(); if (close) onClose() }
      catch (err) { setError(err instanceof Error ? err.message : 'Erreur inconnue') }
    })
  }

  const saveDeal = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    run(() => modifierBackendDeal(sale.id, {
      client_name:      (fd.get('client_name') as string) ?? '',
      date_debut:       fd.get('date_debut') as string,
      closer_id:        (fd.get('closer_id') as string) || null,
      setter_id:        (fd.get('setter_id') as string) || null,
      methode_paiement: (fd.get('methode_paiement') as string) || null,
      notes:            ((fd.get('notes') as string) ?? '').trim() || null,
    }), true)
  }

  const supprimer = () => {
    if (!window.confirm(`Supprimer la vente de ${sale.client_name} et tous ses versements ? Cette action est définitive.`)) return
    run(() => supprimerBackendDeal(sale.id), true)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] w-full max-w-2xl p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        <h2 className="text-gray-900 font-semibold text-base mb-5">Modifier la vente — {sale.client_name}</h2>

        <form onSubmit={saveDeal} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Nom de la cliente *</label>
              <input name="client_name" defaultValue={sale.client_name} className={INPUT} required />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Date de la vente *</label>
              <input name="date_debut" type="date" defaultValue={sale.date_debut} className={INPUT} required />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Closer</label>
              <select name="closer_id" defaultValue={sale.closer_id ?? ''} className={INPUT}>
                <option value="">—</option>
                {closers.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Setter</label>
              <select name="setter_id" defaultValue={sale.setter_id ?? ''} className={INPUT}>
                <option value="">—</option>
                {setters.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Méthode</label>
              <select name="methode_paiement" defaultValue={sale.methode_paiement ?? ''} className={INPUT}>
                <option value="">—</option>
                {METHODES.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Notes</label>
            <input name="notes" defaultValue={sale.notes ?? ''} className={INPUT} />
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={pending} className="px-4 py-2 rounded-full bg-violet-600 text-white text-sm font-medium hover:bg-violet-700 disabled:opacity-50 flex items-center gap-2 shadow-sm">
              {pending && <Loader2 size={13} className="animate-spin" />}Enregistrer la vente
            </button>
          </div>
        </form>

        <div className="border-t border-gray-100 mt-5 pt-4">
          <h3 className="text-sm font-semibold text-gray-900 mb-2">Versements (montants avant taxes)</h3>
          <div className="space-y-2">
            {occs.map(o => <LigneVersement key={o.id} occ={o} pending={pending} run={run} seul={occs.length === 1} />)}
          </div>
          <AjoutVersement saleId={sale.id} pending={pending} run={run} />
        </div>

        <BlocRemboursement sale={sale} pending={pending} run={run} />

        {error && <p className="text-red-600 text-xs bg-red-50 rounded-lg px-3 py-2 mt-4">{error}</p>}

        <div className="flex justify-between gap-3 pt-5">
          <button type="button" onClick={supprimer} disabled={pending} className="flex items-center gap-1.5 px-3 py-2 rounded-full text-sm text-red-600 hover:bg-red-50 disabled:opacity-50">
            <Trash2 size={13} />Supprimer la vente
          </button>
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-full text-sm text-gray-500 hover:text-gray-700">Fermer</button>
        </div>
      </div>
    </div>
  )
}

function LigneVersement({ occ, pending, run, seul }: {
  occ: BackendOccurrence; pending: boolean; seul: boolean
  run: (fn: () => Promise<void>) => void
}) {
  const [montant, setMontant] = useState(String(occ.recu ? (occ.montant_recu ?? occ.montant_attendu) : occ.montant_attendu))
  const [date, setDate] = useState(occ.date_attendue)
  const [recu, setRecu] = useState(occ.recu)
  const [dateRecue, setDateRecue] = useState(occ.date_recue ?? '')
  const modifie = Number(montant) !== Number(occ.recu ? (occ.montant_recu ?? occ.montant_attendu) : occ.montant_attendu)
    || date !== occ.date_attendue || recu !== occ.recu || (recu && dateRecue !== (occ.date_recue ?? ''))

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 p-2">
      <input type="date" value={date} onChange={e => setDate(e.target.value)} className="border border-gray-200 rounded-md px-2 py-1 text-sm text-gray-900" title="Date prévue" />
      <input type="number" min="0.01" step="0.01" value={montant} onChange={e => setMontant(e.target.value)} className="w-28 border border-gray-200 rounded-md px-2 py-1 text-sm text-gray-900 text-right" title="Montant avant taxes" />
      <span className="text-xs text-gray-400">$</span>
      <label className="flex items-center gap-1 text-xs text-gray-600 ml-2">
        <input type="checkbox" checked={recu} onChange={e => setRecu(e.target.checked)} />Reçu
      </label>
      {recu && (
        <input type="date" value={dateRecue} onChange={e => setDateRecue(e.target.value)} className="border border-gray-200 rounded-md px-2 py-1 text-sm text-gray-900" title="Date reçue" />
      )}
      <div className="ml-auto flex gap-1">
        {modifie && (
          <button
            type="button" disabled={pending}
            onClick={() => run(() => modifierVersementBackend(occ.id, { montant: Number(montant), date_attendue: date, recu, date_recue: recu ? (dateRecue || null) : null }))}
            className="px-2.5 py-1 rounded-full bg-violet-600 text-white text-xs font-medium hover:bg-violet-700 disabled:opacity-50"
          >
            Enregistrer
          </button>
        )}
        {!seul && (
          <button
            type="button" disabled={pending} title="Supprimer ce versement"
            onClick={() => { if (window.confirm('Supprimer ce versement ?')) run(() => supprimerVersementBackend(occ.id)) }}
            className="p-1.5 rounded text-gray-400 hover:text-red-500 hover:bg-red-50 disabled:opacity-50"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>
    </div>
  )
}

function AjoutVersement({ saleId, pending, run }: { saleId: string; pending: boolean; run: (fn: () => Promise<void>) => void }) {
  const [montant, setMontant] = useState('')
  const [date, setDate] = useState('')
  return (
    <div className="flex flex-wrap items-center gap-2 mt-3">
      <span className="text-xs text-gray-500">Ajouter un versement :</span>
      <input type="date" value={date} onChange={e => setDate(e.target.value)} className="border border-gray-200 rounded-md px-2 py-1 text-sm text-gray-900" />
      <input type="number" min="0.01" step="0.01" placeholder="Montant" value={montant} onChange={e => setMontant(e.target.value)} className="w-28 border border-gray-200 rounded-md px-2 py-1 text-sm text-gray-900 text-right" />
      <button
        type="button" disabled={pending || !date || !(Number(montant) > 0)}
        onClick={() => run(async () => { await ajouterVersementBackend(saleId, { montant: Number(montant), date_attendue: date }); setMontant(''); setDate('') })}
        className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-gray-200 text-xs font-medium text-gray-700 hover:border-violet-400 disabled:opacity-40"
      >
        <Plus size={12} />Ajouter
      </button>
    </div>
  )
}
