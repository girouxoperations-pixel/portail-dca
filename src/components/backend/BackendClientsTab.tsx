'use client'

import { Fragment, useMemo, useState, useTransition } from 'react'
import { Search, CheckCircle2, AlertCircle, StickyNote, Trash2 } from 'lucide-react'
import type { BackendSale, Person } from './BackendSalesTab'
import { cocherSmsBackend, ajouterNoteBackend, supprimerNoteBackend } from '@/app/(portal)/backend/actions'

// Onglet « Clients » : toutes les clientes du produit backend, au total.

type ClientRow = BackendSale & { annule_le?: string | null; client_email?: string | null }

type StatutFilter = 'tous' | 'payee' | 'en_cours' | 'annulee' | 'remboursee'
type SmsFilter = 'tous' | 'sms1' | 'sms2' | 'sms3' | 'complet'

export type SuiviCsm = {
  deal_id: string
  sms1_le: string | null; sms1_par: string | null
  sms2_le: string | null; sms2_par: string | null
  sms3_le: string | null; sms3_par: string | null
}

export type NoteBackend = {
  id: string
  deal_id: string
  texte: string
  auteur_id: string | null
  created_at: string
}

function aujourdhui() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date())
}

function smsFaits(s: SuiviCsm | undefined) {
  return [s?.sms1_le, s?.sms2_le, s?.sms3_le].filter(Boolean).length
}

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
  const remboursee = !!s.rembourse_le
  const montantRembourse = remboursee ? Number(s.montant_rembourse ?? 0) : 0
  // Cash collecté net : le remboursement est retiré
  const collecte = occs.filter(o => o.recu).reduce((t, o) => t + (o.montant_recu ?? o.montant_attendu ?? 0), 0) - montantRembourse
  const reste = remboursee ? 0 : occs.filter(o => !o.recu).reduce((t, o) => t + (o.montant_attendu ?? 0), 0)
  const annulee = !!s.annule_le
  const payee = !annulee && !remboursee && occs.length > 0 && occs.every(o => o.recu)
  return { montant, collecte, montantRembourse, reste, payee, annulee, remboursee, recus: occs.filter(o => o.recu).length, total: occs.length }
}

export default function BackendClientsTab({ clients, people, suivis, notes, userId, isAdmin }: {
  clients: ClientRow[]
  people: Person[]
  suivis: SuiviCsm[]
  notes: NoteBackend[]
  userId: string
  isAdmin: boolean
}) {
  const [search, setSearch] = useState('')
  const [statut, setStatut] = useState<StatutFilter>('tous')
  const [closer, setCloser] = useState('')
  const [smsFilter, setSmsFilter] = useState<SmsFilter>('tous')
  const [ouverte, setOuverte] = useState<string | null>(null)

  const suiviPar = useMemo(() => new Map(suivis.map(x => [x.deal_id, x])), [suivis])
  const notesPar = useMemo(() => {
    const m = new Map<string, NoteBackend[]>()
    for (const n of notes) m.set(n.deal_id, [...(m.get(n.deal_id) ?? []), n])
    return m
  }, [notes])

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
    if (statut === 'en_cours' && (t.payee || t.annulee || t.remboursee)) return false
    if (statut === 'annulee' && !t.annulee) return false
    if (statut === 'remboursee' && !t.remboursee) return false
    if (smsFilter !== 'tous') {
      const sv = suiviPar.get(c.id)
      if (smsFilter === 'complet' && smsFaits(sv) < 3) return false
      if (smsFilter === 'sms1' && sv?.sms1_le) return false
      if (smsFilter === 'sms2' && (!sv?.sms1_le || sv?.sms2_le)) return false
      if (smsFilter === 'sms3' && (!sv?.sms2_le || sv?.sms3_le)) return false
    }
    return true
  })

  const actives = rows.filter(r => !r.t.annulee && !r.t.remboursee)
  const nbRemboursees = rows.filter(r => r.t.remboursee).length
  const totalVendu = actives.reduce((s, r) => s + r.t.montant, 0)
  const totalCollecte = rows.reduce((s, r) => s + r.t.collecte, 0)
  const totalReste = actives.reduce((s, r) => s + r.t.reste, 0)

  return (
    <div className="space-y-5">
      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat label="Clientes backend" value={String(actives.length)} sub={`${rows.length - actives.length - nbRemboursees} annulée(s) · ${nbRemboursees} remboursée(s)`} />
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
            className="bg-white border border-black/[0.1] rounded-[12px] pl-8 pr-3 py-1.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-violet-500 w-60"
          />
        </div>
        <select
          value={statut}
          onChange={e => setStatut(e.target.value as StatutFilter)}
          className="bg-white border border-black/[0.1] rounded-[12px] px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
        >
          <option value="tous">Tous statuts</option>
          <option value="payee">Payée au complet</option>
          <option value="en_cours">Paiements en cours</option>
          <option value="annulee">Annulée</option>
          <option value="remboursee">Remboursée</option>
        </select>
        <select
          value={closer}
          onChange={e => setCloser(e.target.value)}
          className="bg-white border border-black/[0.1] rounded-[12px] px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
        >
          <option value="">Tous les closers</option>
          {closers.map(id => <option key={id} value={id}>{nameOf(id)}</option>)}
        </select>
        <select
          value={smsFilter}
          onChange={e => setSmsFilter(e.target.value as SmsFilter)}
          className="bg-white border border-black/[0.1] rounded-[12px] px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
        >
          <option value="tous">Tous les suivis</option>
          <option value="sms1">SMS 1 à faire</option>
          <option value="sms2">SMS 2 à faire</option>
          <option value="sms3">SMS 3 à faire</option>
          <option value="complet">Suivi complété</option>
        </select>
        <span className="text-xs text-gray-400 ml-auto">{filtered.length} cliente{filtered.length !== 1 ? 's' : ''}</span>
      </div>

      {/* Tableau */}
      <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-x-auto">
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
              <th className="text-left px-4 py-3 font-semibold">Suivi CSM</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {filtered.length === 0 && (
              <tr><td colSpan={9} className="text-center py-10 text-gray-400">Aucune cliente</td></tr>
            )}
            {filtered.map(({ c, t }, i) => {
              const notesCliente = notesPar.get(c.id) ?? []
              const estOuverte = ouverte === c.id
              return (
              <Fragment key={c.id}>
              <tr className={t.annulee || t.remboursee ? 'opacity-50 bg-gray-50' : t.payee ? 'bg-green-50/50 hover:bg-green-50' : 'hover:bg-gray-50'}>
                <td className="px-4 py-3 text-gray-400 text-xs">{i + 1}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-900">{c.client_name}</div>
                  {c.client_email && <div className="text-xs text-gray-400">{c.client_email}</div>}
                  <button
                    onClick={() => setOuverte(estOuverte ? null : c.id)}
                    className={`mt-1 inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded ${
                      estOuverte ? 'bg-violet-600 text-white' : notesCliente.length ? 'bg-violet-50 text-violet-700 hover:bg-violet-100' : 'text-gray-400 hover:text-violet-600'
                    }`}
                  >
                    <StickyNote size={11} />Notes{notesCliente.length ? ` (${notesCliente.length})` : ''}
                  </button>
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
                  {t.remboursee ? (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-red-50 text-red-600">Remboursée {dollar(t.montantRembourse)}</span>
                  ) : t.annulee ? (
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
                <td className="px-4 py-3">
                  <SuiviSms dealId={c.id} suivi={suiviPar.get(c.id)} nameOf={nameOf} />
                </td>
              </tr>
              {estOuverte && (
                <tr className="bg-violet-50/40">
                  <td colSpan={9} className="px-4 py-4">
                    <NotesCliente dealId={c.id} notes={notesCliente} nameOf={nameOf} userId={userId} isAdmin={isAdmin} />
                  </td>
                </tr>
              )}
              </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Suivi CSM : SMS 1, 2, 3 cochés avec la date ────────────────────

function SuiviSms({ dealId, suivi, nameOf }: { dealId: string; suivi: SuiviCsm | undefined; nameOf: (id: string | null) => string }) {
  const [pending, start] = useTransition()
  const [erreur, setErreur] = useState<string | null>(null)

  const sauver = (n: 1 | 2 | 3, date: string | null) => {
    setErreur(null)
    start(async () => {
      try { await cocherSmsBackend(dealId, n, date) }
      catch (e) { setErreur(e instanceof Error ? e.message : 'Erreur') }
    })
  }

  return (
    <div className={`flex gap-3 ${pending ? 'opacity-50' : ''}`}>
      {([1, 2, 3] as const).map(n => {
        const le = suivi?.[`sms${n}_le`] ?? null
        const par = suivi?.[`sms${n}_par`] ?? null
        return (
          <div key={n} className="flex flex-col items-start gap-0.5 min-w-[84px]">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={!!le}
                disabled={pending}
                onChange={e => sauver(n, e.target.checked ? aujourdhui() : null)}
                className="h-3.5 w-3.5 accent-violet-600"
              />
              SMS {n}
            </label>
            {le && (
              <input
                type="date"
                value={le}
                disabled={pending}
                onChange={e => e.target.value && sauver(n, e.target.value)}
                title={par ? `Fait par ${nameOf(par)}` : undefined}
                className="text-[10px] text-gray-500 bg-transparent border border-transparent hover:border-gray-200 rounded px-0.5 w-[92px]"
              />
            )}
          </div>
        )
      })}
      {erreur && <span className="text-[10px] text-red-500">{erreur}</span>}
    </div>
  )
}

// ── Notes de suivi d'une cliente ─────────────────────────────────

function NotesCliente({ dealId, notes, nameOf, userId, isAdmin }: {
  dealId: string; notes: NoteBackend[]; nameOf: (id: string | null) => string; userId: string; isAdmin: boolean
}) {
  const [texte, setTexte] = useState('')
  const [pending, start] = useTransition()
  const [erreur, setErreur] = useState<string | null>(null)

  const ajouter = () => {
    if (!texte.trim()) return
    setErreur(null)
    start(async () => {
      try { await ajouterNoteBackend(dealId, texte); setTexte('') }
      catch (e) { setErreur(e instanceof Error ? e.message : 'Erreur') }
    })
  }

  const supprimer = (id: string) => {
    if (!confirm('Supprimer cette note ?')) return
    start(async () => {
      try { await supprimerNoteBackend(id) }
      catch (e) { setErreur(e instanceof Error ? e.message : 'Erreur') }
    })
  }

  return (
    <div className="space-y-3 max-w-3xl">
      <div className="flex gap-2 items-start">
        <textarea
          value={texte}
          onChange={e => setTexte(e.target.value)}
          placeholder="Ajouter une note de suivi…"
          rows={2}
          className="flex-1 bg-white border border-black/[0.1] rounded-[12px] px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-violet-500"
        />
        <button
          onClick={ajouter}
          disabled={pending || !texte.trim()}
          className="px-3 py-2 rounded-full bg-violet-600 text-white text-sm font-medium hover:bg-violet-700 disabled:opacity-40"
        >
          Ajouter
        </button>
      </div>
      {erreur && <p className="text-xs text-red-500">{erreur}</p>}
      {notes.length === 0 ? (
        <p className="text-xs text-gray-400">Aucune note pour l’instant.</p>
      ) : (
        <ul className="space-y-2">
          {notes.map(n => (
            <li key={n.id} className="bg-white border border-gray-200 rounded-lg px-3 py-2">
              <div className="flex items-center justify-between gap-2 text-[11px] text-gray-400">
                <span>
                  {nameOf(n.auteur_id)} · {new Date(n.created_at).toLocaleString('fr-CA', { timeZone: 'America/Toronto', dateStyle: 'medium', timeStyle: 'short' })}
                </span>
                {(n.auteur_id === userId || isAdmin) && (
                  <button onClick={() => supprimer(n.id)} disabled={pending} className="text-gray-300 hover:text-red-500" title="Supprimer">
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
              <p className="text-sm text-gray-800 whitespace-pre-wrap mt-0.5">{n.texte}</p>
            </li>
          ))}
        </ul>
      )}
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
      <p className="text-[21px] font-semibold mt-1 tracking-tight">{value}</p>
      {sub && <p className="text-xs mt-0.5 opacity-60">{sub}</p>}
    </div>
  )
}
