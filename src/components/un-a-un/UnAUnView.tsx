'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight, Check, Plus, X, Lightbulb, ArrowUpRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { DonneesUnAUn, Engagement } from '@/lib/unAUn'
import { enregistrerUnAUn, cocherEngagement } from '@/app/(portal)/un-a-un/actions'

const argent = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(Math.round(n))
const dateC = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
const plus = (s: string, n: number) => { const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const prenom = (n: string) => n.split(' ')[0]

function Zone({ label, valeur, onChange, placeholder }: { label: string; valeur: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="block">
      <span className="text-[12.5px] font-medium text-gray-600">{label}</span>
      <textarea value={valeur} onChange={e => onChange(e.target.value)} placeholder={placeholder} rows={3}
        className="mt-1 w-full resize-y rounded-[12px] bg-gray-50 px-3.5 py-2.5 text-[14px] ring-1 ring-black/[0.06] outline-none focus:ring-2 focus:ring-violet-500" />
    </label>
  )
}

export default function UnAUnView({ membres, faits, d, semaineCourante }: {
  membres: { id: string; nom: string; role: string }[]; faits: string[]; d: DonneesUnAUn; semaineCourante: string
}) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const c = d.courant
  const [notes, setNotes] = useState(c?.notes ?? '')
  const [forts, setForts] = useState(c?.points_forts ?? '')
  const [travail, setTravail] = useState(c?.a_travailler ?? '')
  const [eng, setEng] = useState<Engagement[]>(c?.engagements?.length ? c.engagements : [{ texte: '', fait: false }])
  const [etat, setEtat] = useState('')
  const closer = d.membre.role === 'closer'
  const lien = (u: string, s = d.semaine) => `/un-a-un?u=${u}&s=${s}`
  const pctObj = d.objectif ? d.cash / d.objectif : null
  const maxT = Math.max(1, ...d.tendance.map(t => t.valeur))

  const enregistrer = () => demarrer(async () => {
    try { await enregistrerUnAUn(d.membre.id, d.semaine, { notes, points_forts: forts, a_travailler: travail, engagements: eng }); setEtat('ok'); router.refresh() }
    catch (e) { setEtat(e instanceof Error ? e.message : 'Erreur') }
  })
  const cocher = (id: string, i: number, fait: boolean) => demarrer(async () => { await cocherEngagement(id, i, fait); router.refresh() })

  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8 py-8 space-y-6">
      {/* Choix de la fille et de la semaine */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-[13px] font-medium text-gray-500">1:1 de la semaine du {dateC(d.semaine)}</p>
          <h1 className="text-[34px] font-semibold leading-tight tracking-[-0.02em] text-gray-900">{d.membre.nom}</h1>
          <p className="text-[13px] text-gray-500">On revoit la semaine du {dateC(d.revue.debut)} au {dateC(d.revue.fin)} et on fixe les engagements de cette semaine.</p>
        </div>
        <div className="flex items-center rounded-full bg-white p-1 shadow-[0_1px_2px_rgba(0,0,0,0.05)] ring-1 ring-black/[0.05] w-fit">
          <Link href={lien(d.membre.id, plus(d.semaine, -7))} aria-label="Semaine précédente" className="rounded-full p-1.5 text-gray-500 hover:bg-black/[0.05]"><ChevronLeft size={16} /></Link>
          <Link href={lien(d.membre.id, semaineCourante)} className={cn('rounded-full px-3 py-1 text-[13px] font-medium', d.semaine === semaineCourante ? 'text-gray-400' : 'text-gray-900 hover:bg-black/[0.05]')}>Cette semaine</Link>
          {d.semaine < semaineCourante
            ? <Link href={lien(d.membre.id, plus(d.semaine, 7))} aria-label="Semaine suivante" className="rounded-full p-1.5 text-gray-500 hover:bg-black/[0.05]"><ChevronRight size={16} /></Link>
            : <span className="rounded-full p-1.5 text-gray-300"><ChevronRight size={16} /></span>}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {membres.map(m => (
          <Link key={m.id} href={lien(m.id)} className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium ring-1',
            m.id === d.membre.id ? 'bg-gray-900 text-white ring-gray-900' : 'bg-white text-gray-700 ring-black/[0.06] hover:bg-gray-50')}>
            {faits.includes(m.id) && <Check size={13} className={m.id === d.membre.id ? 'text-white' : 'text-[#34c759]'} />}{prenom(m.nom)}
          </Link>
        ))}
      </div>

      {/* La semaine revue, en chiffres */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className={cn(carte, 'p-5')}>
          <p className="text-[12.5px] text-gray-500">Cash de la semaine</p>
          <p className="mt-1 text-[26px] font-semibold tabular-nums text-gray-900">{argent(d.cash)}</p>
          <p className={cn('text-[12px]', pctObj === null ? 'text-gray-400' : pctObj >= 1 ? 'text-[#248a3d] font-medium' : 'text-[#c93400] font-medium')}>{pctObj === null ? 'pas d’objectif' : `${Math.round(pctObj * 100)} % de ${argent(d.objectif)}`}</p>
        </div>
        <div className={cn(carte, 'p-5')}>
          <p className="text-[12.5px] text-gray-500">{closer ? 'Ventes' : 'Ventes settées'}</p>
          <p className="mt-1 text-[26px] font-semibold tabular-nums text-gray-900">{d.ventes}</p>
          <p className="text-[12px] text-gray-500">{d.objectifVentes ? `objectif ${d.objectifVentes}` : ''}</p>
        </div>
        <div className={cn(carte, 'p-5')}>
          <p className="text-[12.5px] text-gray-500">Objectif du jour atteint</p>
          <p className="mt-1 text-[26px] font-semibold tabular-nums text-gray-900">{d.joursAtteints.total ? `${d.joursAtteints.atteints} / ${d.joursAtteints.total}` : '—'}</p>
          <p className="text-[12px] text-gray-500">jours de la semaine</p>
        </div>
        <div className={cn(carte, 'p-5')}>
          <p className="text-[12.5px] text-gray-500">Rang dans l&apos;équipe</p>
          <p className="mt-1 text-[26px] font-semibold tabular-nums text-gray-900">{d.rang.position ? `${d.rang.position}ᵉ` : '—'}<span className="text-[15px] text-gray-400"> / {d.rang.sur}</span></p>
          <p className="text-[12px] text-gray-500">au cash de la semaine</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-6">
        <section className={cn(carte, 'p-6')}>
          <h2 className="text-[17px] font-semibold text-gray-900">Ses taux comparés à l&apos;équipe</h2>
          <table className="mt-3 w-full text-[13.5px]">
            <thead><tr className="text-left text-[11px] uppercase tracking-[0.05em] text-gray-400"><th className="py-1.5 font-medium">Étape</th><th className="py-1.5 text-right font-medium">{prenom(d.membre.nom)}</th><th className="py-1.5 text-right font-medium">Équipe</th></tr></thead>
            <tbody>
              {d.taux.map(t => {
                const f = (x: number | null) => (x === null ? '—' : t.format === 'pct' ? `${Math.round(x * 100)} %` : String(Math.round(x)))
                const ton = t.moi === null || t.equipe === null || !t.equipe ? '' : t.moi < t.equipe * 0.85 ? 'text-[#c93400]' : t.moi > t.equipe * 1.1 ? 'text-[#248a3d]' : ''
                return <tr key={t.label} className="border-t border-black/[0.05]"><td className="py-2 text-gray-700">{t.label}</td><td className={cn('py-2 text-right font-semibold tabular-nums', ton || 'text-gray-900')}>{f(t.moi)}</td><td className="py-2 text-right tabular-nums text-gray-500">{f(t.equipe)}</td></tr>
              })}
            </tbody>
          </table>
          {d.levier && <p className="mt-4 flex gap-2 rounded-[14px] bg-violet-50 px-4 py-3 text-[13.5px] text-gray-800"><Lightbulb size={16} className="mt-0.5 shrink-0 text-violet-700" /><span><b>Levier · </b>{d.levier}</span></p>}
          <Link href={`/${d.membre.role}?u=${d.membre.id}`} className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-violet-700 hover:underline">Ouvrir son Mon suivi <ArrowUpRight size={13} /></Link>
        </section>

        <section className={cn(carte, 'p-6')}>
          <h2 className="text-[17px] font-semibold text-gray-900">Tendance sur 4 semaines</h2>
          <p className="text-[12.5px] text-gray-500">{closer ? 'Cash encaissé' : 'RDV bookés'} par semaine</p>
          <div className="mt-4 flex h-36 items-end gap-3">
            {d.tendance.map((t, i) => (
              <div key={t.debut} className="flex flex-1 flex-col items-center gap-1.5">
                <span className="text-[12px] font-medium tabular-nums text-gray-700">{closer ? `${Math.round(t.valeur / 1000)} k$` : t.valeur}</span>
                <div className={cn('w-full rounded-t-[6px]', i === d.tendance.length - 1 ? 'bg-violet-600' : 'bg-violet-200')} style={{ height: `${Math.max(3, (t.valeur / maxT) * 100)}px` }} />
                <span className="text-[11px] text-gray-400">{dateC(t.debut)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Engagements du 1:1 précédent */}
      <section className={cn(carte, 'p-6')}>
        <h2 className="text-[17px] font-semibold text-gray-900">Ses engagements de la semaine passée</h2>
        {!d.precedent || !d.precedent.engagements.length ? <p className="mt-2 text-[13px] text-gray-500">Aucun engagement pris au dernier 1:1.</p> : (
          <ul className="mt-3 space-y-2">
            {d.precedent.engagements.map((e, i) => (
              <li key={i}>
                <button onClick={() => cocher(d.precedent!.id, i, !e.fait)} disabled={enCours} className="flex w-full items-center gap-3 rounded-[12px] bg-gray-50 px-4 py-2.5 text-left hover:bg-gray-100">
                  <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full ring-1', e.fait ? 'bg-[#34c759] ring-[#34c759]' : 'ring-gray-300')}>{e.fait && <Check size={13} className="text-white" />}</span>
                  <span className={cn('text-[14px]', e.fait ? 'text-gray-500 line-through' : 'text-gray-900')}>{e.texte}</span>
                </button>
              </li>
            ))}
            <li className="pt-1 text-[12.5px] text-gray-500">{d.precedent.engagements.filter(e => e.fait).length} sur {d.precedent.engagements.length} tenus</li>
          </ul>
        )}
      </section>

      {/* Le 1:1 de cette semaine */}
      <section className={cn(carte, 'p-6 space-y-4')}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-semibold text-gray-900">Le 1:1 de cette semaine</h2>
            <p className="text-[12.5px] text-gray-500">Ses engagements apparaîtront dans son « Mon plan » jusqu&apos;au prochain 1:1.</p>
          </div>
          <button onClick={enregistrer} disabled={enCours} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-violet-600 px-5 py-2 text-[14px] font-medium text-white hover:bg-violet-700 disabled:opacity-50">
            <Check size={15} /> {enCours ? 'Enregistrement…' : etat === 'ok' ? 'Enregistré' : 'Enregistrer'}
          </button>
        </div>
        {etat && etat !== 'ok' && <p className="text-[13px] text-red-600">{etat}</p>}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Zone label="Ce qui a bien été" valeur={forts} onChange={v => { setForts(v); setEtat('') }} placeholder="Ses bons coups de la semaine…" />
          <Zone label="À travailler" valeur={travail} onChange={v => { setTravail(v); setEtat('') }} placeholder="Ce qu'on veut améliorer…" />
        </div>
        <div>
          <span className="text-[12.5px] font-medium text-gray-600">Ses engagements pour cette semaine</span>
          <ul className="mt-1 space-y-2">
            {eng.map((e, i) => (
              <li key={i} className="flex items-center gap-2">
                <input value={e.texte} onChange={ev => { setEtat(''); setEng(x => x.map((y, k) => (k === i ? { ...y, texte: ev.target.value } : y))) }}
                  placeholder={closer ? 'Ex. Confirmer chaque RDV la veille par texto' : 'Ex. 150 appels par jour avant 18 h'}
                  className="flex-1 rounded-[12px] bg-gray-50 px-3.5 py-2.5 text-[14px] ring-1 ring-black/[0.06] outline-none focus:ring-2 focus:ring-violet-500" />
                <button onClick={() => setEng(x => x.filter((_, k) => k !== i))} aria-label="Enlever" className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"><X size={15} /></button>
              </li>
            ))}
          </ul>
          <button onClick={() => setEng(x => [...x, { texte: '', fait: false }])} className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-violet-700 hover:underline"><Plus size={14} /> Ajouter un engagement</button>
        </div>
        <Zone label="Notes" valeur={notes} onChange={v => { setNotes(v); setEtat('') }} placeholder="Ce qui s'est dit pendant le 1:1…" />
      </section>

      {/* Historique */}
      {d.historique.length > 0 && (
        <section className={cn(carte, 'p-6')}>
          <h2 className="text-[17px] font-semibold text-gray-900">Ses 1:1 précédents</h2>
          <ul className="mt-3 divide-y divide-black/[0.05]">
            {d.historique.map(h => (
              <li key={h.id} className="py-3">
                <Link href={lien(d.membre.id, h.semaine)} className="text-[14px] font-medium text-gray-900 hover:text-violet-700">Semaine du {dateC(h.semaine)}</Link>
                <p className="text-[12.5px] text-gray-500">{h.engagements.filter(e => e.fait).length}/{h.engagements.length} engagements tenus{h.a_travailler ? ` · À travailler : ${h.a_travailler}` : ''}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
