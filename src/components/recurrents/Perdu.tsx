'use client'
// Mettre une entente perdue (avec une note) et garder la note visible dans l'onglet « Perdus ».
import { useState, useTransition } from 'react'
import { Pencil } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import { dollar } from '@/lib/constants'
import { mettrePerdu, updateNotesRecurringDeal } from '@/app/(portal)/recurrents/actions'

const CHAMP = 'w-full rounded-[12px] border border-black/[0.12] bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-violet-500'

export function BoutonPerdu({ dealId, cliente, note, jamaisRecu }: { dealId: string; cliente: string; note: string | null; jamaisRecu: number }) {
  const [ouvert, setOuvert] = useState(false)
  const [texte, setTexte] = useState(note ?? '')
  const [erreur, setErreur] = useState('')
  const [enCours, demarrer] = useTransition()

  const confirmer = () => demarrer(async () => {
    setErreur('')
    try {
      const r = await mettrePerdu(dealId, texte)
      if (r.erreur) setErreur(r.erreur)
      else setOuvert(false)
    } catch { setErreur('L’entente n’a pas été mise perdue. Réessaie.') }
  })

  return (
    <>
      <button type="button" onClick={() => { setTexte(note ?? ''); setErreur(''); setOuvert(true) }}
        className="rounded-full bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100">
        Perdu
      </button>
      {ouvert && (
        <Modal titre={`Mettre ${cliente} perdue`} onClose={() => setOuvert(false)} maxWidth="max-w-md">
          <form onSubmit={e => { e.preventDefault(); confirmer() }} className="space-y-4 whitespace-normal p-6 text-left">
            <p className="text-sm text-gray-600">Toute l&apos;entente passe dans « Perdus » : <b className="font-semibold text-gray-900">{dollar(jamaisRecu)}</b> ne seront plus attendus. Tu peux la réactiver plus tard.</p>
            <label className="block text-sm font-medium text-gray-700">Note
              <textarea autoFocus rows={3} value={texte} onChange={e => setTexte(e.target.value)} placeholder="Ex. : out de l’application, mise en demeure envoyée" className={`${CHAMP} mt-1.5 font-normal`} />
            </label>
            {erreur && <p role="alert" className="text-sm font-medium text-red-700">{erreur}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOuvert(false)} className="rounded-full px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100">Annuler</button>
              <button type="submit" disabled={enCours} className="rounded-full bg-red-600 px-5 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">{enCours ? 'Enregistrement…' : 'Mettre perdue'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

export function NotePerdu({ dealId, cliente, note }: { dealId: string; cliente: string; note: string | null }) {
  const [edition, setEdition] = useState(false)
  const [texte, setTexte] = useState(note ?? '')
  const [erreur, setErreur] = useState(false)
  const [enCours, demarrer] = useTransition()
  const enregistrer = () => demarrer(async () => {
    setErreur(false)
    try { await updateNotesRecurringDeal(dealId, texte.trim()); setEdition(false) } catch { setErreur(true) }
  })

  if (!edition) return (
    <button type="button" onClick={() => { setTexte(note ?? ''); setEdition(true) }} aria-label={`Modifier la note de ${cliente}`}
      className="group flex items-start gap-1.5 text-left text-sm text-gray-700 hover:text-violet-700">
      <span className={note ? '' : 'text-gray-500'}>{note || 'Ajouter une note'}</span>
      <Pencil size={11} className="mt-1 shrink-0 text-gray-400 group-hover:text-violet-600" />
    </button>
  )
  return (
    <form onSubmit={e => { e.preventDefault(); enregistrer() }} className="space-y-2">
      <textarea autoFocus rows={2} value={texte} onChange={e => setTexte(e.target.value)} aria-label={`Note de ${cliente}`}
        onKeyDown={e => { if (e.key === 'Escape') setEdition(false); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enregistrer() } }} className={CHAMP} />
      <div className="flex items-center gap-2">
        <button type="submit" disabled={enCours} className="rounded-full bg-violet-600 px-3 py-1 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50">{enCours ? 'Enregistrement…' : 'Enregistrer'}</button>
        <button type="button" onClick={() => setEdition(false)} className="rounded-full px-3 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100">Annuler</button>
        {erreur && <span role="alert" className="text-xs font-medium text-red-700">Pas enregistrée. Réessaie.</span>}
      </div>
    </form>
  )
}
