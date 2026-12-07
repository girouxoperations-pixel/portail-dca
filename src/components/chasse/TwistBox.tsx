'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { activerTwist, annulerTwist } from '@/app/(portal)/chasse/actions'

interface Closer { profile_id: string; nom: string }

interface Props {
  weekId:          string
  weekNumber:      number
  weekConfirmed:   boolean
  isAdmin:         boolean
  closers:         Closer[]                 // closers actives
  twistCloserId:   string | null            // closer exclue si le twist est actif
  twistCloserNom:  string | null
}

// Case TWIST en haut de la Hunting Season.
// - Avant le twist : visible seulement par les admins, avec le bouton TWIST.
// - Après le twist : visible par toutes, avec la règle de la semaine.
export default function TwistBox({ weekId, weekNumber, weekConfirmed, isAdmin, closers, twistCloserId, twistCloserNom }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [closerId, setCloserId] = useState(closers[0]?.profile_id ?? '')
  const [erreur, setErreur] = useState<string | null>(null)

  const actif = !!twistCloserId

  if (!actif && !isAdmin) return null

  const lancer = () => {
    if (!closerId) return
    setErreur(null)
    startTransition(async () => {
      try { await activerTwist(weekId, closerId); router.refresh() }
      catch (e) { setErreur(e instanceof Error ? e.message : 'Erreur') }
    })
  }
  const annuler = () => {
    setErreur(null)
    startTransition(async () => {
      try { await annulerTwist(weekId); router.refresh() }
      catch (e) { setErreur(e instanceof Error ? e.message : 'Erreur') }
    })
  }

  if (actif) {
    return (
      <div className="rounded-2xl border-2 border-fuchsia-500/70 px-6 py-5 shadow-xl"
           style={{ background: 'linear-gradient(135deg, #3b0a3f, #5b1460 55%, #3b0a3f)' }}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-2xl font-black tracking-[0.3em] text-fuchsia-200">🌀 TWIST</p>
            <p className="mt-2 text-sm text-fuchsia-100 leading-relaxed">
              Cette semaine, <strong>le nouveau cash collect des setters venant des deals de {twistCloserNom ?? 'la closer'}</strong> ne compte
              pas pour la Hunting Season.
            </p>
            <p className="mt-1 text-xs text-fuchsia-300">Semaine {weekNumber} · le classement ci-dessous en tient déjà compte.</p>
          </div>
          {isAdmin && !weekConfirmed && (
            <button onClick={annuler} disabled={pending}
              className="shrink-0 text-[11px] text-fuchsia-300 hover:text-fuchsia-100 underline disabled:opacity-50">
              Annuler le twist
            </button>
          )}
        </div>
        {erreur && <p className="mt-2 text-xs text-red-300">{erreur}</p>}
      </div>
    )
  }

  // Admin, twist pas encore lancé
  return (
    <div className="rounded-2xl border-2 border-dashed border-fuchsia-500/50 bg-fuchsia-950/30 px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-2xl font-black tracking-[0.3em] text-fuchsia-200">TWIST</p>
          <p className="mt-1 text-xs text-fuchsia-300">
            Visible seulement par les admins jusqu&apos;à ce que tu appuies. Le nouveau cash collect des setters venant
            des deals de la closer choisie ne comptera pas pour la semaine {weekNumber}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {closers.length > 1 && (
            <select value={closerId} onChange={e => setCloserId(e.target.value)}
              className="rounded-lg bg-black/30 border border-fuchsia-500/40 text-fuchsia-100 text-xs px-2 py-2">
              {closers.map(c => <option key={c.profile_id} value={c.profile_id}>{c.nom}</option>)}
            </select>
          )}
          <button onClick={lancer} disabled={pending || !closerId || weekConfirmed}
            className="px-5 py-2.5 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white text-sm font-black tracking-[0.25em] shadow-lg disabled:opacity-50">
            {pending ? '…' : 'TWIST'}
          </button>
        </div>
      </div>
      {weekConfirmed && <p className="mt-2 text-xs text-fuchsia-300">Semaine déjà confirmée : le twist ne peut plus s&apos;appliquer.</p>}
      {erreur && <p className="mt-2 text-xs text-red-300">{erreur}</p>}
    </div>
  )
}
