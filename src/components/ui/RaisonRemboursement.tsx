'use client'

import { CATEGORIES_REMBOURSEMENT } from '@/lib/remboursementsCommun'

/** Raison du remboursement : une catégorie (obligatoire) et une précision (facultative). */
export default function RaisonRemboursement({ categorie, raison, onCategorie, onRaison }: {
  categorie: string; raison: string; onCategorie: (v: string) => void; onRaison: (v: string) => void
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-medium text-gray-600">Raison du remboursement</label>
      <select value={categorie} onChange={e => onCategorie(e.target.value)} required
        className="w-full rounded-[12px] border border-black/[0.1] bg-white px-3 py-2 text-sm">
        <option value="" disabled>Choisir une raison…</option>
        {CATEGORIES_REMBOURSEMENT.map(c => <option key={c.cle} value={c.cle}>{c.nom}</option>)}
      </select>
      <input value={raison} onChange={e => onRaison(e.target.value)} placeholder="Précision (facultatif)"
        className="w-full rounded-[12px] border border-black/[0.1] px-3 py-2 text-sm" />
    </div>
  )
}
