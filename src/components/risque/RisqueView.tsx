'use client'

import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Search, Check, Undo2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { relanceeRecemment, type ClienteRisque, type Niveau } from '@/lib/risque'
import { noterRelance, annulerRelance } from '@/app/(portal)/a-risque/actions'
import TextoPret from '@/components/ui/TextoPret'

const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const PASTILLE: Record<Niveau, string> = { rouge: 'bg-[#ff3b30]', orange: 'bg-[#ff9500]', jaune: 'bg-[#ffcc00]', ok: 'bg-[#34c759]' }
const NOM: Record<Niveau, string> = { rouge: 'À appeler', orange: 'À surveiller', jaune: 'Léger', ok: 'Tout va bien' }
const ORDRE: Record<Niveau, number> = { rouge: 0, orange: 1, jaune: 2, ok: 3 }
const quand = (s: string) => {
  const j = Math.floor((Date.now() - new Date(s).getTime()) / 86_400_000)
  return j <= 0 ? "aujourd'hui" : j === 1 ? 'hier' : `il y a ${j} jours`
}

function Tuile({ n, titre, sous, ton, actif, onClick }: { n: number; titre: string; sous: string; ton: Niveau; actif: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={cn(carte, 'p-4 text-left transition', actif ? 'ring-2 ring-gray-900' : 'hover:ring-1 hover:ring-black/10')}>
      <p className="flex items-center gap-2 text-[12.5px] font-medium text-gray-500"><span className={cn('h-2 w-2 rounded-full', PASTILLE[ton])} />{titre}</p>
      <p className="mt-0.5 text-[26px] font-semibold tabular-nums tracking-tight text-gray-900">{n}</p>
      <p className="text-[12px] text-gray-500">{sous}</p>
    </button>
  )
}

function Ligne({ c }: { c: ClienteRisque }) {
  const router = useRouter()
  const [ouvert, setOuvert] = useState(false)
  const [note, setNote] = useState('')
  const [enCours, demarrer] = useTransition()
  const [erreur, setErreur] = useState('')
  const recente = relanceeRecemment(c)
  const agir = (f: () => Promise<void>) => demarrer(async () => {
    try { await f(); setErreur(''); setOuvert(false); setNote(''); router.refresh() } catch (e) { setErreur((e as Error).message) }
  })
  return (
    <li className={cn('flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start', recente && 'opacity-60')}>
      <span className={cn('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', PASTILLE[c.niveau])} title={NOM[c.niveau]} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <Link href={`/csm/${c.id}`} className="text-[15px] font-semibold text-gray-900 hover:underline">{c.nom}</Link>
          <span className="text-[12.5px] text-gray-500">Jour {c.jour} sur 92 · {c.csmNom ?? 'sans CSM'}</span>
          <span className="text-[12.5px] text-gray-500">
            {c.derniereConnexion ? `Vue sur Circle ${quand(c.derniereConnexion)}` : 'Jamais vue sur Circle'}
          </span>
        </div>
        <ul className="mt-1.5 space-y-0.5">
          {c.raisons.map((r, i) => (
            <li key={i} className="flex items-start gap-2 text-[13px] text-gray-700">
              <span className={cn('mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full', PASTILLE[r.niveau])} />{r.texte}
            </li>
          ))}
        </ul>
        {c.relance && (
          <p className="mt-1.5 text-[12.5px] text-[#248a3d]">
            Relancée {quand(c.relance.le)}{c.relance.par ? ` par ${c.relance.par.split(' ')[0]}` : ''}{c.relance.note ? ` : « ${c.relance.note} »` : ''}
          </p>
        )}
        {ouvert && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input autoFocus value={note} onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') agir(() => noterRelance(c.id, note)) }}
              placeholder="Ce qui s'est dit (facultatif) : texto envoyé, appel, boîte vocale…"
              className="h-9 min-w-[260px] flex-1 rounded-full bg-black/[0.04] px-4 text-[13px] outline-none focus:ring-2 focus:ring-violet-500/40" />
            <button disabled={enCours} onClick={() => agir(() => noterRelance(c.id, note))} className="h-9 rounded-full bg-gray-900 px-4 text-[13px] font-medium text-white disabled:opacity-50">Enregistrer</button>
            <button onClick={() => setOuvert(false)} className="h-9 rounded-full px-3 text-[13px] text-gray-500 hover:bg-gray-100">Annuler</button>
          </div>
        )}
        {!recente && c.niveau !== 'ok' && (
          <div className="mt-2"><TextoPret raison={c.raisons[0]?.texte} nomCliente={c.nom} nomCsm={c.csmNom} contactId={c.contactGhl} telephone={c.telephone} /></div>
        )}
        {erreur && <p className="mt-1 text-[12px] text-red-600">{erreur}</p>}
      </div>
      {!ouvert && (
        <div className="flex shrink-0 gap-2 sm:pt-0.5">
          {recente ? (
            <button disabled={enCours} onClick={() => agir(() => annulerRelance(c.id))} className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] text-gray-500 hover:bg-gray-100">
              <Undo2 size={13} /> Annuler la relance
            </button>
          ) : (
            <button onClick={() => setOuvert(true)} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-black/[0.05] px-3 text-[12.5px] font-medium text-gray-800 hover:bg-black/[0.08]">
              <Check size={13} /> Relancée
            </button>
          )}
        </div>
      )}
    </li>
  )
}

export default function RisqueView({ clientes, synchro, moi }: { clientes: ClienteRisque[]; synchro: string | null; moi: string }) {
  const mesClientes = clientes.some(c => c.csmId === moi)
  const [niveau, setNiveau] = useState<Niveau | 'tout'>('rouge')
  const [csm, setCsm] = useState<string>(mesClientes ? moi : 'tous')
  const [q, setQ] = useState('')

  const csms = useMemo(() => {
    const m = new Map<string, string>()
    for (const c of clientes) if (c.csmId) m.set(c.csmId, c.csmNom ?? 'CSM')
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]))
  }, [clientes])

  const base = clientes.filter(c => (csm === 'tous' || (csm === 'aucune' ? !c.csmId : c.csmId === csm)))
  const compte = (n: Niveau) => base.filter(c => c.niveau === n).length
  const liste = base
    .filter(c => (niveau === 'tout' ? c.niveau !== 'ok' : c.niveau === niveau))
    .filter(c => !q.trim() || c.nom.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => Number(relanceeRecemment(a)) - Number(relanceeRecemment(b)) || ORDRE[a.niveau] - ORDRE[b.niveau] || b.score - a.score || a.jour - b.jour)
  const aAppeler = base.filter(c => c.niveau === 'rouge' && !relanceeRecemment(c)).length

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-semibold tracking-tight text-gray-900">Clientes à risque</h1>
          <p className="text-[14px] text-gray-500">
            {aAppeler ? `${aAppeler} cliente${aAppeler > 1 ? 's' : ''} à relancer aujourd'hui.` : "Personne à relancer aujourd'hui."}{' '}
            Élèves actives dans leurs 92 jours{synchro ? ` · connexions Circle à jour ${quand(synchro)}` : ''}.
          </p>
        </div>
        <select value={csm} onChange={e => setCsm(e.target.value)} className="h-9 rounded-full bg-white px-4 text-[13px] shadow-sm ring-1 ring-black/10">
          <option value="tous">Toutes les CSM</option>
          {csms.map(([id, nom]) => <option key={id} value={id}>{id === moi ? `Mes clientes (${nom.split(' ')[0]})` : nom}</option>)}
          <option value="aucune">Sans CSM</option>
        </select>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tuile n={compte('rouge')} titre="À appeler" sous="Décroche ou paiement en retard" ton="rouge" actif={niveau === 'rouge'} onClick={() => setNiveau('rouge')} />
        <Tuile n={compte('orange')} titre="À surveiller" sous="Moins présente, étape en retard" ton="orange" actif={niveau === 'orange'} onClick={() => setNiveau('orange')} />
        <Tuile n={compte('jaune')} titre="Léger" sous="Connectée, mais ne participe pas" ton="jaune" actif={niveau === 'jaune'} onClick={() => setNiveau('jaune')} />
        <Tuile n={compte('ok')} titre="Tout va bien" sous="Aucun signal" ton="ok" actif={false} onClick={() => setNiveau('tout')} />
      </div>

      <section className={carte}>
        <div className="flex flex-wrap items-center gap-3 border-b border-black/[0.06] px-5 py-3">
          <div className="flex gap-1 rounded-full bg-black/[0.05] p-1">
            {(['rouge', 'orange', 'jaune', 'tout'] as const).map(n => (
              <button key={n} onClick={() => setNiveau(n)} className={cn('rounded-full px-3 py-1 text-[12.5px] font-medium', niveau === n ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>
                {n === 'tout' ? 'Toutes les alertes' : NOM[n]}
              </button>
            ))}
          </div>
          <label className="ml-auto flex h-9 items-center gap-2 rounded-full bg-black/[0.04] px-3">
            <Search size={14} className="text-gray-400" />
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Chercher une cliente" className="w-44 bg-transparent text-[13px] outline-none" />
          </label>
        </div>
        {liste.length === 0
          ? <p className="px-5 py-12 text-center text-[13.5px] text-gray-400">Aucune cliente dans cette liste.</p>
          : <ul className="divide-y divide-black/[0.05]">{liste.map(c => <Ligne key={c.id} c={c} />)}</ul>}
      </section>

      <details className="rounded-[18px] bg-white/60 px-5 py-4 text-[13px] text-gray-600 ring-1 ring-black/[0.05]">
        <summary className="cursor-pointer font-medium text-gray-800">Comment le niveau est calculé</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li><b>À appeler</b> : pas connectée à Circle depuis 3 jours dans ses 30 premiers jours, ou depuis 7 jours ensuite · accès Circle pas activé après 2 jours · versement récurrent en retard de plus de 3 jours.</li>
          <li><b>À surveiller</b> : pas connectée depuis 3 à 6 jours (après son 30e jour) · onboarding pas fait après 7 jours · rencontre manquée et pas reprise · pas certifiée setter au jour 60.</li>
          <li><b>Léger</b> : se connecte, mais n&apos;a rien publié ni commenté dans Circle après 14 jours.</li>
          <li>Quand tu cliques « Relancée », la cliente passe en bas de la liste pendant 3 jours.</li>
        </ul>
      </details>
    </div>
  )
}
