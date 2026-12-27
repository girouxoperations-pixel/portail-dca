'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { Landmark, CheckCircle2, Clock, Mail, AlertTriangle } from 'lucide-react'
import { confirmerDepots } from '@/app/(portal)/depot/actions'

export type Virement = {
  id: string
  payeur: string
  montant_ttc: number
  date_recue: string
  statut: string | null
  facture: {
    nom_facture: string; email_facture: string; item_description: string
    envoyer: boolean; raison_attente: string
  } | null
  confirme_le: string | null
  confirme_par: string | null
}

export function dollar(n: number) {
  return `${new Intl.NumberFormat('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)} $`
}

export function dateFr(d: string | null, heure = false) {
  if (!d) return '—'
  const x = d.length === 10 ? new Date(d + 'T12:00') : new Date(d)
  return x.toLocaleString('fr-CA', { timeZone: 'America/Toronto', day: 'numeric', month: 'short', ...(heure ? { hour: '2-digit', minute: '2-digit' } : {}) })
}

export function Destination({ v }: { v: Virement }) {
  const f = v.facture
  if (!f) return null
  return f.envoyer
    ? <span className="inline-flex items-center gap-1 text-xs text-gray-500"><Mail size={11} />{f.email_facture}</span>
    : <span className="inline-flex items-center gap-1 text-xs text-amber-700"><AlertTriangle size={11} />Facture créée mais pas envoyée ({f.raison_attente || 'à vérifier'})</span>
}

export default function DepotListe({ attente, recents }: { attente: Virement[]; recents: Virement[] }) {
  const [choisis, setChoisis] = useState<Set<string>>(new Set())
  const [pending, start] = useTransition()
  const [retour, setRetour] = useState<{ ok: number; erreurs: string[] } | null>(null)

  const aDeposer = attente.filter(v => v.statut === 'a_deposer')
  const enCours = attente.filter(v => v.statut === 'en_cours')
  const total = aDeposer.reduce((s, v) => s + v.montant_ttc, 0)
  const totalChoisi = aDeposer.filter(v => choisis.has(v.id)).reduce((s, v) => s + v.montant_ttc, 0)

  const basculer = (id: string) => setChoisis(prev => {
    const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n
  })
  const tout = () => setChoisis(choisis.size === aDeposer.length ? new Set() : new Set(aDeposer.map(v => v.id)))

  const confirmer = (ids: string[]) => {
    if (!ids.length) return
    const somme = aDeposer.filter(v => ids.includes(v.id)).reduce((s, v) => s + v.montant_ttc, 0)
    if (!confirm(`Confirmer le dépôt de ${ids.length} virement${ids.length > 1 ? 's' : ''} (${dollar(somme)}) ? Les factures partent tout de suite.`)) return
    setRetour(null)
    start(async () => {
      try { setRetour(await confirmerDepots(ids)); setChoisis(new Set()) }
      catch (e) { setRetour({ ok: 0, erreurs: [e instanceof Error ? e.message : 'Erreur'] }) }
    })
  }

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-emerald-100 flex items-center justify-center">
          <Landmark size={18} className="text-emerald-600" />
        </div>
        <div>
          <h1 className="text-gray-900 font-semibold text-lg">Virements à déposer</h1>
          <p className="text-gray-500 text-sm">Coche les virements déposés : la facture QuickBooks part et la confirmation arrive dans #facturations.</p>
        </div>
      </div>

      {retour && (
        <div className={`rounded-xl border p-4 text-sm ${retour.erreurs.length ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-green-50 border-green-200 text-green-800'}`}>
          {retour.ok > 0 && <p>✅ {retour.ok} dépôt{retour.ok > 1 ? 's' : ''} confirmé{retour.ok > 1 ? 's' : ''} — les factures partent, la confirmation arrive dans #facturations.</p>}
          {retour.erreurs.map((e, i) => <p key={i}>⚠️ {e}</p>)}
        </div>
      )}

      <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100 bg-gray-50">
          <span className="text-sm font-semibold text-gray-800">À déposer ({aDeposer.length}) · {dollar(total)}</span>
          {aDeposer.length > 0 && (
            <button onClick={tout} className="text-xs text-violet-600 hover:underline">
              {choisis.size === aDeposer.length ? 'Tout décocher' : 'Tout cocher'}
            </button>
          )}
          <button
            onClick={() => confirmer([...choisis])}
            disabled={pending || choisis.size === 0}
            className="ml-auto px-3 py-1.5 rounded-full bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-40"
          >
            {pending ? 'Envoi…' : `✅ Confirmer reçus${choisis.size ? ` (${choisis.size} · ${dollar(totalChoisi)})` : ''}`}
          </button>
        </div>
        {aDeposer.length === 0 ? (
          <p className="text-center py-10 text-gray-400 text-sm">Aucun virement en attente de dépôt.</p>
        ) : (
          <ul className="divide-y divide-gray-50">
            {aDeposer.map(v => (
              <li key={v.id} className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50">
                <input type="checkbox" checked={choisis.has(v.id)} onChange={() => basculer(v.id)} disabled={pending} className="h-4 w-4 accent-emerald-600" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-gray-900">{v.facture?.nom_facture ?? v.payeur} — {dollar(v.montant_ttc)}</div>
                  <div className="flex flex-wrap gap-x-3 text-xs text-gray-400">
                    <span>Reçu le {dateFr(v.date_recue)}</span>
                    {v.facture && <span>{v.facture.item_description}</span>}
                    <Destination v={v} />
                  </div>
                </div>
                <button onClick={() => confirmer([v.id])} disabled={pending} className="text-xs font-medium px-2.5 py-1 rounded-full border border-emerald-200 text-emerald-700 hover:bg-emerald-50 disabled:opacity-40">
                  Confirmer reçu
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {enCours.length > 0 && (
        <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-4 space-y-1">
          <p className="text-sm font-semibold text-gray-800 flex items-center gap-1.5"><Clock size={14} />En cours d’envoi</p>
          {enCours.map(v => <p key={v.id} className="text-xs text-gray-500">{v.facture?.nom_facture ?? v.payeur} — {dollar(v.montant_ttc)} · confirmé par {v.confirme_par ?? '—'}</p>)}
        </div>
      )}

      <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 bg-gray-50 text-sm font-semibold text-gray-800">Confirmés (7 derniers jours)</div>
        {recents.length === 0 ? (
          <p className="text-center py-6 text-gray-400 text-sm">Rien encore.</p>
        ) : (
          <ul className="divide-y divide-gray-50">
            {recents.map(v => (
              <li key={v.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <CheckCircle2 size={14} className="text-green-600 shrink-0" />
                <span className="text-gray-800">{v.facture?.nom_facture ?? v.payeur} — {dollar(v.montant_ttc)}</span>
                <span className="text-xs text-gray-400 ml-auto">par {v.confirme_par ?? '—'} · {dateFr(v.confirme_le, true)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-xs text-gray-400">Lien direct depuis Slack : chaque message « ⏳ À déposer » ouvre sa page de confirmation. <Link href="/depot" className="underline">Retour à la liste</Link></p>
    </div>
  )
}
