'use client'

// « Ma paie » : le relevé de la membre pour une période, qu'elle peut confirmer ou sur lequel elle peut signaler un problème.
import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight, Check, Lock } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { PersonnePaie } from '@/lib/paie'
import RelevePaie from './RelevePaie'
import { confirmerMaPaie } from '@/app/(portal)/payes/actions'

type Periode = { label: string; start: string; end: string }
const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const titrePeriode = (a: string, b: string) => {
  const f = (s: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-CA', { ...o, timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
  if (a.slice(0, 7) === b.slice(0, 7)) return `${f(a, { day: 'numeric' })} – ${f(b, { day: 'numeric', month: 'long', year: 'numeric' })}`
  return `${f(a, { day: 'numeric', month: 'long' })} – ${f(b, { day: 'numeric', month: 'long', year: 'numeric' })}`
}

export default function MaPaie({ p, periode, periodes, payee }: { p: PersonnePaie | null; periode: Periode; periodes: Periode[]; payee: boolean }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [signaler, setSignaler] = useState(false)
  const [texte, setTexte] = useState(p?.membre.statut === 'probleme' ? p.membre.commentaire ?? '' : '')
  const [erreur, setErreur] = useState('')
  const i = periodes.findIndex(x => x.label === periode.label)
  const lien = (x?: Periode) => (x ? `/payes?p=${encodeURIComponent(x.label)}` : '#')
  const enCoursPeriode = new Date().toISOString().slice(0, 10) <= periode.end
  const envoyer = (statut: 'ok' | 'probleme') => demarrer(async () => {
    try { await confirmerMaPaie(periode.label, p?.total ?? 0, statut, texte); setSignaler(false); router.refresh() } catch (e) { setErreur((e as Error).message) }
  })

  return (
    <div className="mx-auto max-w-3xl px-5 pt-8 sm:px-8 sm:pt-12">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-gray-500">Ma paie</p>
          <h1 className="text-[28px] font-semibold tracking-tight text-gray-900">{titrePeriode(periode.start, periode.end)}</h1>
          <p className="mt-0.5 text-[13px] text-gray-500">{payee ? 'Payée' : enCoursPeriode ? 'Période en cours : le total va bouger jusqu\'à la fin de la période' : 'En préparation'}</p>
        </div>
        <div className="flex items-center gap-1.5">
          {i < periodes.length - 1 && <Link href={lien(periodes[i + 1])} className="rounded-full bg-white p-2 shadow-sm ring-1 ring-black/[0.06]" aria-label="Paie précédente"><ChevronLeft className="h-4 w-4" /></Link>}
          {i > 0 && <Link href={lien(periodes[i - 1])} className="rounded-full bg-white p-2 shadow-sm ring-1 ring-black/[0.06]" aria-label="Paie suivante"><ChevronRight className="h-4 w-4" /></Link>}
        </div>
      </div>
      <section className={cn(carte, 'p-6 sm:p-8')}>
        {p ? <RelevePaie p={p} periode={titrePeriode(periode.start, periode.end)} pourMembre /> : <p className="py-10 text-center text-[14px] text-gray-500">Rien dans cette paie pour l&apos;instant.</p>}
        {p && !payee && (
          <div className="mt-8 border-t border-gray-100 pt-6">
            {p.membre.statut === 'ok' && p.membre.aJour && !signaler
              ? <p className="flex items-center gap-1.5 text-[14px] font-medium text-emerald-700"><Check className="h-4 w-4" /> Tu as confirmé ta paie. Merci !</p>
              : p.membre.statut === 'probleme' && !signaler
              ? <p className="text-[14px] text-rose-700">Tu as signalé un problème : « {p.membre.commentaire} ». La gestion va regarder.</p>
              : null}
            {p.membre.statut === 'ok' && !p.membre.aJour && !signaler && <p className="mb-3 text-[13px] text-amber-700">Ton total a changé depuis ta confirmation. Revérifie et confirme de nouveau.</p>}
            {signaler ? (
              <div className="space-y-3">
                <textarea value={texte} onChange={e => setTexte(e.target.value)} rows={3} autoFocus placeholder="Ex. Il manque la vente de Julie Gagnon du 12 décembre."
                  className="w-full resize-y rounded-[12px] bg-gray-50 px-3.5 py-2.5 text-[14px] ring-1 ring-black/[0.06] outline-none focus:ring-2 focus:ring-violet-500" />
                <div className="flex items-center gap-2">
                  <button disabled={enCours} onClick={() => envoyer('probleme')} className="rounded-full bg-gray-900 px-5 py-2.5 text-[14px] font-medium text-white disabled:opacity-50">Envoyer</button>
                  <button onClick={() => setSignaler(false)} className="rounded-full px-4 py-2.5 text-[14px] font-medium text-gray-600 hover:bg-gray-100">Annuler</button>
                </div>
              </div>
            ) : (
              (!(p.membre.statut === 'ok' && p.membre.aJour)) && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button disabled={enCours} onClick={() => envoyer('ok')} className="rounded-full bg-gray-900 px-5 py-2.5 text-[14px] font-medium text-white disabled:opacity-50">Tout est bon</button>
                  <button onClick={() => setSignaler(true)} className="rounded-full px-4 py-2.5 text-[14px] font-medium text-gray-700 ring-1 ring-black/[0.08] hover:bg-gray-50">Signaler un problème</button>
                </div>
              )
            )}
            {p.membre.statut === 'ok' && p.membre.aJour && !signaler && <button onClick={() => setSignaler(true)} className="mt-2 text-[13px] font-medium text-gray-500 hover:text-gray-700">Signaler un problème</button>}
            {erreur && <p className="mt-2 text-[13px] text-rose-600">{erreur}</p>}
          </div>
        )}
        {payee && <p className="mt-8 flex items-center gap-1.5 border-t border-gray-100 pt-5 text-[13px] text-gray-500"><Lock className="h-3.5 w-3.5" /> Cette paie a été versée.</p>}
      </section>
    </div>
  )
}
