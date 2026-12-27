'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { Landmark, CheckCircle2 } from 'lucide-react'
import { confirmerDepots } from '@/app/(portal)/depot/actions'
import { type Virement, dollar, dateFr, Destination } from './DepotListe'

export default function DepotUn({ v }: { v: Virement }) {
  const [pending, start] = useTransition()
  const [fait, setFait] = useState(v.statut !== 'a_deposer')
  const [erreur, setErreur] = useState<string | null>(null)
  const nom = v.facture?.nom_facture ?? v.payeur

  const confirmer = () => {
    setErreur(null)
    start(async () => {
      try {
        const r = await confirmerDepots([v.id])
        if (r.ok) setFait(true)
        else setErreur(r.erreurs[0] ?? 'Erreur')
      } catch (e) { setErreur(e instanceof Error ? e.message : 'Erreur') }
    })
  }

  return (
    <div className="p-6 max-w-md mx-auto">
      <div className="rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)] p-6 space-y-4 text-center">
        <div className="w-12 h-12 mx-auto rounded-xl bg-emerald-100 flex items-center justify-center">
          {fait ? <CheckCircle2 size={22} className="text-green-600" /> : <Landmark size={22} className="text-emerald-600" />}
        </div>
        <div>
          <p className="text-gray-900 font-semibold text-lg">{nom}</p>
          <p className="text-[26px] font-semibold text-gray-900 mt-1 tracking-tight">{dollar(v.montant_ttc)}</p>
          <p className="text-xs text-gray-400 mt-1">Virement Interac reçu le {dateFr(v.date_recue)} · {v.facture?.item_description}</p>
          <div className="mt-2"><Destination v={v} /></div>
        </div>

        {fait ? (
          <p className="text-sm text-green-700 bg-green-50 rounded-lg py-3">
            ✅ Dépôt confirmé{v.confirme_par && v.statut !== 'a_deposer' ? ` par ${v.confirme_par}` : ''} — la facture part et la confirmation arrive dans #facturations.
          </p>
        ) : (
          <button
            onClick={confirmer}
            disabled={pending}
            className="w-full py-3 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50"
          >
            {pending ? 'Envoi…' : '✅ Confirmer reçu — envoyer la facture'}
          </button>
        )}
        {erreur && <p className="text-sm text-red-600">⚠️ {erreur}</p>}
        <Link href="/depot" className="block text-xs text-violet-600 hover:underline">Voir tous les virements à déposer</Link>
      </div>
    </div>
  )
}
