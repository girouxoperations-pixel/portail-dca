'use client'

import { useMemo, useState } from 'react'
import { Search, CheckCircle2, AlertCircle } from 'lucide-react'
import type { BackendSale, Person } from './BackendSalesTab'

// Onglet « Clients » : toutes les clientes du produit backend, au total.

type ClientRow = BackendSale & { annule_le?: string | null; client_email?: string | null }

type StatutFilter = 'tous' | 'payee' | 'en_cours' | 'annulee'

function dollar(n: number) {
  return `${new Intl.NumberFormat('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} $`
}

function formatDate(d: string | null) {
  if (!d) return '—'
  return new Date(d + 'T00:00').toLocaleDateString('fr-CA', { year: 'numeric', month: 'short', day: 'numeric' })
}

function totals(s: ClientRow) {
  const occs = s.recurring_occurrences ?? []
  const montant = occs.reduce((t, o) => t + (o.montant_attendu ?? 0), 0)
  const collecte = occs.filter(o => o.recu).reduce((t, o) => t + (o.montant_recu ?? o.montant_attendu ?? 0), 0)
  const reste = occs.filter(o => !o.recu).reduce((t, o) => t + (o.montant_attendu ?? 0), 0)
  const annulee = !!s.annule_le
  const payee = !annulee && occs.length > 0 && occs.every(o => o.recu)
  return { montant, collecte, reste, payee, annulee, recus: occs.filter(o => o.recu).length, total: occs.length }
}

export default function BackendClientsTab({ clients, people }: { clients: ClientRow[]; people: Person[] }) {
  const [search, setSearch] = useState('')
  const [statut, setStatut] = useState<StatutFilter>('tous')
  const [closer, setCloser] = useState('')

  const nameOf = useMemo(() => {
    const m = new Map(people.map(p => [p.id, p.full_name]))
    return (id: string | null) => (id ? m.get(id) ?? '—' : '—')
  }, [people])

  const rows = useMemo(
    () => clients
      .map(c => ({ c, t: totals(c) }))
      .sort((a, b) => (b.c.date_debut ?? '').localeCompare(a.c.date_debut ?? '')),
    [clients],
  )

  const closers = useMemo(
    () => Array.from(new Set(clients.map(c => c.closer_id).filter(Boolean) as string[])),
    [clients],
  )

  const filtered = rows.filter(({ c, t }) => {
    if (search) {
      const q = search.toLowerCase()
      if (!c.client_name.toLowerCase().includes(q) && !(c.client_email ?? '').toLowerCase().includes(q)) return false
    }
    if (closer && c.closer_id !== closer) return false
    if (statut === 'payee' && !t.payee) return false
    if (statut === 'en_cours' && (t.payee || t.annulee)) return false
    if (statut === 'annulee' && !t.annulee) return false
    return true
  })

  const actives = rows.filter(r => !r.t.annulee)
  const totalVendu = actives.reduce((s, r) => s + r.t.montant, 0)
  const totalCollecte = rows.reduce((s, r) => s + r.t.collecte, 0)
  const totalReste = actives.reduce((s, r) => s + r.t.reste, 0)

  return (
    <div className="space-y-5">
      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat label="Clientes backend" value={String(actives.length)} sub={`${rows.length - actives.length} annulée(s)`} />
        <Stat label="Total vendu" value={dollar(totalVendu)} />
        <Stat label="Cash collecté" value={dollar(totalCollecte)} tone="green" />
        <Stat label="À collecter" value={dollar(totalReste)} tone="amber" />
      </div>

      {/* Filtres */}
      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Rechercher par nom ou courriel…"
            className="bg-white border border-gray-200 rounded-lg pl-8 pr-3 py-1.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-violet-500 w-60"
          />
        </div>
        <select
          value={statut}
          onChange={e => setStatut(e.target.value as StatutFilter)}
          className="bg-white border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
        >
          <option value="tous">Tous statuts</option>
          <option value="payee">Payée au complet</option>
          <option value="en_cours">Paiements en cours</option>
          <option value="annulee">Annulée</option>
        </select>
        <select
          value={closer}
          onChange={e => setCloser(e.target.value)}
          className="bg-white border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
        >
          <option value="">Tous les closers</option>
          {closers.map(id => <option key={id} value={id}>{nameOf(id)}</option>)}
        </select>
        <span className="text-xs text-gray-400 ml-auto">{filtered.length} cliente{filtered.length !== 1 ? 's' : ''}</span>
      </div>

      {/* Tableau */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto shadow-sm">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50 text-xs text-gray-500">
              <th className="text-left px-4 py-3 font-semibold w-10">#</th>
              <th className="text-left px-4 py-3 font-semibold">Cliente</th>
              <th className="text-left px-4 py-3 font-semibold hidden md:table-cell">Date</th>
              <th className="text-left px-4 py-3 font-semibold hidden lg:table-cell">Closer</th>
              <th className="text-left px-4 py-3 font-semibold hidden lg:table-cell">Setter</th>
              <th className="text-right px-4 py-3 font-semibold">Montant</th>
              <th className="text-right px-4 py-3 font-semibold">Collecté</th>
              <th className="text-right px-4 py-3 font-semibold">Statut</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {filtered.length === 0 && (
              <tr><td colSpan={8} className="text-center py-10 text-gray-400">Aucune cliente</td></tr>
            )}
            {filtered.map(({ c, t }, i) => (
              <tr key={c.id} className={t.annulee ? 'opacity-50 bg-gray-50' : t.payee ? 'bg-green-50/50 hover:bg-green-50' : 'hover:bg-gray-50'}>
                <td className="px-4 py-3 text-gray-400 text-xs">{i + 1}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-900">{c.client_name}</div>
                  {c.client_email && <div className="text-xs text-gray-400">{c.client_email}</div>}
                </td>
                <td className="px-4 py-3 text-gray-500 text-xs hidden md:table-cell">{formatDate(c.date_debut)}</td>
                <td className="px-4 py-3 text-gray-700 hidden lg:table-cell">{nameOf(c.closer_id)}</td>
                <td className="px-4 py-3 text-gray-700 hidden lg:table-cell">{nameOf(c.setter_id)}</td>
                <td className="px-4 py-3 text-right text-gray-900">{dollar(t.montant)}</td>
                <td className="px-4 py-3 text-right text-gray-700">
                  {dollar(t.collecte)}
                  <div className="text-[10px] text-gray-400">{t.recus}/{t.total} versement{t.total !== 1 ? 's' : ''}</div>
                </td>
                <td className="px-4 py-3 text-right">
                  {t.annulee ? (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">Annulée</span>
                  ) : t.payee ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-green-100 text-green-700">
                      <CheckCircle2 size={10} />Payée
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">
                      <AlertCircle size={10} />reste {dollar(t.reste)}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Stat({ label, value, sub, tone = 'default' }: { label: string; value: string; sub?: string; tone?: 'default' | 'green' | 'amber' }) {
  const s = {
    default: 'bg-white border-gray-200 text-gray-900',
    green: 'bg-green-50 border-green-200 text-green-700',
    amber: 'bg-amber-50 border-amber-200 text-amber-700',
  }[tone]
  return (
    <div className={`rounded-xl border p-4 shadow-sm ${s}`}>
      <p className="text-xs font-medium opacity-80">{label}</p>
      <p className="text-xl font-bold mt-1">{value}</p>
      {sub && <p className="text-xs mt-0.5 opacity-60">{sub}</p>}
    </div>
  )
}
