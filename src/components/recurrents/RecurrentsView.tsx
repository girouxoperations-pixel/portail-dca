'use client'

import { useState, useTransition, useMemo } from 'react'
import Link from 'next/link'
import {
  Plus, ChevronLeft, ChevronRight, CheckCircle2,
  ChevronDown, ChevronUp, RefreshCw, X, Pencil, Search,
  LayoutList, LayoutGrid, Upload, AlertTriangle,
} from 'lucide-react'
import ImportRecurrentsModal from '@/components/recurrents/ImportRecurrentsModal'
import { BoutonPerdu, NotePerdu } from '@/components/recurrents/Perdu'
import { cn }          from '@/lib/utils'
import { dollar, MOIS_FR, formatDate } from '@/lib/constants'
import Badge           from '@/components/ui/Badge'
import Modal           from '@/components/ui/Modal'
import PageHeader      from '@/components/layout/PageHeader'
import {
  creerRecurringDeal, marquerRecu, marquerRecuAvecSoldes, annulerRecu,
  desactiverDeal, reactiverDeal, encaisserProchainVersement,
  modifierRecurringDeal, setMethodePaiement, setCsmId, modifierDateOccurrence,
  annulerDealAvecRaison, supprimerOccurrence,
} from '@/app/(portal)/recurrents/actions'

// ── Types ─────────────────────────────────────────────────────────────

interface Profile {
  id:        string
  full_name: string | null
  role:      string
  roles?:    string[] | null
}

interface Occurrence {
  id:                string
  recurring_deal_id: string
  mois:              number
  annee:             number
  date_attendue:     string
  montant_attendu:   number
  montant_recu:      number | null
  recu:              boolean
  date_recue:        string | null
  cash_entry_id:     string | null
  paye_entry_id:     string | null
}

interface Deal {
  id:                    string
  client_name:           string
  closer_id:             string | null
  setter_id:             string | null
  csm_id:                string | null
  montant_mensuel:       number
  date_debut:            string
  versements_total:      number | null
  actif:                 boolean
  notes:                 string | null
  methode_paiement:      string | null
  annule_le:             string | null
  raison_annulation:     string | null
  recurring_occurrences: Occurrence[]
}

type Filtre = 'retard' | 'aujourdhui' | 'semaine' | 'mois' | 'par_mois' | 'perdus' | 'tout'

/** Versements de l'entente qui n'ont pas été reçus. */
const jamaisRecu = (d: Deal) => d.recurring_occurrences.filter(o => !o.recu).reduce((s, o) => s + o.montant_attendu, 0)

interface Props {
  deals:         Deal[]
  profiles:      Profile[]
  isAdmin:       boolean
  initialFiltre?: string
}

// ── Styles ────────────────────────────────────────────────────────────

const INPUT =
  'w-full px-3 py-2.5 rounded-[12px] border border-black/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-violet-500'

// ── Modal — Nouveau deal ──────────────────────────────────────────────

function ModalNouveauDeal({ profiles, onClose }: {
  profiles: Profile[]
  onClose:  () => void
}) {
  const [pending, startTransition] = useTransition()
  const closers = profiles.filter(p => p.role === 'closer')
  const setters = profiles.filter(p => p.role === 'setter')

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await creerRecurringDeal({
        client_name:       fd.get('client_name') as string,
        closer_id:         (fd.get('closer_id') as string) || null,
        setter_id:         (fd.get('setter_id') as string) || null,
        montant_mensuel:   Number(fd.get('montant_mensuel')),
        date_debut:        fd.get('date_debut') as string,
        versements_total:  Number(fd.get('versements_total') ?? 3),
        notes:             (fd.get('notes') as string) || null,
        methode_paiement:  (fd.get('methode_paiement') as string) || null,
        frequence:         (fd.get('frequence') as string) || null,
      })
      onClose()
    })
  }

  return (
    <Modal titre="Nouvelle entente de paiement" onClose={onClose} maxWidth="max-w-md">
      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Nom du client</label>
          <input name="client_name" required className={INPUT} placeholder="ex: Marie Tremblay" />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Closer</label>
            <select name="closer_id" className={INPUT}>
              <option value="">— Aucun —</option>
              {closers.map(p => (
                <option key={p.id} value={p.id}>{p.full_name ?? p.id}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Setter</label>
            <select name="setter_id" className={INPUT}>
              <option value="">— Aucun —</option>
              {setters.map(p => (
                <option key={p.id} value={p.id}>{p.full_name ?? p.id}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Montant/versement ($)</label>
            <input
              name="montant_mensuel" type="number" min="0" step="0.01"
              required className={INPUT} placeholder="1333.33"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Fréquence</label>
            <select name="frequence" defaultValue="mensuel" className={INPUT}>
              <option value="mensuel">Mensuel</option>
              <option value="hebdomadaire">Hebdomadaire (chaque semaine)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Nombre de versements</label>
          <input
            name="versements_total" type="number" min="1" step="1"
            defaultValue="3" required className={INPUT}
            placeholder="ex: 3, 12, 52…"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Date du 1er versement</label>
            <input name="date_debut" type="date" required className={INPUT} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-gray-700">Méthode de paiement <span className="text-red-500">*</span></label>
            <select name="methode_paiement" required className={INPUT}>
              <option value="" disabled>— Choisir —</option>
              <option value="carte">💳 Carte de crédit</option>
              <option value="virement">🏦 Virement</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-gray-700">Notes</label>
          <textarea
            name="notes" rows={2}
            className={`${INPUT} resize-none`}
            placeholder="Informations supplémentaires…"
          />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose}
            className="px-4 py-2 text-sm text-gray-600 hover:text-gray-900 transition-colors">
            Annuler
          </button>
          <button type="submit" disabled={pending}
            className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium rounded-full transition-colors disabled:opacity-60">
            {pending ? 'Création…' : 'Créer le deal'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ── Badge méthode de paiement (avec quick-set) ───────────────────────

function MethodeBadge({ dealId, methode }: { dealId: string; methode: string | null }) {
  const [pending, startTransition] = useTransition()

  function set(m: string) {
    startTransition(async () => { await setMethodePaiement(dealId, m) })
  }

  if (methode) {
    return (
      <button
        onClick={() => set(methode === 'carte' ? 'virement' : 'carte')}
        disabled={pending}
        title="Cliquer pour changer"
        className={cn(
          'text-[10px] font-semibold px-1.5 py-0.5 rounded transition-opacity disabled:opacity-50',
          methode === 'carte' ? 'bg-blue-50 text-blue-600 hover:bg-blue-100' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100',
        )}
      >
        {methode === 'carte' ? '💳 Carte' : '🏦 Virement'}
      </button>
    )
  }

  return (
    <span className="flex items-center gap-1">
      <button
        onClick={() => set('carte')} disabled={pending}
        className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 text-gray-400 hover:bg-blue-50 hover:text-blue-600 transition-colors disabled:opacity-50"
        title="Carte de crédit"
      >
        💳
      </button>
      <button
        onClick={() => set('virement')} disabled={pending}
        className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 text-gray-400 hover:bg-emerald-50 hover:text-emerald-700 transition-colors disabled:opacity-50"
        title="Virement"
      >
        🏦
      </button>
    </span>
  )
}

// ── Ligne d'occurrence ────────────────────────────────────────────────

function OccurrenceRow({ occ, deal, profileMap, profiles, isAdmin }: {
  occ:        Occurrence
  deal:       Deal
  profileMap: Map<string, string>
  profiles:   Profile[]
  isAdmin:    boolean
}) {
  type SoldeLine = { montant: string; date: string }

  const [showDiff, setShowDiff]         = useState(false)
  const [amount, setAmount]             = useState(String(occ.montant_attendu))
  const [soldeLines, setSoldeLines]     = useState<SoldeLine[]>([{ montant: '', date: '' }])
  const [nextDate, setNextDate]         = useState('')
  const [editOpen, setEditOpen]         = useState(false)
  const [editDate, setEditDate]         = useState(false)
  const [newDate, setNewDate]           = useState(occ.date_attendue)
  const [dateError, setDateError]       = useState('')
  const [pending, startTransition]      = useTransition()
  const [datePending, startDateTrans]   = useTransition()
  const [methodeOverride, setMethodeOverride] = useState<string>(deal.methode_paiement ?? '')
  const [csmIdOverride,   setCsmIdOverride]   = useState<string>(deal.csm_id ?? '')

  const isPartial   = showDiff && !occ.recu && Number(amount) > 0 && Number(amount) < occ.montant_attendu
  const soldeTotal  = soldeLines.reduce((s, l) => s + (Number(l.montant) || 0), 0)
  const soldeReste  = isPartial ? Math.round((occ.montant_attendu - Number(amount) - soldeTotal) * 100) / 100 : 0
  const soldeValid  = !isPartial || soldeLines.every(l => l.date && Number(l.montant) > 0)

  // Versement number within this deal
  const occsSorted      = deal.recurring_occurrences.slice().sort((a, b) => a.date_attendue.localeCompare(b.date_attendue))
  const versementNum    = occsSorted.findIndex(o => o.id === occ.id) + 1
  const versementsTotal = occsSorted.length

  function handleCancelDiff() {
    setShowDiff(false)
    setAmount(String(occ.montant_attendu))
    setSoldeLines([{ montant: '', date: '' }])
    setNextDate('')
  }

  function handleSaveDate() {
    if (!newDate || newDate === occ.date_attendue) { setEditDate(false); return }
    setDateError('')
    startDateTrans(async () => {
      try {
        await modifierDateOccurrence(occ.id, newDate)
        setEditDate(false)
      } catch (e) {
        setDateError(e instanceof Error ? e.message : 'Erreur lors de la mise à jour.')
      }
    })
  }

  const closers = profiles.filter(p => p.role === 'closer')
  const setters = profiles.filter(p => p.role === 'setter')

  const closerNom = deal.closer_id ? (profileMap.get(deal.closer_id) ?? '—') : null
  const setterNom = deal.setter_id ? (profileMap.get(deal.setter_id) ?? '—') : null

  function handleSaveEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await modifierRecurringDeal(deal.id, {
        client_name:      fd.get('client_name') as string,
        closer_id:        (fd.get('closer_id') as string) || null,
        setter_id:        (fd.get('setter_id') as string) || null,
        montant_mensuel:  Number(fd.get('montant_mensuel')),
        versements_total: fd.get('versements_total') ? Number(fd.get('versements_total')) : null,
        notes:            (fd.get('notes') as string) || null,
        methode_paiement: (fd.get('methode_paiement') as string) || null,
      })
      setEditOpen(false)
    })
  }

  // Calcul du délai en jours
  const today    = new Date(); today.setHours(0,0,0,0)
  const dueDate  = new Date(occ.date_attendue + 'T00:00:00')
  const diffDays = Math.round((dueDate.getTime() - today.getTime()) / 86400000)

  const urgency = occ.recu      ? 'done'
    : diffDays < 0              ? 'overdue'
    : diffDays === 0            ? 'today'
    : diffDays <= 7             ? 'soon'
    : 'normal'

  const urgencyBadge = {
    done:    null,
    overdue: <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-700 text-white">En retard</span>,
    today:   <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-600 text-white">Aujourd&apos;hui</span>,
    soon:    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-violet-100 text-violet-700">Dans {diffDays}j</span>,
    normal:  <span className="text-[10px] text-gray-400">Dans {diffDays}j</span>,
  }[urgency]

  const methodeEffective = methodeOverride || deal.methode_paiement || null
  const csmEffective     = csmIdOverride || deal.csm_id || null

  function handleMarquerExact() {
    startTransition(async () => { await marquerRecu(occ.id, occ.montant_attendu, false, methodeEffective, csmEffective) })
  }

  function handleMarquerDiff() {
    const val = Number(amount)
    if (isNaN(val) || val <= 0) return
    startTransition(async () => {
      if (isPartial && soldeValid && soldeLines.some(l => l.date && Number(l.montant) > 0)) {
        const lignes = soldeLines.filter(l => l.date && Number(l.montant) > 0)
        // Ajouter le prochain paiement (montant plein) si une date est spécifiée
        if (nextDate) {
          lignes.push({ montant: String(occ.montant_attendu), date: nextDate })
        }
        await marquerRecuAvecSoldes(occ.id, val, lignes.map(l => ({ montant: Number(l.montant), date: l.date })))
      } else {
        // Montant exact — créer juste le prochain paiement si date spécifiée
        if (nextDate) {
          await marquerRecuAvecSoldes(occ.id, val, [{ montant: occ.montant_attendu, date: nextDate }])
        } else {
          await marquerRecu(occ.id, val, false, methodeEffective, csmEffective)
        }
      }
    })
  }

  function handleAnnuler() {
    if (!confirm('Annuler ce paiement ? Les entrées Cash Collect et Paie seront supprimées.')) return
    startTransition(async () => { await annulerRecu(occ.id) })
  }

  function handleSupprimerOcc() {
    if (!confirm('Supprimer ce versement ? Cette action est irréversible.')) return
    startTransition(async () => { await supprimerOccurrence(occ.id) })
  }

  return (
    <>
      <tr className={cn(
        'border-b border-gray-100 transition-colors',
        urgency === 'overdue' ? 'bg-violet-50/40'
        : urgency === 'today'   ? 'bg-violet-50/20'
        : occ.recu              ? 'bg-green-50/40'
        : 'hover:bg-gray-50/50',
      )}>
        <td className="px-4 py-3">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded tabular-nums">
              #{versementNum}/{versementsTotal}
            </span>
            <Link href={`/recurrents/${deal.id}`} className="font-medium text-gray-800 text-sm hover:text-violet-600 transition-colors">
              {deal.client_name}
            </Link>
            <button onClick={() => setEditOpen(v => !v)} className="text-gray-300 hover:text-violet-500 transition-colors">
              <Pencil size={11} />
            </button>
          </div>
          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
            {closerNom && <span className="text-[11px] text-violet-700 font-medium">{closerNom}</span>}
            {closerNom && setterNom && <span className="text-gray-300 text-[10px]">·</span>}
            {setterNom && <span className="text-[11px] text-blue-600">{setterNom}</span>}
            <MethodeBadge dealId={deal.id} methode={deal.methode_paiement} />
          </div>
        </td>

        {/* Date de contact */}
        <td className="px-4 py-3">
          {!occ.recu ? (
            editDate ? (
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-1">
                  <input
                    type="date" value={newDate} onChange={e => { setNewDate(e.target.value); setDateError('') }}
                    autoFocus
                    className="px-1.5 py-0.5 rounded border border-violet-300 text-xs focus:outline-none focus:ring-1 focus:ring-violet-500"
                  />
                  <button
                    onClick={handleSaveDate} disabled={datePending}
                    className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50"
                  >OK</button>
                  <button
                    onClick={() => { setEditDate(false); setNewDate(occ.date_attendue); setDateError('') }}
                    className="text-[10px] text-gray-400 hover:text-gray-600"
                  >✕</button>
                </div>
                {dateError && <p className="text-[10px] text-red-500 max-w-[200px]">{dateError}</p>}
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-1">
                  <span className="text-sm font-semibold text-gray-800">{formatDate(occ.date_attendue)}</span>
                  <button onClick={() => setEditDate(true)} className="text-gray-300 hover:text-violet-500 transition-colors">
                    <Pencil size={10} />
                  </button>
                </div>
                {urgencyBadge}
              </div>
            )
          ) : (
            <span className="text-xs text-gray-400">{formatDate(occ.date_attendue)}</span>
          )}
        </td>

        {!occ.recu ? (
          <>
            {/* Col 3 — montant attendu + panel diff si ouvert */}
            <td className="px-4 py-3">
              <div className="text-sm tabular-nums text-gray-500">
                {dollar(occ.montant_attendu)}
              </div>
              {showDiff && (
                <div className="mt-2 space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number" value={amount} onChange={e => setAmount(e.target.value)}
                      min="0" step="0.01" autoFocus
                      className="w-28 px-2 py-1 rounded border border-violet-300 text-sm text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-violet-500"
                    />
                    <span className="text-[10px] text-gray-400 whitespace-nowrap">/ {dollar(occ.montant_attendu)}</span>
                  </div>
                  {/* Prochain paiement — toujours visible dans le panneau diff */}
                  <div className="mt-1.5 space-y-1">
                    <p className="text-[10px] font-semibold text-violet-500 uppercase tracking-wide">Prochain paiement</p>
                    <input
                      type="date" value={nextDate}
                      onChange={e => setNextDate(e.target.value)}
                      className="px-1.5 py-0.5 rounded border border-violet-200 text-[11px] focus:outline-none focus:ring-1 focus:ring-violet-400 bg-violet-50 text-violet-800"
                    />
                    {nextDate && <p className="text-[10px] text-violet-400">Créera une occurrence de {dollar(occ.montant_attendu)} à cette date</p>}
                  </div>
                  {isPartial && (
                    <div className="mt-1.5 space-y-1">
                      <p className="text-[10px] font-semibold text-amber-600 uppercase tracking-wide">Soldes à venir</p>
                      {soldeLines.map((line, i) => (
                        <div key={i} className="flex items-center gap-1">
                          <input
                            type="number" value={line.montant} placeholder="Montant"
                            min="0" step="0.01"
                            onChange={e => { const nl = [...soldeLines]; nl[i] = { ...nl[i], montant: e.target.value }; setSoldeLines(nl) }}
                            className="w-20 px-1.5 py-0.5 rounded border border-amber-200 text-xs text-right tabular-nums focus:outline-none focus:ring-1 focus:ring-amber-400 bg-amber-50"
                          />
                          <input
                            type="date" value={line.date}
                            onChange={e => { const nl = [...soldeLines]; nl[i] = { ...nl[i], date: e.target.value }; setSoldeLines(nl) }}
                            className="px-1 py-0.5 rounded border border-amber-200 text-[11px] focus:outline-none focus:ring-1 focus:ring-amber-400 bg-amber-50 text-amber-800"
                          />
                          {soldeLines.length > 1 && (
                            <button onClick={() => setSoldeLines(soldeLines.filter((_, j) => j !== i))} className="text-gray-300 hover:text-red-400 text-xs leading-none">×</button>
                          )}
                        </div>
                      ))}
                      <button
                        onClick={() => setSoldeLines([...soldeLines, { montant: soldeReste > 0 ? String(Math.round(soldeReste * 100) / 100) : '', date: '' }])}
                        className="text-[10px] text-violet-500 hover:text-violet-700 font-medium"
                      >+ Versement</button>
                      {soldeReste !== 0 && (
                        <p className={cn('text-[10px] font-medium', soldeReste > 0 ? 'text-amber-600' : 'text-red-500')}>
                          {soldeReste > 0 ? `Non alloué : ${dollar(soldeReste)}` : `Excès : ${dollar(-soldeReste)}`}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </td>
            {/* Col 4 — actions */}
            <td className="px-4 py-3 text-right">
              {!showDiff ? (
                <div className="flex flex-col items-end gap-1.5">
                  {!deal.methode_paiement && (
                    <select
                      value={methodeOverride}
                      onChange={e => setMethodeOverride(e.target.value)}
                      className="text-[11px] border border-amber-300 rounded px-1.5 py-0.5 bg-amber-50 text-amber-800 focus:outline-none focus:ring-1 focus:ring-amber-400"
                    >
                      <option value="">— Méthode ? —</option>
                      <option value="virement">🏦 Virement</option>
                      <option value="carte">💳 Carte</option>
                    </select>
                  )}
                  {(methodeEffective === 'virement') && !deal.csm_id && (
                    <select
                      value={csmIdOverride}
                      onChange={e => setCsmIdOverride(e.target.value)}
                      className="text-[11px] border border-violet-300 rounded px-1.5 py-0.5 bg-violet-50 text-violet-800 focus:outline-none focus:ring-1 focus:ring-violet-400"
                    >
                      <option value="">— CSM 2% ? —</option>
                      {profiles.filter(p => p.roles?.includes('csm') || p.role === 'csm').map(p => (
                        <option key={p.id} value={p.id}>{p.full_name}</option>
                      ))}
                    </select>
                  )}
                  <button
                    onClick={handleMarquerExact}
                    disabled={pending}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-semibold rounded-full transition-colors disabled:opacity-50"
                  >
                    <CheckCircle2 size={12} />
                    {pending ? 'Enregistrement…' : `Reçu — ${dollar(occ.montant_attendu)}`}
                  </button>
                  <button
                    onClick={() => setShowDiff(true)}
                    className="text-[11px] text-gray-400 hover:text-violet-600 transition-colors"
                  >
                    Montant différent ▾
                  </button>
                  {isAdmin && deal.actif && <BoutonPerdu dealId={deal.id} cliente={deal.client_name} note={deal.notes} jamaisRecu={jamaisRecu(deal)} />}
                  {isAdmin && (
                    <button
                      onClick={handleSupprimerOcc}
                      disabled={pending}
                      className="text-[11px] text-gray-200 hover:text-red-400 transition-colors"
                      title="Supprimer ce versement"
                    >
                      Supprimer ×
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-end gap-1.5">
                  <button
                    onClick={handleMarquerDiff}
                    disabled={pending || !soldeValid}
                    title={!soldeValid ? 'Complétez tous les versements (montant + date)' : undefined}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold rounded-full transition-colors disabled:opacity-50"
                  >
                    <CheckCircle2 size={12} />
                    {pending ? 'Enregistrement…' : isPartial ? `Partiel + ${soldeLines.filter(l => l.date && Number(l.montant) > 0).length} solde${soldeLines.filter(l => l.date && Number(l.montant) > 0).length > 1 ? 's' : ''}` : 'Confirmer'}
                  </button>
                  <button
                    onClick={handleCancelDiff}
                    className="text-[11px] text-gray-400 hover:text-gray-600 transition-colors"
                  >
                    Annuler ✕
                  </button>
                </div>
              )}
            </td>
          </>
        ) : (
          <>
            <td className="px-4 py-3 text-right tabular-nums font-semibold text-green-700">
              {dollar(occ.montant_recu ?? 0)}
            </td>
            <td className="px-4 py-3">
              <div className="flex items-center gap-3 justify-end">
                <div className="flex items-center gap-1.5 text-green-600 text-xs font-medium">
                  <CheckCircle2 size={13} />
                  {occ.date_recue ? formatDate(occ.date_recue) : 'Reçu'}
                </div>
                {isAdmin && (
                  <button
                    onClick={handleAnnuler} disabled={pending}
                    className="text-[11px] text-gray-300 hover:text-red-400 transition-colors"
                  >
                    Annuler
                  </button>
                )}
              </div>
            </td>
          </>
        )}
      </tr>
      {editOpen && (
        <tr>
          <td colSpan={4} className="px-4 pb-3 pt-0">
            <form onSubmit={handleSaveEdit} className="bg-blue-50/40 rounded-lg p-3 space-y-3 border border-blue-100">
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide">Modifier l&apos;entente</p>
                <button type="button" onClick={() => setEditOpen(false)} className="text-gray-300 hover:text-gray-500"><X size={14} /></button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Client</label>
                  <input name="client_name" defaultValue={deal.client_name} required className={INPUT + ' text-sm'} />
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Montant / versement ($)</label>
                  <input name="montant_mensuel" type="number" step="0.01" min="0" defaultValue={deal.montant_mensuel} required className={INPUT + ' text-sm'} />
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Closer</label>
                  <select name="closer_id" defaultValue={deal.closer_id ?? ''} className={INPUT + ' text-sm'}>
                    <option value="">— Aucun —</option>
                    {closers.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Setter</label>
                  <select name="setter_id" defaultValue={deal.setter_id ?? ''} className={INPUT + ' text-sm'}>
                    <option value="">— Aucun —</option>
                    {setters.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Nb versements</label>
                  <select name="versements_total" defaultValue={deal.versements_total ?? ''} className={INPUT + ' text-sm'}>
                    <option value="">—</option>
                    <option value="2">2</option>
                    <option value="3">3</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Méthode de paiement</label>
                  <select name="methode_paiement" defaultValue={deal.methode_paiement ?? ''} className={INPUT + ' text-sm'}>
                    <option value="">— Non spécifié —</option>
                    <option value="carte">💳 Carte de crédit</option>
                    <option value="virement">🏦 Virement</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">Notes</label>
                  <input name="notes" defaultValue={deal.notes ?? ''} className={INPUT + ' text-sm'} />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setEditOpen(false)} className="px-3 py-1.5 text-xs text-gray-500 hover:text-gray-700">Annuler</button>
                <button type="submit" disabled={pending}
                  className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-full transition-colors disabled:opacity-50">
                  {pending ? 'Enregistrement…' : 'Sauvegarder'}
                </button>
              </div>
            </form>
          </td>
        </tr>
      )}
    </>
  )
}

// ── Ligne occurrence avec édition de date inline ─────────────────────

function OccurrenceEditRow({ o, idx }: { o: Occurrence; idx: number }) {
  const [editDate, setEditDate]       = useState(false)
  const [newDate, setNewDate]         = useState(o.date_attendue)
  const [dateError, setDateError]     = useState('')
  const [datePending, startDateTrans] = useTransition()

  function handleSaveDate() {
    if (!newDate || newDate === o.date_attendue) { setEditDate(false); return }
    setDateError('')
    startDateTrans(async () => {
      try {
        await modifierDateOccurrence(o.id, newDate)
        setEditDate(false)
      } catch (e) {
        setDateError(e instanceof Error ? e.message : 'Erreur lors de la mise à jour.')
      }
    })
  }

  return (
    <tr className={cn('hover:bg-gray-50/50', o.recu && 'bg-green-50/30')}>
      <td className="px-5 py-2 font-medium text-gray-700">
        <div>#{idx + 1} <span className="text-gray-400 font-normal text-[11px]">({MOIS_FR[o.mois - 1]} {o.annee})</span></div>
        {!o.recu && (
          editDate ? (
            <div className="flex flex-col gap-1 mt-1">
              <div className="flex items-center gap-1">
                <input
                  type="date" value={newDate}
                  onChange={e => { setNewDate(e.target.value); setDateError('') }}
                  className="px-1.5 py-0.5 rounded border border-violet-200 text-[11px] focus:outline-none focus:ring-1 focus:ring-violet-400"
                />
                <button
                  onClick={handleSaveDate} disabled={datePending}
                  className="text-[10px] font-semibold px-2 py-0.5 bg-violet-600 text-white rounded hover:bg-violet-700 disabled:opacity-50"
                >
                  {datePending ? '…' : 'OK'}
                </button>
                <button onClick={() => { setEditDate(false); setDateError('') }} className="text-gray-300 hover:text-gray-500">
                  <X size={10} />
                </button>
              </div>
              {dateError && <p className="text-[10px] text-red-500 max-w-[200px]">{dateError}</p>}
            </div>
          ) : (
            <div className="flex items-center gap-1 mt-0.5">
              <span className="text-[11px] text-gray-400">{formatDate(o.date_attendue)}</span>
              <button
                onClick={() => setEditDate(true)}
                className="text-gray-200 hover:text-violet-400 transition-colors"
                title="Modifier la date"
              >
                <Pencil size={9} />
              </button>
            </div>
          )
        )}
        {o.recu && (
          <span className="text-[11px] text-gray-400">{formatDate(o.date_attendue)}</span>
        )}
      </td>
      <td className="px-4 py-2 text-right tabular-nums text-gray-600">
        {dollar(o.montant_attendu)}
      </td>
      <td className="px-4 py-2 text-right tabular-nums font-semibold text-gray-800">
        {o.recu ? dollar(o.montant_recu ?? 0) : '—'}
      </td>
      <td className="px-4 py-2 text-gray-500">
        {o.date_recue ? formatDate(o.date_recue) : '—'}
      </td>
      <td className="px-4 py-2">
        <Badge
          variant={o.recu ? 'green' : 'amber'}
          icon={o.recu ? <CheckCircle2 size={9} /> : undefined}
        >
          {o.recu ? 'Reçu' : 'En attente'}
        </Badge>
      </td>
    </tr>
  )
}

// ── Carte deal (historique complet) ──────────────────────────────────

function DealCard({ deal, profileMap, profiles, isAdmin }: {
  deal:       Deal
  profileMap: Map<string, string>
  profiles:   Profile[]
  isAdmin:    boolean
}) {
  const [ouvert, setOuvert]        = useState(true)
  const [editOpen, setEditOpen]    = useState(false)
  const [pending, startTransition] = useTransition()

  const closers = profiles.filter(p => p.role === 'closer')
  const setters = profiles.filter(p => p.role === 'setter')

  const closerNom = deal.closer_id ? (profileMap.get(deal.closer_id) ?? '—') : null
  const setterNom = deal.setter_id ? (profileMap.get(deal.setter_id) ?? '—') : null

  function handleSaveEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await modifierRecurringDeal(deal.id, {
        client_name:      fd.get('client_name') as string,
        closer_id:        (fd.get('closer_id') as string) || null,
        setter_id:        (fd.get('setter_id') as string) || null,
        montant_mensuel:  Number(fd.get('montant_mensuel')),
        versements_total: fd.get('versements_total') ? Number(fd.get('versements_total')) : null,
        notes:            (fd.get('notes') as string) || null,
        methode_paiement: (fd.get('methode_paiement') as string) || null,
      })
      setEditOpen(false)
    })
  }

  const reçues         = deal.recurring_occurrences.filter(o => o.recu)
  const total          = reçues.reduce((s, o) => s + (o.montant_recu ?? 0), 0)
  const nTotal         = deal.versements_total ?? deal.recurring_occurrences.length
  const totalAttendu   = nTotal * deal.montant_mensuel
  const reste          = Math.max(0, totalAttendu - total)
  const versProgress   = `${reçues.length}/${nTotal} versement${nTotal > 1 ? 's' : ''}`
  const hasNextVers    = reçues.length < nTotal
  const nextVersNum    = reçues.length + 1
  const [encaisserOpen, setEncaisserOpen]   = useState(false)
  const [encaisserMontant, setEncaisserMontant] = useState(String(deal.montant_mensuel))
  const [encaisserPending, startEncaisser]  = useTransition()
  const [annulerOpen, setAnnulerOpen]       = useState(false)
  const [raison, setRaison]                 = useState('')
  const [annulerPending, startAnnuler]      = useTransition()

  function handleEncaisser() {
    const val = Number(encaisserMontant)
    if (!val || val <= 0) return
    startEncaisser(async () => {
      await encaisserProchainVersement(deal.id, val)
      setEncaisserOpen(false)
    })
  }

  function handleToggleActif() {
    startTransition(async () => {
      if (deal.actif) await desactiverDeal(deal.id)
      else            await reactiverDeal(deal.id)
    })
  }

  return (
    <div className={cn(
      'rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden transition-all',
      deal.actif ? 'border-gray-100' : 'border-gray-100 opacity-60',
    )}>
      <div className="px-5 py-4 flex items-center gap-4">
        <div className={cn(
          'w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0',
          deal.actif ? 'bg-violet-100 text-violet-700' : 'bg-gray-100 text-gray-400',
        )}>
          {deal.client_name.charAt(0).toUpperCase()}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <Link
              href={`/recurrents/${deal.id}`}
              className="text-sm font-semibold text-gray-900 truncate hover:text-violet-600 transition-colors"
            >
              {deal.client_name}
            </Link>
            <button
              onClick={() => setEditOpen(v => !v)}
              className="text-gray-300 hover:text-violet-500 transition-colors shrink-0"
              title="Modifier"
            >
              <Pencil size={11} />
            </button>
            {!deal.actif && (
              <span className={cn(
                'text-[10px] font-semibold px-1.5 py-0.5 rounded uppercase',
                deal.raison_annulation
                  ? 'bg-red-100 text-red-500'
                  : 'bg-gray-100 text-gray-400',
              )}>
                {deal.raison_annulation ? 'Annulé' : 'Inactif'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 mt-0.5 flex-wrap">
            <span className="text-xs text-gray-400">
              {dollar(deal.montant_mensuel)}/versement
              {closerNom && ` · ${closerNom}`}
              {setterNom && ` + ${setterNom}`}
              {deal.csm_id && ` · CSM: ${profileMap.get(deal.csm_id) ?? '?'}`}
            </span>
            <span className={cn(
              'text-[11px] font-semibold px-2 py-0.5 rounded-full',
              reçues.length === nTotal
                ? 'bg-green-100 text-green-700'
                : 'bg-violet-100 text-violet-700',
            )}>
              {versProgress}
            </span>
            {reçues.length > 0 && (
              <span className="text-[11px] text-green-700 font-medium">
                {dollar(total)} reçu
              </span>
            )}
            {reste > 0 && (
              <span className="text-[11px] text-amber-700 font-medium bg-amber-50 px-2 py-0.5 rounded-full">
                {dollar(reste)} restant
              </span>
            )}
            <MethodeBadge dealId={deal.id} methode={deal.methode_paiement} />
          </div>
          {deal.notes && (
            <p className="text-[11px] text-gray-400 italic mt-0.5 truncate">{deal.notes}</p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {deal.actif && hasNextVers && (
            <button
              onClick={() => setEncaisserOpen(v => !v)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-violet-50 text-violet-700 hover:bg-violet-100 transition-colors"
            >
              <CheckCircle2 size={11} />
              Versement {nextVersNum}
            </button>
          )}
          {isAdmin && deal.actif && (
            <button
              onClick={() => { setAnnulerOpen(v => !v); setEncaisserOpen(false) }}
              className="px-2.5 py-1 rounded text-[11px] font-medium bg-gray-100 text-gray-500 hover:bg-red-50 hover:text-red-500 transition-colors"
            >
              Annuler
            </button>
          )}
          {isAdmin && deal.actif && <BoutonPerdu dealId={deal.id} cliente={deal.client_name} note={deal.notes} jamaisRecu={jamaisRecu(deal)} />}
          {isAdmin && !deal.actif && (
            <button
              onClick={handleToggleActif} disabled={pending}
              className="px-2.5 py-1 rounded text-[11px] font-medium bg-green-50 text-green-600 hover:bg-green-100 transition-colors disabled:opacity-40"
            >
              Réactiver
            </button>
          )}
          <button
            onClick={() => setOuvert(v => !v)}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            {ouvert ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>
      </div>

      {/* Encaisser prochain versement — inline panel */}
      {encaisserOpen && (
        <div className="border-t border-violet-100 bg-violet-50/40 px-5 py-3 flex items-center gap-3">
          <span className="text-sm text-violet-700 font-medium shrink-0">
            Versement {nextVersNum}/{nTotal} —
          </span>
          <input
            type="number" value={encaisserMontant}
            onChange={e => setEncaisserMontant(e.target.value)}
            min="0" step="0.01"
            className="w-32 px-2.5 py-1.5 rounded-[12px] border border-violet-200 text-sm text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-violet-500 bg-white"
          />
          <span className="text-sm text-gray-400">$</span>
          <button
            onClick={handleEncaisser} disabled={encaisserPending}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold rounded-full transition-colors disabled:opacity-50"
          >
            <CheckCircle2 size={12} />
            {encaisserPending ? 'Enregistrement…' : 'Encaisser'}
          </button>
          <button onClick={() => setEncaisserOpen(false)} className="text-gray-300 hover:text-gray-500 ml-auto">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Panel — Annuler l'entente */}
      {annulerOpen && (
        <div className="border-t border-red-100 bg-red-50/40 px-5 py-4 space-y-3">
          <p className="text-xs font-semibold text-red-700">Annuler l&apos;entente récurrente</p>
          <textarea
            value={raison}
            onChange={e => setRaison(e.target.value)}
            placeholder="Raison de l'annulation (optionnel mais recommandé pour le track record)…"
            rows={2}
            className="w-full px-3 py-2 rounded-[12px] border border-red-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-red-400 resize-none"
          />
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                startAnnuler(async () => {
                  await annulerDealAvecRaison(deal.id, raison)
                  setAnnulerOpen(false)
                })
              }}
              disabled={annulerPending}
              className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-full transition-colors disabled:opacity-50"
            >
              {annulerPending ? 'Annulation…' : 'Confirmer l\'annulation'}
            </button>
            <button
              onClick={() => { setAnnulerOpen(false); setRaison('') }}
              className="text-xs text-gray-400 hover:text-gray-600 transition-colors"
            >
              Garder l&apos;entente
            </button>
          </div>
        </div>
      )}

      {/* Raison d'annulation — affiché si deal annulé */}
      {!deal.actif && deal.raison_annulation && (
        <div className="border-t border-red-100 bg-red-50/30 px-5 py-3">
          <p className="text-[11px] text-red-600 font-medium mb-0.5">
            Annulé le {new Date(deal.annule_le!).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
          <p className="text-xs text-red-500 italic">{deal.raison_annulation}</p>
        </div>
      )}

      {/* Edit panel */}
      {editOpen && (
        <form onSubmit={handleSaveEdit} className="border-t border-blue-100 bg-blue-50/30 px-5 py-4 space-y-3">
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide">Modifier l'entente</p>
            <button type="button" onClick={() => setEditOpen(false)} className="text-gray-300 hover:text-gray-500"><X size={14} /></button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Client</label>
              <input name="client_name" defaultValue={deal.client_name} required
                className={INPUT + ' text-sm'} />
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Montant / versement ($)</label>
              <input name="montant_mensuel" type="number" step="0.01" min="0" defaultValue={deal.montant_mensuel} required
                className={INPUT + ' text-sm'} />
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Closer</label>
              <select name="closer_id" defaultValue={deal.closer_id ?? ''} className={INPUT + ' text-sm'}>
                <option value="">— Aucun —</option>
                {closers.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Setter</label>
              <select name="setter_id" defaultValue={deal.setter_id ?? ''} className={INPUT + ' text-sm'}>
                <option value="">— Aucun —</option>
                {setters.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Nb versements</label>
              <select name="versements_total" defaultValue={deal.versements_total ?? ''} className={INPUT + ' text-sm'}>
                <option value="">—</option>
                <option value="2">2</option>
                <option value="3">3</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Méthode de paiement</label>
              <select name="methode_paiement" defaultValue={deal.methode_paiement ?? ''} className={INPUT + ' text-sm'}>
                <option value="">— Non spécifié —</option>
                <option value="carte">💳 Carte de crédit</option>
                <option value="virement">🏦 Virement</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Notes</label>
              <input name="notes" defaultValue={deal.notes ?? ''} className={INPUT + ' text-sm'} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setEditOpen(false)} className="px-3 py-1.5 text-xs text-gray-500 hover:text-gray-700">Annuler</button>
            <button type="submit" disabled={pending}
              className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-full transition-colors disabled:opacity-50">
              {pending ? 'Enregistrement…' : 'Sauvegarder'}
            </button>
          </div>
        </form>
      )}

      {ouvert && (
        <div className="border-t border-gray-100 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-50/80 text-gray-400 font-medium border-b border-gray-100">
                <th className="px-5 py-2 text-left">Versement</th>
                <th className="px-4 py-2 text-right">Attendu</th>
                <th className="px-4 py-2 text-right">Reçu</th>
                <th className="px-4 py-2 text-left">Date reçu</th>
                <th className="px-4 py-2 text-left">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {deal.recurring_occurrences
                .slice()
                .sort((a, b) => a.date_attendue.localeCompare(b.date_attendue))
                .map((o, idx) => (
                <OccurrenceEditRow key={o.id} o={o} idx={idx} />
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-gray-200 bg-gray-50/80 text-xs font-semibold">
                <td className="px-5 py-2 text-gray-500">Total</td>
                <td className="px-4 py-2 text-right tabular-nums text-gray-600">{dollar(totalAttendu)}</td>
                <td className="px-4 py-2 text-right tabular-nums text-green-700">{dollar(total)}</td>
                <td className="px-4 py-2" />
                <td className="px-4 py-2">
                  {reste > 0
                    ? <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full text-[11px]">{dollar(reste)} restant</span>
                    : <span className="text-green-700 text-[11px]">Complété ✓</span>
                  }
                </td>
              </tr>
            </tfoot>
          </table>
          {deal.notes && (
            <p className="px-5 py-2 text-[11px] text-gray-400 italic border-t border-gray-100">{deal.notes}</p>
          )}
        </div>
      )}
    </div>
  )
}

// ── Vue principale ─────────────────────────────────────────────────────

function toValidFiltre(s: string | undefined): Filtre {
  if (s === 'aujourdhui' || s === 'semaine' || s === 'mois' || s === 'par_mois' || s === 'perdus' || s === 'tout') return s
  return 'retard'
}

export default function RecurrentsView({ deals, profiles, isAdmin, initialFiltre }: Props) {
  const now = new Date()
  const [mois,  setMois]     = useState(now.getMonth() + 1)
  const [annee, setAnnee]    = useState(now.getFullYear())
  const [modalOuvert, setModalOuvert]     = useState(false)
  const [importOuvert, setImportOuvert]   = useState(false)
  const [showInactifs, setShowInactifs] = useState(false)
  const [tableView, setTableView]      = useState(false)
  const [filtre, setFiltre]  = useState<Filtre>(() => toValidFiltre(initialFiltre))
  const [search, setSearch]  = useState('')
  const [pending, startTransition] = useTransition()

  const profileMap = useMemo(
    () => new Map(profiles.map(p => [p.id, p.full_name ?? 'Inconnu'])),
    [profiles],
  )

  const filteredDeals = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? deals.filter(d => d.client_name.toLowerCase().includes(q)) : deals
  }, [deals, search])

  const moisLabel = `${MOIS_FR[mois - 1]} ${annee}`

  function navMois(delta: number) {
    let m = mois + delta
    let a = annee
    if (m > 12) { m = 1;  a++ }
    if (m < 1)  { m = 12; a-- }
    setMois(m)
    setAnnee(a)
  }

  // Date du jour au Québec (pas en UTC : le soir, l'UTC est déjà le lendemain)
  const todayQC = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })

  // Occurrences en retard (date passée + non reçues, tous deals actifs)
  const enRetard = useMemo(() => {
    const todayStr = todayQC
    const rows: { occ: Occurrence; deal: Deal }[] = []
    for (const d of filteredDeals) {
      if (!d.actif) continue
      for (const occ of d.recurring_occurrences) {
        if (!occ.recu && occ.date_attendue < todayStr)
          rows.push({ occ, deal: d })
      }
    }
    return rows.sort((a, b) => a.occ.date_attendue.localeCompare(b.occ.date_attendue))
  }, [filteredDeals, todayQC])

  // Versements prévus aujourd'hui (reçus ou non)
  const occsAujourdhui = useMemo(() => {
    const rows: { occ: Occurrence; deal: Deal }[] = []
    for (const d of filteredDeals) {
      if (!d.actif) continue
      for (const occ of d.recurring_occurrences) if (occ.date_attendue === todayQC) rows.push({ occ, deal: d })
    }
    return rows.sort((a, b) => Number(a.occ.recu) - Number(b.occ.recu) || a.deal.client_name.localeCompare(b.deal.client_name))
  }, [filteredDeals, todayQC])

  // Occurrences cette semaine (lundi au dimanche de la semaine courante)
  const occsSemaine = useMemo(() => {
    const today = new Date()
    const dow = today.getDay() // 0=dim, 1=lun, ..., 6=sam
    const daysFromMonday = dow === 0 ? 6 : dow - 1
    const weekStart = new Date(today)
    weekStart.setDate(today.getDate() - daysFromMonday)
    const weekEnd = new Date(weekStart)
    weekEnd.setDate(weekStart.getDate() + 6)
    const weekStartStr = weekStart.toISOString().split('T')[0]
    const weekEndStr   = weekEnd.toISOString().split('T')[0]
    const rows: { occ: Occurrence; deal: Deal }[] = []
    for (const d of filteredDeals) {
      if (!d.actif) continue
      for (const occ of d.recurring_occurrences) {
        if (occ.date_attendue >= weekStartStr && occ.date_attendue <= weekEndStr)
          rows.push({ occ, deal: d })
      }
    }
    return rows.sort((a, b) => a.occ.date_attendue.localeCompare(b.occ.date_attendue))
  }, [filteredDeals])

  // Occurrences pour le mois sélectionné (tous deals actifs)
  const occsMois = useMemo(() => {
    const rows: { occ: Occurrence; deal: Deal }[] = []
    for (const d of filteredDeals) {
      if (!d.actif) continue
      const occ = d.recurring_occurrences.find(o => o.mois === mois && o.annee === annee)
      if (occ) rows.push({ occ, deal: d })
    }
    return rows.sort((a, b) => a.occ.date_attendue.localeCompare(b.occ.date_attendue))
  }, [filteredDeals, mois, annee])

  const nbRecus   = occsMois.filter(r => r.occ.recu).length
  const nbAttente = occsMois.length - nbRecus
  const totalMois = occsMois.filter(r => r.occ.recu).reduce((s, r) => s + (r.occ.montant_recu ?? 0), 0)

  // "Ce mois" quick-filter: current month, not received, from today
  const curMoisFilter = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0]
    const curM = now.getMonth() + 1
    const curY = now.getFullYear()
    const rows: { occ: Occurrence; deal: Deal }[] = []
    for (const d of filteredDeals) {
      if (!d.actif) continue
      for (const occ of d.recurring_occurrences) {
        if (!occ.recu && occ.mois === curM && occ.annee === curY && occ.date_attendue >= todayStr)
          rows.push({ occ, deal: d })
      }
    }
    return rows.sort((a, b) => a.occ.date_attendue.localeCompare(b.occ.date_attendue))
  }, [filteredDeals])

  const actifsDeals   = filteredDeals.filter(d => d.actif)
  // Perdus : du plus récent au plus ancien
  const perdusDeals   = filteredDeals.filter(d => !d.actif && d.raison_annulation === '__PERDU__')
    .sort((a, b) => (b.annule_le ?? '').localeCompare(a.annule_le ?? ''))
  const payePerdu     = (d: Deal) => d.recurring_occurrences.filter(o => o.recu).reduce((s, o) => s + (o.montant_recu ?? 0), 0)
  const annulésDeals  = filteredDeals.filter(d => !d.actif && d.raison_annulation && d.raison_annulation !== '__PERDU__')
  const inactifsDeals = filteredDeals.filter(d => !d.actif && !d.raison_annulation)

  // Detect clients with multiple active deals (likely duplicates)
  const duplicateNames = useMemo(() => {
    const counts = new Map<string, number>()
    for (const d of deals) {
      if (!d.actif) continue
      const key = d.client_name.trim().toLowerCase()
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([name]) => name))
  }, [deals])

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">

      <PageHeader
        titre="Versements"
        subtitle="Suivi des ententes de paiement (2 ou 3 versements)"
        action={
          <div className="flex items-center gap-2">
            <button
              onClick={() => setImportOuvert(true)}
              className="flex items-center gap-2 px-4 py-2.5 border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-sm font-medium rounded-full transition-colors"
            >
              <Upload size={14} />
              Importer CSV
            </button>
            <button
              onClick={() => setModalOuvert(true)}
              className="flex items-center gap-2 px-4 py-2.5 bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold rounded-full transition-colors"
            >
              <Plus size={15} />
              Nouvelle entente
            </button>
          </div>
        }
      />

      {/* ── Recherche ── */}
      <div className="relative max-w-sm">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Rechercher une cliente…"
          className="w-full pl-9 pr-3 py-2 rounded-[12px] border border-black/[0.1] text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 bg-white"
        />
        {search && (
          <button
            onClick={() => setSearch('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-300 hover:text-gray-500"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {/* ── Avertissement doublons ── */}
      {duplicateNames.size > 0 && (
        <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
          <AlertTriangle size={15} className="text-amber-600 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-amber-800">
              {duplicateNames.size} cliente{duplicateNames.size > 1 ? 's ont' : ' a'} plusieurs ententes actives (doublons possibles)
            </p>
            <p className="text-xs text-amber-700 mt-0.5">
              {[...duplicateNames].join(', ')} — Va dans &quot;Tout voir&quot; et annule l&apos;entente en double.
            </p>
          </div>
        </div>
      )}

      {/* ── Filtres rapides ── */}
      <div className="flex flex-wrap gap-1 bg-black/[0.05] p-1 rounded-[20px] w-fit">
        {([
          { key: 'retard',    label: 'En retard',     count: enRetard.length      },
          { key: 'aujourdhui', label: "Aujourd'hui",   count: occsAujourdhui.length },
          { key: 'semaine',   label: 'Cette semaine',  count: occsSemaine.length   },
          { key: 'mois',      label: 'Ce mois',        count: curMoisFilter.length },
          { key: 'par_mois',  label: 'Par mois',       count: occsMois.length      },
          { key: 'perdus',    label: 'Perdus',         count: perdusDeals.length   },
          { key: 'tout',      label: 'Tout voir',      count: 0                    },
        ] as const).map(f => (
          <button
            key={f.key}
            onClick={() => setFiltre(f.key)}
            className={cn(
              'flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-sm font-medium transition-all',
              filtre === f.key
                ? f.key === 'retard'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'bg-white text-violet-700 shadow-sm'
                : 'text-gray-500 hover:text-gray-700',
            )}
          >
            {f.label}
            {f.count > 0 && (
              <span className={cn(
                'text-[11px] font-bold px-1.5 py-0.5 rounded-full',
                filtre === f.key
                  ? f.key === 'retard' ? 'bg-red-500 text-white' : 'bg-violet-100 text-violet-700'
                  : f.key === 'retard' ? 'bg-red-100 text-red-600' : 'bg-gray-200 text-gray-600',
              )}>
                {f.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── Vue filtrée : En retard ── */}
      {filtre === 'retard' && (
        <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] border-2 border-red-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-red-100 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-2 h-2 rounded-full bg-red-600 animate-pulse" />
              <div>
                <h3 className="text-sm font-bold text-red-800">
                  Versements non reçus — {enRetard.length} en retard
                </h3>
                <p className="text-xs text-red-400 mt-0.5">Ces clients n&apos;ont pas encore payé leur versement dû</p>
              </div>
            </div>
            <span className="text-sm font-bold tabular-nums text-red-700">
              {dollar(enRetard.reduce((s, r) => s + r.occ.montant_attendu, 0))}
            </span>
          </div>
          {enRetard.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm text-gray-400">Aucun versement en retard 🎉</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-red-50/60 text-xs font-medium text-red-400 uppercase tracking-wide">
                    <th className="px-4 py-2.5 text-left">Client · Équipe</th>
                    <th className="px-4 py-2.5 text-left">Devait être reçu</th>
                    <th className="px-4 py-2.5 text-right">Montant ($)</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {enRetard.map(({ occ, deal }) => (
                    <OccurrenceRow key={occ.id} occ={occ} deal={deal} profileMap={profileMap} profiles={profiles} isAdmin={isAdmin} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Vue filtrée : Perdus ── */}
      {filtre === 'perdus' && (
        <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
          <div className="px-5 py-4 border-b border-black/[0.06] flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-gray-900">
                Perdus — {perdusDeals.length} entente{perdusDeals.length !== 1 ? 's' : ''}
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">Versements qu&apos;on ne collectera pas. Ils ne comptent plus dans les retards ni les montants à recevoir.</p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-sm font-bold tabular-nums text-gray-900">{dollar(perdusDeals.reduce((s, d) => s + jamaisRecu(d), 0))}</p>
              <p className="text-xs text-gray-500">jamais reçus, avant taxes</p>
            </div>
          </div>
          {perdusDeals.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm text-gray-400">{search ? 'Aucun récurrent perdu pour cette recherche' : 'Aucun récurrent perdu'}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 text-xs font-medium text-gray-500 uppercase tracking-wide whitespace-nowrap">
                    <th className="px-4 py-2.5 text-left">Cliente · Closer</th>
                    <th className="px-4 py-2.5 text-left">Note</th>
                    <th className="px-4 py-2.5 text-left">Perdu le</th>
                    <th className="px-4 py-2.5 text-right">Versements reçus</th>
                    <th className="px-4 py-2.5 text-right">Jamais reçu</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {perdusDeals.map(d => (
                    <tr key={d.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3">
                        <Link href={`/recurrents/${d.id}`} className="font-medium text-gray-900 hover:text-violet-600 transition-colors">{d.client_name}</Link>
                        <div className="text-xs text-gray-500 mt-0.5">{d.closer_id ? profileMap.get(d.closer_id) ?? 'Ancienne closer' : '—'}</div>
                      </td>
                      <td className="px-4 py-3 min-w-[220px] max-w-[320px]"><NotePerdu dealId={d.id} cliente={d.client_name} note={d.notes} /></td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {d.annule_le ? new Date(d.annule_le).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Toronto' }) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-600 whitespace-nowrap">{dollar(payePerdu(d))}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold text-gray-900 whitespace-nowrap">{dollar(jamaisRecu(d))}</td>
                      <td className="px-4 py-3 text-right">
                        {isAdmin && (
                          <button
                            onClick={() => { if (confirm(`Remettre l'entente de ${d.client_name} dans les récurrents actifs ?`)) startTransition(async () => { await reactiverDeal(d.id) }) }}
                            disabled={pending}
                            className="text-xs px-3 py-1.5 rounded-full bg-gray-100 text-gray-700 hover:bg-gray-200 font-medium transition-colors disabled:opacity-40"
                          >
                            Réactiver
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Vue filtrée : Aujourd'hui ── */}
      {filtre === 'aujourdhui' && (
        <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
          <div className="px-5 py-4 border-b border-black/[0.06] flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-gray-900">
                Aujourd&apos;hui — {occsAujourdhui.length} versement{occsAujourdhui.length !== 1 ? 's' : ''}
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                {occsAujourdhui.filter(r => r.occ.recu).length} reçu{occsAujourdhui.filter(r => r.occ.recu).length !== 1 ? 's' : ''} · {occsAujourdhui.filter(r => !r.occ.recu).length} à recevoir
              </p>
            </div>
            <span className="text-sm font-bold tabular-nums text-gray-900">
              {dollar(occsAujourdhui.reduce((s, r) => s + r.occ.montant_attendu, 0))}
            </span>
          </div>
          {occsAujourdhui.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm text-gray-400">Aucun versement prévu aujourd&apos;hui</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 text-xs font-medium text-gray-400 uppercase tracking-wide">
                    <th className="px-4 py-2.5 text-left">Client · Équipe</th>
                    <th className="px-4 py-2.5 text-left">Date attendue</th>
                    <th className="px-4 py-2.5 text-right">Montant ($)</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {occsAujourdhui.map(({ occ, deal }) => (
                    <OccurrenceRow key={occ.id} occ={occ} deal={deal} profileMap={profileMap} profiles={profiles} isAdmin={isAdmin} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Vue filtrée : Cette semaine ── */}
      {filtre === 'semaine' && (
        <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] border-amber-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-amber-100 flex items-center justify-between">
            <h3 className="text-sm font-bold text-amber-800">
              Cette semaine — {occsSemaine.length} versement{occsSemaine.length !== 1 ? 's' : ''}
            </h3>
            <span className="text-sm font-bold tabular-nums text-amber-700">
              {dollar(occsSemaine.reduce((s, r) => s + r.occ.montant_attendu, 0))}
            </span>
          </div>
          {occsSemaine.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm text-gray-400">Aucun versement attendu cette semaine</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-amber-50/60 text-xs font-medium text-amber-400 uppercase tracking-wide">
                    <th className="px-4 py-2.5 text-left">Client · Équipe</th>
                    <th className="px-4 py-2.5 text-left">Date attendue</th>
                    <th className="px-4 py-2.5 text-right">Montant ($)</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {occsSemaine.map(({ occ, deal }) => (
                    <OccurrenceRow key={occ.id} occ={occ} deal={deal} profileMap={profileMap} profiles={profiles} isAdmin={isAdmin} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Vue filtrée : Ce mois ── */}
      {filtre === 'mois' && (
        <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] border-violet-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-violet-100 flex items-center justify-between">
            <h3 className="text-sm font-bold text-violet-800">
              À encaisser ce mois — {curMoisFilter.length} versement{curMoisFilter.length !== 1 ? 's' : ''}
            </h3>
            <span className="text-sm font-bold tabular-nums text-violet-700">
              {dollar(curMoisFilter.reduce((s, r) => s + r.occ.montant_attendu, 0))}
            </span>
          </div>
          {curMoisFilter.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="text-sm text-gray-400">Aucun versement à venir ce mois</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-violet-50/60 text-xs font-medium text-violet-400 uppercase tracking-wide">
                    <th className="px-4 py-2.5 text-left">Client · Équipe</th>
                    <th className="px-4 py-2.5 text-left">Date attendue</th>
                    <th className="px-4 py-2.5 text-right">Montant ($)</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {curMoisFilter.map(({ occ, deal }) => (
                    <OccurrenceRow key={occ.id} occ={occ} deal={deal} profileMap={profileMap} profiles={profiles} isAdmin={isAdmin} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Vue par mois (filtre = par_mois) ── */}
      {filtre === 'par_mois' && (
        <div className="space-y-4">
          {/* Sélecteur de mois */}
          <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] border-violet-100 p-4 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <button
                onClick={() => navMois(-1)}
                className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-800 hover:border-gray-300 transition-colors"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="text-base font-bold text-gray-900 min-w-[160px] text-center">{moisLabel}</span>
              <button
                onClick={() => navMois(+1)}
                className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-800 hover:border-gray-300 transition-colors"
              >
                <ChevronRight size={16} />
              </button>
            </div>
            <div className="flex items-center gap-6">
              <div>
                <p className="text-[11px] text-gray-400 uppercase tracking-wide">À recevoir</p>
                <p className="text-sm font-bold text-amber-600">
                  {nbAttente} · {dollar(occsMois.filter(r => !r.occ.recu).reduce((s, r) => s + r.occ.montant_attendu, 0))}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-gray-400 uppercase tracking-wide">Reçus</p>
                <p className="text-sm font-bold text-green-600">{nbRecus} · {dollar(totalMois)}</p>
              </div>
              <div>
                <p className="text-[11px] text-gray-400 uppercase tracking-wide">Total mois</p>
                <p className="text-sm font-bold text-gray-800">
                  {dollar(occsMois.reduce((s, r) => s + r.occ.montant_attendu, 0))}
                </p>
              </div>
            </div>
          </div>

          {/* Liste des clients */}
          <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
            <div className="px-5 py-3 border-b border-gray-100">
              <h3 className="text-sm font-semibold text-gray-800">
                Clients récurrents — {moisLabel}
              </h3>
            </div>
            {occsMois.length === 0 ? (
              <div className="px-5 py-14 text-center">
                <RefreshCw size={28} className="text-gray-200 mx-auto mb-2" />
                <p className="text-sm text-gray-400">Aucun deal récurrent pour ce mois</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50/80 text-xs font-medium text-gray-400 uppercase tracking-wide">
                      <th className="px-4 py-2.5 text-left">Client · Équipe</th>
                      <th className="px-4 py-2.5 text-left">Date de contact</th>
                      <th className="px-4 py-2.5 text-right">Montant ($)</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {occsMois.map(({ occ, deal }) => (
                      <OccurrenceRow
                        key={occ.id}
                        occ={occ}
                        deal={deal}
                        profileMap={profileMap}
                        profiles={profiles}
                        isAdmin={isAdmin}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Vue complète (filtre = tout) ── */}
      {filtre === 'tout' && enRetard.length > 0 && (
        <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] border-2 border-violet-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-violet-100 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-2 h-2 rounded-full bg-violet-600 animate-pulse" />
              <div>
                <h3 className="text-sm font-bold text-violet-800">
                  Versements non reçus — {enRetard.length} en retard
                </h3>
                <p className="text-xs text-violet-500 mt-0.5">
                  Ces clients n&apos;ont pas encore payé leur versement dû
                </p>
              </div>
            </div>
            <span className="text-sm font-bold tabular-nums text-violet-700">
              {dollar(enRetard.reduce((s, r) => s + r.occ.montant_attendu, 0))}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-violet-50/50 text-xs font-medium text-violet-400 uppercase tracking-wide">
                  <th className="px-4 py-2.5 text-left">Client · Équipe</th>
                  <th className="px-4 py-2.5 text-left">Devait être reçu</th>
                  <th className="px-4 py-2.5 text-right">Montant ($)</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {enRetard.map(({ occ, deal }) => (
                  <OccurrenceRow
                    key={occ.id}
                    occ={occ}
                    deal={deal}
                    profileMap={profileMap}
                    profiles={profiles}
                    isAdmin={isAdmin}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Vue complète : navigation mois + deals ── */}
      {filtre === 'tout' && <>

      <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-4 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navMois(-1)}
            className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-800 hover:border-gray-300 transition-colors"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="text-base font-bold text-gray-900 min-w-[160px] text-center">{moisLabel}</span>
          <button
            onClick={() => navMois(+1)}
            className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center text-gray-500 hover:text-gray-800 hover:border-gray-300 transition-colors"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="flex items-center gap-6">
          <div>
            <p className="text-[11px] text-gray-400 uppercase tracking-wide">À recevoir</p>
            <p className="text-sm font-bold text-amber-600">{nbAttente} paiement{nbAttente !== 1 ? 's' : ''}</p>
          </div>
          <div>
            <p className="text-[11px] text-gray-400 uppercase tracking-wide">Reçus</p>
            <p className="text-sm font-bold text-green-600">{nbRecus} · {dollar(totalMois)}</p>
          </div>
        </div>
      </div>

      {/* ── À encaisser ce mois ── */}
      <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100">
          <h3 className="text-sm font-semibold text-gray-900">
            À encaisser — {moisLabel}
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">
            Ajuste le montant si besoin avant de cocher
          </p>
        </div>

        {occsMois.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <RefreshCw size={28} className="text-gray-200 mx-auto mb-2" />
            <p className="text-sm text-gray-400">Aucun deal récurrent pour ce mois</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50/80 text-xs font-medium text-gray-400 uppercase tracking-wide">
                  <th className="px-4 py-2.5 text-left">Client · Équipe</th>
                  <th className="px-4 py-2.5 text-left">Date de contact</th>
                  <th className="px-4 py-2.5 text-right">Montant ($)</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {occsMois.map(({ occ, deal }) => (
                  <OccurrenceRow
                    key={occ.id}
                    occ={occ}
                    deal={deal}
                    profileMap={profileMap}
                    profiles={profiles}
                    isAdmin={isAdmin}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Deals actifs ── */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
            Deals récurrents actifs ({actifsDeals.length})
          </h3>
          <div className="flex items-center gap-1 bg-gray-100 p-0.5 rounded-lg">
            <button
              onClick={() => setTableView(false)}
              className={cn('p-1.5 rounded-md transition-colors', !tableView ? 'bg-white shadow-sm text-violet-700' : 'text-gray-400 hover:text-gray-600')}
              title="Vue cartes"
            >
              <LayoutGrid size={14} />
            </button>
            <button
              onClick={() => setTableView(true)}
              className={cn('p-1.5 rounded-md transition-colors', tableView ? 'bg-white shadow-sm text-violet-700' : 'text-gray-400 hover:text-gray-600')}
              title="Vue tableau"
            >
              <LayoutList size={14} />
            </button>
          </div>
        </div>

        {actifsDeals.length === 0 ? (
          <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] px-5 py-10 text-center">
            <p className="text-sm text-gray-400">Aucun deal actif</p>
          </div>
        ) : tableView ? (
          <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50/80 text-xs font-medium text-gray-400 uppercase tracking-wide border-b border-gray-100">
                    <th className="px-4 py-2.5 text-left">Cliente</th>
                    <th className="px-4 py-2.5 text-left">Closer · Setter</th>
                    <th className="px-4 py-2.5 text-center">Méthode</th>
                    <th className="px-4 py-2.5 text-center">Versements</th>
                    <th className="px-4 py-2.5 text-right">Attendu</th>
                    <th className="px-4 py-2.5 text-right">Reçu</th>
                    <th className="px-4 py-2.5 text-right">Restant</th>
                    <th className="px-4 py-2.5 text-center">Progression</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {actifsDeals.map(d => {
                    const reçues      = d.recurring_occurrences.filter(o => o.recu)
                    const nTotal      = d.versements_total ?? d.recurring_occurrences.length
                    const totalReçu   = reçues.reduce((s, o) => s + (o.montant_recu ?? 0), 0)
                    const totalAtt    = nTotal * d.montant_mensuel
                    const reste       = Math.max(0, totalAtt - totalReçu)
                    const pct         = totalAtt > 0 ? Math.round((totalReçu / totalAtt) * 100) : 0
                    const closerNom   = d.closer_id ? (profileMap.get(d.closer_id) ?? '—') : null
                    const setterNom   = d.setter_id ? (profileMap.get(d.setter_id) ?? '—') : null
                    return (
                      <tr key={d.id} className="hover:bg-gray-50/50 transition-colors">
                        <td className="px-4 py-3">
                          <Link href={`/recurrents/${d.id}`} className="font-medium text-gray-900 hover:text-violet-600 transition-colors">
                            {d.client_name}
                          </Link>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5 text-xs">
                            {closerNom && <span className="text-violet-700 font-medium">{closerNom}</span>}
                            {closerNom && setterNom && <span className="text-gray-300">·</span>}
                            {setterNom && <span className="text-blue-600">{setterNom}</span>}
                            {!closerNom && !setterNom && <span className="text-gray-300">—</span>}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <MethodeBadge dealId={d.id} methode={d.methode_paiement} />
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={cn(
                            'text-[11px] font-semibold px-2 py-0.5 rounded-full',
                            reçues.length === nTotal ? 'bg-green-100 text-green-700' : 'bg-violet-100 text-violet-700',
                          )}>
                            {reçues.length}/{nTotal}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-gray-500 text-xs">{dollar(totalAtt)}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-green-700 text-xs">{dollar(totalReçu)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-xs">
                          {reste > 0
                            ? <span className="font-semibold text-amber-700">{dollar(reste)}</span>
                            : <span className="text-green-600 font-medium">Complété ✓</span>
                          }
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden min-w-[60px]">
                              <div
                                className={cn('h-full rounded-full', pct === 100 ? 'bg-green-500' : 'bg-violet-500')}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="text-[11px] text-gray-400 tabular-nums w-8 text-right">{pct}%</span>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-gray-200 bg-gray-50 text-xs font-semibold">
                    <td className="px-4 py-2.5 text-gray-500" colSpan={4}>Total ({actifsDeals.length} clientes)</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-gray-600">
                      {dollar(actifsDeals.reduce((s, d) => s + (d.versements_total ?? d.recurring_occurrences.length) * d.montant_mensuel, 0))}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-green-700">
                      {dollar(actifsDeals.reduce((s, d) => s + d.recurring_occurrences.filter(o => o.recu).reduce((ss, o) => ss + (o.montant_recu ?? 0), 0), 0))}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-amber-700">
                      {dollar(actifsDeals.reduce((s, d) => {
                        const reçu = d.recurring_occurrences.filter(o => o.recu).reduce((ss, o) => ss + (o.montant_recu ?? 0), 0)
                        const att  = (d.versements_total ?? d.recurring_occurrences.length) * d.montant_mensuel
                        return s + Math.max(0, att - reçu)
                      }, 0))}
                    </td>
                    <td className="px-4 py-2.5" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {actifsDeals.map(d => (
              <DealCard key={d.id} deal={d} profileMap={profileMap} profiles={profiles} isAdmin={isAdmin} />
            ))}
          </div>
        )}
      </div>

      {/* ── Deals annulés ── */}
      {annulésDeals.length > 0 && (
        <div>
          <button
            onClick={() => setShowInactifs(v => !v)}
            className="flex items-center gap-1.5 text-xs text-red-400 hover:text-red-600 transition-colors mb-3"
          >
            {showInactifs ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            Ententes annulées ({annulésDeals.length})
          </button>
          {showInactifs && (
            <div className="rounded-xl border border-red-100 overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-red-400 bg-red-50 border-b border-red-100">
                    <th className="px-4 py-2.5 text-left">Cliente</th>
                    <th className="px-4 py-2.5 text-left">Annulé le</th>
                    <th className="px-4 py-2.5 text-left">Raison</th>
                    <th className="px-4 py-2.5 text-right">Reçu</th>
                    <th className="px-4 py-2.5 text-right">Attendu</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-red-50">
                  {annulésDeals.map(d => {
                    const reçu   = d.recurring_occurrences.filter(o => o.recu).reduce((s, o) => s + (o.montant_recu ?? 0), 0)
                    const attendu = (d.versements_total ?? d.recurring_occurrences.length) * d.montant_mensuel
                    return (
                      <tr key={d.id} className="hover:bg-red-50/40 transition-colors">
                        <td className="px-4 py-3">
                          <Link href={`/recurrents/${d.id}`} className="font-medium text-gray-700 hover:text-violet-600 transition-colors">
                            {d.client_name}
                          </Link>
                          <div className="text-[11px] text-gray-400 mt-0.5">
                            {d.closer_id ? profileMap.get(d.closer_id) : '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                          {d.annule_le
                            ? new Date(d.annule_le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500 italic max-w-xs">
                          {d.raison_annulation ?? <span className="text-gray-300">Aucune raison</span>}
                        </td>
                        <td className="px-4 py-3 text-right text-xs font-semibold text-green-700 tabular-nums">{dollar(reçu)}</td>
                        <td className="px-4 py-3 text-right text-xs text-gray-400 tabular-nums">{dollar(attendu)}</td>
                        <td className="px-4 py-3 text-right">
                          {isAdmin && (
                            <button
                              onClick={() => { startTransition(async () => { await reactiverDeal(d.id) }) }}
                              disabled={pending}
                              className="text-[11px] px-2 py-1 rounded bg-green-50 text-green-600 hover:bg-green-100 font-medium transition-colors disabled:opacity-40"
                            >
                              Réactiver
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Deals inactifs (complétés, sans raison d'annulation) ── */}
      {inactifsDeals.length > 0 && (
        <div>
          <button
            onClick={() => setShowInactifs(v => !v)}
            className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-gray-600 transition-colors mb-3"
          >
            {showInactifs ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            Deals complétés / inactifs ({inactifsDeals.length})
          </button>
          {showInactifs && (
            <div className="space-y-3">
              {inactifsDeals.map(d => (
                <DealCard key={d.id} deal={d} profileMap={profileMap} profiles={profiles} isAdmin={isAdmin} />
              ))}
            </div>
          )}
        </div>
      )}

      </>}

      {modalOuvert && (
        <ModalNouveauDeal
          profiles={profiles}
          onClose={() => setModalOuvert(false)}
        />
      )}

      {importOuvert && (
        <ImportRecurrentsModal onClose={() => setImportOuvert(false)} />
      )}

    </div>
  )
}
