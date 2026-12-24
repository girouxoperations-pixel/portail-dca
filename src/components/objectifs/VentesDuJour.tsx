'use client'

// « Mes ventes du jour » dans Ma journée : les ventes et les récurrents arrivés tout seuls (GHL et Make),
// à vérifier. Une erreur se signale ; la gestion la corrige depuis « À vérifier » de Cash / Stats.
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Flag, Plus, Check, Zap } from 'lucide-react'
import { cn } from '@/lib/utils'
import { signalerVente } from '@/app/(portal)/objectifs/actions'

export interface VenteJour {
  id: string
  client: string
  valeur: number
  cash: number
  type: 'pif' | 'versements' | 'alveo' | 'recurrent'
  partenaire: string | null      // la setter (pour une closer) ou la closer (pour une setter)
  signalee: boolean
}

const argent = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(n)
const TYPES: Record<VenteJour['type'], string> = { pif: 'Payé en entier', versements: 'Versements', alveo: 'Alveo', recurrent: 'Récurrent' }

function Formulaire({ placeholder, onEnvoyer, onAnnuler }: { placeholder: string; onEnvoyer: (m: string) => Promise<void>; onAnnuler: () => void }) {
  const [m, setM] = useState('')
  const [enCours, demarrer] = useTransition()
  const [err, setErr] = useState('')
  return (
    <div className="mt-2 space-y-2">
      <textarea autoFocus value={m} onChange={e => setM(e.target.value)} rows={2} placeholder={placeholder}
        className="w-full rounded-[12px] bg-white px-3 py-2 text-[13.5px] outline-none ring-1 ring-black/[0.08] focus:ring-2 focus:ring-violet-500" />
      {err && <p className="text-[12.5px] text-red-600">{err}</p>}
      <div className="flex gap-2">
        <button disabled={enCours || !m.trim()} onClick={() => demarrer(async () => { try { await onEnvoyer(m) } catch (e) { setErr(e instanceof Error ? e.message : 'Erreur') } })}
          className="rounded-full bg-gray-900 px-4 py-1.5 text-[13px] font-medium text-white disabled:opacity-40">{enCours ? 'Envoi…' : 'Envoyer'}</button>
        <button onClick={onAnnuler} className="rounded-full px-3 py-1.5 text-[13px] text-gray-500 hover:bg-gray-100">Annuler</button>
      </div>
    </div>
  )
}

export default function VentesDuJour({ date, ventes, role }: { date: string; ventes: VenteJour[]; role: 'closer' | 'setter' }) {
  const router = useRouter()
  const [ouvert, setOuvert] = useState<string | null>(null)   // id de la vente signalée, ou 'manquante'
  const [envoye, setEnvoye] = useState<Set<string>>(new Set())
  const nouvelles = ventes.filter(v => v.type !== 'recurrent')
  const recurrents = ventes.filter(v => v.type === 'recurrent')
  const valeur = nouvelles.reduce((t, v) => t + v.valeur, 0)
  const cash = ventes.reduce((t, v) => t + v.cash, 0)

  const envoyer = async (id: string | null, m: string) => {
    await signalerVente(date, id, m)
    setEnvoye(s => new Set(s).add(id ?? 'manquante')); setOuvert(null); router.refresh()
  }

  const ligne = (v: VenteJour) => {
    const signalee = v.signalee || envoye.has(v.id)
    return (
      <li key={v.id} className="py-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <div className="min-w-[160px] flex-1">
            <p className="text-[14px] font-medium text-gray-900">{v.client}</p>
            <p className="text-[12px] text-gray-500">{TYPES[v.type]}{v.partenaire ? ` · ${role === 'closer' ? 'setter' : 'closer'} ${v.partenaire}` : ''}</p>
          </div>
          {v.type !== 'recurrent' && <div className="text-right"><p className="text-[11px] text-gray-400">Valeur</p><p className="text-[14px] font-semibold tabular-nums text-gray-900">{argent(v.valeur)}</p></div>}
          <div className="w-24 text-right"><p className="text-[11px] text-gray-400">Cash collecté</p><p className="text-[14px] font-semibold tabular-nums text-gray-900">{argent(v.cash)}</p></div>
          {signalee
            ? <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[12px] font-medium text-amber-800 ring-1 ring-amber-200"><Flag size={12} /> Signalée</span>
            : <button onClick={() => setOuvert(ouvert === v.id ? null : v.id)} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] text-gray-500 ring-1 ring-black/[0.08] hover:bg-gray-50"><Flag size={12} /> Signaler une erreur</button>}
        </div>
        {ouvert === v.id && <Formulaire placeholder="Qu'est-ce qui n'est pas bon ? Ex. : le cash collecté est 2 500 $, pas 1 250 $." onEnvoyer={m => envoyer(v.id, m)} onAnnuler={() => setOuvert(null)} />}
      </li>
    )
  }

  return (
    <div className="mt-6 rounded-[18px] bg-gray-50 p-4 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[15px] font-semibold text-gray-900">{role === 'closer' ? 'Mes ventes du jour' : 'Les ventes de mes RDV'}</p>
          <p className="text-[12px] text-gray-500"><Zap size={11} className="-mt-0.5 inline text-[#ff9500]" /> Arrivent toutes seules : ventes depuis GHL (étape Sold), récurrents depuis les paiements reçus. Vérifie que tout est bon.</p>
        </div>
        {ventes.length > 0 && (
          <div className="flex gap-5 text-right">
            <div><p className="text-[11px] text-gray-400">Valeur vendue</p><p className="text-[18px] font-semibold tabular-nums text-gray-900">{argent(valeur)}</p></div>
            <div><p className="text-[11px] text-gray-400">Cash collecté</p><p className="text-[18px] font-semibold tabular-nums text-gray-900">{argent(cash)}</p></div>
          </div>
        )}
      </div>

      {ventes.length === 0 && <p className="mt-3 text-[13px] text-gray-500">Aucune vente ni récurrent pour cette journée.</p>}
      {nouvelles.length > 0 && <ul className="mt-2 divide-y divide-black/[0.06]">{nouvelles.map(ligne)}</ul>}
      {recurrents.length > 0 && (
        <>
          <p className="mt-4 text-[12px] font-medium text-gray-500">Récurrents encaissés</p>
          <ul className="divide-y divide-black/[0.06]">{recurrents.map(ligne)}</ul>
        </>
      )}

      <div className="mt-3 border-t border-black/[0.06] pt-3">
        {envoye.has('manquante')
          ? <p className="inline-flex items-center gap-1.5 text-[13px] text-emerald-700"><Check size={14} /> Envoyé. La vente sera ajoutée par l&apos;équipe.</p>
          : ouvert === 'manquante'
            ? <Formulaire placeholder="Nom de la cliente, valeur, cash collecté et mode de paiement (PIF, versements, Alveo)." onEnvoyer={m => envoyer(null, m)} onAnnuler={() => setOuvert(null)} />
            : <button onClick={() => setOuvert('manquante')} className={cn('inline-flex items-center gap-1 text-[13px] font-medium text-violet-700 hover:underline')}><Plus size={14} /> Il manque une vente ?</button>}
      </div>
    </div>
  )
}
