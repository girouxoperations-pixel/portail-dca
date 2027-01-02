'use client'
// Onglet « Perdus » : argent, accès à Circle et note de chaque cliente.
import { useState, useTransition } from 'react'
import Link from 'next/link'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { dollar } from '@/lib/constants'
import { reactiverDeal } from '@/app/(portal)/recurrents/actions'
import { NotePerdu } from '@/components/recurrents/Perdu'
import type { SuiviPerdu } from '@/lib/perdus'

export interface LignePerdu extends SuiviPerdu {
  id: string; cliente: string; closer: string; note: string | null; perduLe: string | null
  versements: number; jamaisRecu: number
}
type Tri = 'cliente' | 'note' | 'paye' | 'reste' | 'acces' | 'visite' | 'perdu'

/** Valeur de tri de chaque colonne. null = vide, toujours à la fin. */
const VALEUR: Record<Tri, (l: LignePerdu) => string | number | null> = {
  cliente: l => l.cliente, note: l => l.note?.trim() || null, paye: l => l.paye, reste: l => du(l),
  acces:   l => ({ oui: 2, inconnu: 1, non: 0 })[l.acces],
  visite:  l => (l.derniereVisite ? Date.parse(l.derniereVisite) : null), perdu: l => (l.perduLe ? Date.parse(l.perduLe) : null),
}
function comparer(a: LignePerdu, b: LignePerdu, par: Tri, desc: boolean) {
  const x = VALEUR[par](a), y = VALEUR[par](b)
  if (x === null || y === null) return Number(x === null) - Number(y === null)
  const c = typeof x === 'string' ? x.localeCompare(String(y), 'fr', { sensitivity: 'base', numeric: true }) : x - Number(y)
  return desc ? -c : c
}

const jour = (s: string | null) => (s ? new Date(s).toLocaleDateString('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Toronto' }) : '—')
const du = (l: LignePerdu) => l.reste ?? l.jamaisRecu

export default function TableauPerdus({ lignes, recherche, peutModifier }: { lignes: LignePerdu[]; recherche: boolean; peutModifier: boolean }) {
  const [acces, setAcces] = useState(false)
  const [tri, setTri] = useState<{ par: Tri; desc: boolean } | null>(null)
  const [enCours, demarrer] = useTransition()

  const avecAcces = lignes.filter(l => l.acces === 'oui')
  const total = (l: LignePerdu[]) => l.reduce((t, x) => t + du(x), 0)
  // Par défaut : celles qui ont encore accès en premier, puis le plus gros montant
  const visibles = [...(acces ? avecAcces : lignes)].sort((a, b) => tri
    ? comparer(a, b, tri.par, tri.desc) || du(b) - du(a)
    : Number(b.acces === 'oui') - Number(a.acces === 'oui') || du(b) - du(a))
  // Premier clic : A à Z pour le texte, le plus grand ou le plus récent pour le reste ; deuxième clic : l'inverse
  const trier = (par: Tri) => setTri(t => ({ par, desc: t?.par === par ? !t.desc : par !== 'cliente' && par !== 'note' }))

  const entete = (par: Tri, label: string, droite = false) => (
    <th className={cn('px-1.5 py-1', droite ? 'text-right' : 'text-left')} aria-sort={tri?.par === par ? (tri.desc ? 'descending' : 'ascending') : 'none'}>
      <button type="button" onClick={() => trier(par)} title={`Trier par ${label.toLowerCase()}`}
        className={cn('inline-flex items-center gap-1 rounded-lg px-1.5 py-1.5 uppercase tracking-wide transition-colors hover:bg-black/[0.05] hover:text-gray-900', tri?.par === par && 'text-gray-900')}>
        {label}{tri?.par === par ? (tri.desc ? <ArrowDown size={13} /> : <ArrowUp size={13} />) : <ArrowUpDown size={12} className="text-gray-400" />}
      </button>
    </th>
  )
  const onglet = (actif: boolean) => cn('rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors', actif ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200')

  return (
    <div className="overflow-hidden rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 border-b border-black/[0.06] px-5 py-5">
        <div>
          <p className="text-[28px] font-semibold leading-tight tracking-tight tabular-nums text-gray-900">{dollar(total(lignes))}</p>
          <p className="text-[13px] text-gray-600">jamais reçus avant taxes, {lignes.length} cliente{lignes.length !== 1 ? 's' : ''}</p>
        </div>
        <div>
          <p className="text-[28px] font-semibold leading-tight tracking-tight tabular-nums text-amber-800">{avecAcces.length}</p>
          <p className="text-[13px] text-gray-600">ont encore accès à Circle ({dollar(total(avecAcces))})</p>
        </div>
        <div className="flex gap-2">
          <button type="button" aria-pressed={!acces} onClick={() => setAcces(false)} className={onglet(!acces)}>Toutes</button>
          <button type="button" aria-pressed={acces} onClick={() => setAcces(true)} className={onglet(acces)}>Encore accès</button>
        </div>
      </div>
      {visibles.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-gray-500">{recherche ? 'Aucun récurrent perdu pour cette recherche' : acces ? 'Aucune cliente perdue n’a encore accès à Circle' : 'Aucun récurrent perdu'}</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="whitespace-nowrap bg-gray-50 text-xs font-medium uppercase tracking-wide text-gray-500">
                {entete('cliente', 'Cliente')}
                {entete('note', 'Note')}
                {entete('paye', 'Payé', true)}
                {entete('reste', 'Reste', true)}
                {entete('acces', 'Accès Circle')}
                {entete('visite', 'Dernière visite')}
                {entete('perdu', 'Perdu le')}
                <th className="px-3 py-2.5"><span className="sr-only">Action</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05]">
              {visibles.map(l => (
                <tr key={l.id} className="hover:bg-gray-50">
                  <td className="min-w-[150px] px-3 py-3">
                    <Link href={`/recurrents/${l.id}`} className="font-medium text-gray-900 transition-colors hover:text-violet-600">{l.cliente}</Link>
                    <span className="mt-0.5 block text-xs text-gray-500">{l.closer}</span>
                  </td>
                  <td className="min-w-[170px] max-w-[280px] px-3 py-3"><NotePerdu dealId={l.id} cliente={l.cliente} note={l.note} /></td>
                  <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-gray-700">
                    {l.paye === null ? '—' : dollar(l.paye)}
                    {l.versements > 0 && <span className="mt-0.5 block text-xs text-gray-500">versements : {dollar(l.versements)}</span>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-gray-900">{dollar(du(l))}</td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', l.acces === 'oui' ? 'bg-amber-100 text-amber-900' : 'bg-gray-100 text-gray-600')}>
                      {l.acces === 'oui' ? 'Encore accès' : l.acces === 'non' ? 'Pas d’accès' : 'À vérifier'}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-gray-600">{jour(l.derniereVisite)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-gray-600">{jour(l.perduLe)}</td>
                  <td className="px-3 py-3 text-right">
                    {peutModifier && (
                      <button type="button" disabled={enCours}
                        onClick={() => { if (confirm(`Remettre l'entente de ${l.cliente} dans les récurrents actifs ?`)) demarrer(async () => { await reactiverDeal(l.id) }) }}
                        className="rounded-full bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-200 disabled:opacity-40">Réactiver</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
