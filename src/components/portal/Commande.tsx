'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Sparkles, Check, X, ArrowRight, CircleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Plan, Preuve, ChoixCliente } from '@/lib/commandes'
import { decrire } from '@/lib/commandes'
import { planifierCommande, executerCommande } from '@/app/(portal)/commandes/actions'

const EXEMPLES = [
  'Combien Julie Roy a payé et de quelle façon ?',
  'Marque la M2 de Julie Roy comme faite',
  'Coche la certification setter de Sophie Gagnon et ajoute une note : très bonne évaluation',
  'Crée une tâche pour Annie Lavoie : la rappeler vendredi',
]
const heure = (iso: string) => new Intl.DateTimeFormat('fr-CA', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'America/Toronto' }).format(new Date(iso))

/** Onglet « Faire » : la commande, ce que la plateforme va faire, puis la preuve. */
export default function Commande({ onFermer }: { onFermer: () => void }) {
  const router = useRouter()
  const [texte, setTexte] = useState('')
  const [plan, setPlan] = useState<Plan | null>(null)
  const [choisies, setChoisies] = useState<Record<string, ChoixCliente>>({})
  const [retirees, setRetirees] = useState<Set<string>>(new Set())
  const [preuves, setPreuves] = useState<Preuve[] | null>(null)
  const [erreur, setErreur] = useState('')
  const [enCours, demarrer] = useTransition()
  const champ = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { setTimeout(() => champ.current?.focus(), 10) }, [])

  const comprendre = () => {
    if (!texte.trim()) return
    setErreur(''); setPlan(null); setPreuves(null); setChoisies({}); setRetirees(new Set())
    demarrer(async () => {
      try { setPlan(await planifierCommande(texte)) } catch (e) { setErreur((e as Error).message) }
    })
  }
  const pretes = (plan?.etapes ?? []).filter(e => !retirees.has(e.cle) && !e.erreur && (e.cliente || choisies[e.cle]))
  const enAttente = (plan?.etapes ?? []).filter(e => !retirees.has(e.cle) && !e.erreur && !e.cliente && !choisies[e.cle])
  const faire = () => demarrer(async () => {
    setErreur('')
    try {
      const r = await executerCommande(plan!.texte, pretes.map(e => ({ cle: e.cle, action: e.action, clienteId: (e.cliente ?? choisies[e.cle]).id })))
      setPreuves(r); router.refresh()
    } catch (e) { setErreur((e as Error).message) }
  })
  const recommencer = () => { setTexte(''); setPlan(null); setPreuves(null); setErreur(''); setTimeout(() => champ.current?.focus(), 10) }

  return (
    <div className="max-h-[70vh] overflow-y-auto">
      {!preuves && (
        <div className="flex items-start gap-3 border-b border-black/[0.06] px-4 py-3">
          <Sparkles size={18} className="mt-1 text-violet-600" />
          <textarea ref={champ} value={texte} rows={2} onChange={e => { setTexte(e.target.value); setPlan(null) }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (plan && pretes.length && !enAttente.length) faire(); else comprendre() } }}
            placeholder="Une question ou une action, ex. Combien Julie Roy a payé ?"
            className="min-h-[44px] flex-1 resize-none bg-transparent text-[16px] outline-none placeholder:text-gray-400" />
        </div>
      )}

      <div className="p-3">
        {!plan && !preuves && !enCours && !erreur && (
          <div className="space-y-1 px-1 py-2">
            <p className="px-2 pb-1 text-[12px] text-gray-400">Pose une question (paiements d’une cliente, où elle en est, chiffres d’un mois) ou demande une action sur sa fiche : rencontres, dates, certifications, placement, statut, notes, tâches. Aucune action sur l’argent.</p>
            {EXEMPLES.map(x => (
              <button key={x} onClick={() => { setTexte(x); champ.current?.focus() }} className="block w-full rounded-[10px] px-2 py-1.5 text-left text-[13.5px] text-gray-600 hover:bg-gray-50">« {x} »</button>
            ))}
          </div>
        )}
        {enCours && <p className="px-3 py-4 text-[13.5px] text-gray-500">{plan ? 'Je le fais…' : 'Je regarde…'}</p>}
        {erreur && <p className="flex items-center gap-2 rounded-[12px] bg-rose-50 px-3 py-2.5 text-[13.5px] text-rose-700"><CircleAlert size={15} />{erreur}</p>}

        {/* Ce que la plateforme va faire */}
        {plan && !preuves && !enCours && (
          plan.reponse ? (
            <div className="rounded-[14px] bg-gray-50 px-4 py-3">
              <p className="whitespace-pre-line text-[14px] leading-relaxed text-gray-900">{plan.reponse.replace(/\*\*/g, '')}</p>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-[12px]">
                {(plan.liens ?? []).map(l => <Link key={l.href} href={l.href} onClick={onFermer} className="font-medium text-violet-700">Voir la fiche de {l.nom}</Link>)}
                <span className="text-gray-400">Lu dans le portail, rien n’a été modifié.</span>
              </div>
              <div className="mt-3 flex justify-end"><button onClick={recommencer} className="rounded-full bg-gray-900 px-4 py-1.5 text-[13px] font-medium text-white">Nouvelle demande</button></div>
            </div>
          ) : plan.impossible ? (
            <p className="flex items-start gap-2 rounded-[12px] bg-amber-50 px-3 py-2.5 text-[13.5px] text-amber-800"><CircleAlert size={15} className="mt-0.5 shrink-0" />{plan.impossible}</p>
          ) : (
            <div>
              <p className="px-2 pb-2 text-[12px] font-semibold uppercase tracking-wide text-gray-400">Je vais faire</p>
              <ul className="space-y-1.5">
                {plan.etapes.filter(e => !retirees.has(e.cle)).map(e => {
                  const c = e.cliente ?? choisies[e.cle]
                  return (
                    <li key={e.cle} className="rounded-[14px] bg-gray-50 px-3 py-2.5">
                      <div className="flex items-start gap-2">
                        <span className={cn('mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full', e.erreur ? 'bg-rose-100 text-rose-600' : c ? 'bg-violet-600 text-white' : 'bg-amber-100 text-amber-700')}>
                          {e.erreur ? <X size={12} /> : c ? <Check size={12} strokeWidth={3} /> : '?'}
                        </span>
                        <p className="flex-1 text-[14px] text-gray-900">{c ? decrire(e.action, c.nom) : e.description}</p>
                        <button onClick={() => setRetirees(r => new Set(r).add(e.cle))} className="text-gray-300 hover:text-gray-600" aria-label="Retirer"><X size={14} /></button>
                      </div>
                      {e.erreur && <p className="ml-7 mt-1 text-[12.5px] text-rose-600">{e.erreur}</p>}
                      {!e.erreur && !e.cliente && (
                        <div className="ml-7 mt-1.5">
                          <p className="text-[12.5px] text-amber-800">Plusieurs clientes possibles. Laquelle ?</p>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {e.choix.map(x => (
                              <button key={x.id} onClick={() => setChoisies(s => ({ ...s, [e.cle]: x }))} title={x.sous}
                                className={cn('rounded-full px-3 py-1 text-[12.5px] font-medium', choisies[e.cle]?.id === x.id ? 'bg-gray-900 text-white' : 'bg-white ring-1 ring-black/[0.1] text-gray-700')}>
                                {x.nom}{x.sous ? <span className="ml-1 font-normal opacity-60">· {x.sous.split(' · ')[0]}</span> : null}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
              <div className="mt-3 flex items-center justify-end gap-2">
                <button onClick={recommencer} className="rounded-full px-3.5 py-1.5 text-[13px] text-gray-500">Annuler</button>
                <button onClick={faire} disabled={!pretes.length || enAttente.length > 0}
                  className="inline-flex items-center gap-1.5 rounded-full bg-violet-600 px-4 py-1.5 text-[13.5px] font-medium text-white disabled:opacity-40">
                  Faire {pretes.length > 1 ? `les ${pretes.length} actions` : ''} <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )
        )}

        {/* La preuve */}
        {preuves && (
          <div>
            <p className="px-2 pb-2 text-[12px] font-semibold uppercase tracking-wide text-gray-400">C’est fait</p>
            <ul className="space-y-2">
              {preuves.map(p => (
                <li key={p.cle} className={cn('rounded-[14px] px-3 py-2.5', p.ok ? 'bg-emerald-50/70' : 'bg-rose-50')}>
                  <div className="flex items-start gap-2">
                    <span className={cn('mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white', p.ok ? 'bg-[#34c759]' : 'bg-rose-500')}>
                      {p.ok ? <Check size={12} strokeWidth={3} /> : <X size={12} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium text-gray-900">{p.description}</p>
                      {p.erreur && <p className="text-[12.5px] text-rose-700">Pas fait : {p.erreur}</p>}
                      {p.ok && (p.changements.length
                        ? <ul className="mt-1 space-y-0.5">
                            {p.changements.map((c, i) => (
                              <li key={i} className="text-[12.5px] text-gray-600">
                                {c.champ} : <span className="text-gray-400 line-through">{c.avant}</span> → <span className="font-medium text-gray-900">{c.apres}</span>
                              </li>
                            ))}
                          </ul>
                        : <p className="mt-0.5 text-[12.5px] text-gray-500">C’était déjà comme ça, rien n’a changé.</p>)}
                      <p className="mt-1 flex items-center gap-2 text-[11.5px] text-gray-400">
                        <span>Vérifié dans la fiche à {heure(p.le)}</span>
                        {p.cliente && <Link href={`/csm/${p.cliente.id}`} onClick={onFermer} className="font-medium text-violet-700">Voir la fiche</Link>}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex justify-end">
              <button onClick={recommencer} className="rounded-full bg-gray-900 px-4 py-1.5 text-[13.5px] font-medium text-white">Nouvelle commande</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
