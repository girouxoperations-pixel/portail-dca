'use client'
// Le voyage d'équipe en gros : l'objectif, puis où en est chacune par rapport au rythme.
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plane, Check, Settings2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { EtatVoyage, ProgresVoyage, StatutVoyage } from '@/lib/voyageCommun'
import { enregistrerVoyage } from '@/app/(portal)/paliers/actions'

const argent = (n: number) => `${Math.round(n).toLocaleString('fr-CA')} $`
const initiales = (n: string) => n.split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase()
const dateL = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z')).replace(/^1 /, '1er ')

const STATUT: Record<StatutVoyage, { nom: string; style: string }> = {
  qualifiee:   { nom: 'Qualifiée',        style: 'bg-emerald-600 text-white' },
  avance:      { nom: 'En avance',        style: 'bg-emerald-50 text-emerald-800' },
  rythme:      { nom: 'Dans le rythme',   style: 'bg-sky-50 text-sky-800' },
  retard:      { nom: 'À rattraper',      style: 'bg-amber-50 text-amber-800' },
  depart:      { nom: "C'est parti",      style: 'bg-gray-100 text-gray-600' },
  a_confirmer: { nom: 'À confirmer', style: 'bg-gray-100 text-gray-600' },
  non_atteint: { nom: 'Non atteint',      style: 'bg-gray-100 text-gray-600' },
}

function Ligne({ m, ecoule }: { m: ProgresVoyage; ecoule: number }) {
  const s = STATUT[m.statut]
  const sansRepere = ['qualifiee', 'non_atteint', 'depart'].includes(m.statut)
  return (
    <li className="py-5">
      <div className="flex items-center gap-3">
        <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold', m.statut === 'qualifiee' ? 'bg-emerald-600 text-white' : 'bg-violet-50 text-violet-700')}>
          {m.statut === 'qualifiee' ? <Check className="h-5 w-5" /> : initiales(m.nom)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] font-semibold text-gray-900">{m.nom}</p>
          <span className={cn('mt-0.5 inline-block rounded-full px-2 py-0.5 text-[12px] font-medium', s.style)}>{s.nom}</span>
        </div>
        <div className="text-right">
          <p className="text-[22px] font-semibold leading-tight tracking-tight tabular-nums text-gray-900">{argent(m.cash)}</p>
          <p className="text-[12.5px] tabular-nums text-gray-500">{m.objectif ? `sur ${argent(m.objectif)}` : 'collectés jusqu’ici'}</p>
        </div>
      </div>
      {m.objectif !== null && <>
        <div className="relative mt-3 h-3.5 rounded-full bg-gray-100" role="progressbar" aria-label={`${m.nom} : progression vers le voyage`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(m.part * 100)}>
          <div className={cn('h-full rounded-full', m.statut === 'qualifiee' ? 'bg-emerald-600' : 'bg-violet-600')} style={{ width: `${m.part * 100}%`, minWidth: m.cash > 0 ? 14 : 0 }} />
          {!sansRepere && ecoule > 0 && <span aria-hidden className="absolute -top-1 h-[22px] w-[3px] -translate-x-1/2 rounded-full bg-gray-900 ring-2 ring-white" style={{ left: `${Math.max(1, ecoule * 100)}%` }} />}
        </div>
        <div className="mt-2 flex flex-wrap justify-between gap-x-4 text-[13px] tabular-nums text-gray-500">
          <span>{Math.floor(m.part * 100)} %</span>
          {m.statut === 'qualifiee' ? <span className="font-medium text-emerald-700">Sa place est gagnée</span>
            : m.statut === 'non_atteint' ? <span>Il manquait {argent(m.reste)}</span>
            : <span>Encore {argent(m.reste)}, environ <b className="font-semibold text-gray-900">{argent(m.parMois)} par mois</b></span>}
        </div>
      </>}
    </li>
  )
}

function Reglages({ v, fermer }: { v: EtatVoyage; fermer: () => void }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [closer, setCloser] = useState(String(v.config.objectif_closer))
  const [setter, setSetter] = useState(String(v.config.objectif_setter))
  const [equipe, setEquipe] = useState(v.config.objectif_equipe ? String(v.config.objectif_equipe) : '')
  const [persos, setPersos] = useState<Record<string, { mode: 'role' | 'perso' | 'attente'; montant: string }>>(() => Object.fromEntries(v.membres.map(m => {
    const p = v.persos.find(x => x.user_id === m.id)
    return [m.id, { mode: !p ? 'role' : p.objectif === null ? 'attente' : 'perso', montant: p?.objectif ? String(p.objectif) : '' }]
  })))
  const [erreur, setErreur] = useState('')
  const nb = (s: string) => Number(s.replace(/[\s$]/g, '').replace(',', '.'))
  const champ = 'w-full rounded-[10px] bg-white px-3 py-2 text-[14px] tabular-nums ring-1 ring-black/10 outline-none focus:ring-2 focus:ring-violet-500'
  const enregistrer = () => demarrer(async () => {
    setErreur('')
    try {
      await enregistrerVoyage({
        objectif_closer: nb(closer), objectif_setter: nb(setter), objectif_equipe: equipe.trim() ? nb(equipe) : null,
        persos: Object.entries(persos).filter(([, p]) => p.mode !== 'role').map(([user_id, p]) => ({ user_id, objectif: p.mode === 'attente' ? null : nb(p.montant) })),
      })
      router.refresh(); fermer()
    } catch (e) { setErreur((e as Error).message) }
  })
  return (
    <div className="border-t border-gray-100 bg-gray-50 p-6 sm:p-8">
      <h3 className="text-[17px] font-semibold text-gray-900">Objectifs du voyage</h3>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        {([['Par closer ($)', closer, setCloser], ['Par setter ($)', setter, setSetter], ["Toute l'équipe ($), vide si aucun", equipe, setEquipe]] as const).map(([l, val, set]) => (
          <label key={l} className="text-[13px] text-gray-600">{l}<input className={cn(champ, 'mt-1')} inputMode="numeric" value={val} onChange={e => set(e.target.value)} /></label>
        ))}
      </div>
      <div className="mt-6 grid gap-x-8 gap-y-3 lg:grid-cols-2">
        {v.membres.map(m => {
          const p = persos[m.id]
          return (
            <div key={m.id} className="flex flex-wrap items-center gap-2">
              <span className="w-36 truncate text-[14px] font-medium text-gray-900">{m.nom}</span>
              <select aria-label={`Objectif de ${m.nom}`} className={cn(champ, 'w-44')} value={p.mode} onChange={e => setPersos({ ...persos, [m.id]: { ...p, mode: e.target.value as typeof p.mode } })}>
                <option value="role">Objectif du rôle</option><option value="perso">Montant adapté</option><option value="attente">À confirmer</option>
              </select>
              {p.mode === 'perso' && <input aria-label={`Montant de ${m.nom}`} className={cn(champ, 'w-32')} inputMode="numeric" value={p.montant} onChange={e => setPersos({ ...persos, [m.id]: { ...p, montant: e.target.value } })} />}
            </div>
          )
        })}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button disabled={enCours} onClick={enregistrer} className="rounded-full bg-gray-900 px-5 py-2 text-[14px] font-medium text-white disabled:opacity-50">Enregistrer les objectifs</button>
        <button onClick={fermer} className="rounded-full px-4 py-2 text-[14px] text-gray-600">Annuler</button>
        {erreur && <span role="alert" className="text-[13px] text-red-700">{erreur}</span>}
      </div>
    </div>
  )
}

export default function VoyageHero({ v, peutModifier }: { v: EtatVoyage; peutModifier: boolean }) {
  const [reglages, setReglages] = useState(false)
  const { config: c } = v
  const qualifiees = v.membres.filter(m => m.statut === 'qualifiee').length
  return (
    <section className="overflow-hidden rounded-[28px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_30px_rgba(0,0,0,0.06)]">
      <div className="bg-violet-600 px-6 py-8 text-white sm:px-10 sm:py-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-3 text-[30px] font-semibold leading-tight sm:text-[40px]"><Plane className="h-7 w-7 sm:h-9 sm:w-9" /> {c.nom}</h2>
            <p className="mt-1 text-[16px] text-violet-100">{c.quand}. {c.recompense}.</p>
          </div>
          {peutModifier && v.pret && (
            <button onClick={() => setReglages(!reglages)} aria-expanded={reglages} className="flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-2 text-[13.5px] font-medium text-white hover:bg-white/25"><Settings2 className="h-4 w-4" /> Modifier les objectifs</button>
          )}
        </div>
        <div className="mt-8 flex flex-wrap gap-x-14 gap-y-6">
          {([['closer', c.objectif_closer], ['setter', c.objectif_setter]] as const).map(([r, o]) => (
            <div key={r}>
              <p className="text-[42px] font-semibold leading-none tracking-tight tabular-nums sm:text-[60px]">{argent(o)}</p>
              <p className="mt-2 text-[15px] text-violet-100">par {r}</p>
            </div>
          ))}
        </div>
        <p className="mt-8 text-[14.5px] text-violet-100">
          Cash collecté du {dateL(c.debut)} au {dateL(c.fin)}, récurrents compris. <b className="font-semibold text-white">{v.joursRestants > 0 ? `${v.joursRestants} jours restants` : 'Période terminée'}</b>, {qualifiees} {qualifiees > 1 ? 'qualifiées' : 'qualifiée'} sur {v.membres.length}.
        </p>
        {c.objectif_equipe !== null && (
          <div className="mt-6">
            <div className="flex flex-wrap justify-between gap-2 text-[14.5px] tabular-nums"><span className="font-semibold">Toute l&apos;équipe</span><span>{argent(v.cashEquipe)} sur {argent(c.objectif_equipe)}</span></div>
            <div className="relative mt-2 h-3 rounded-full bg-white/20"><div className="h-full rounded-full bg-white" style={{ width: `${Math.min(100, Math.max(0, (v.cashEquipe / c.objectif_equipe) * 100))}%` }} /></div>
          </div>
        )}
      </div>
      {reglages && <Reglages v={v} fermer={() => setReglages(false)} />}
      <div className="grid gap-x-12 gap-y-6 px-6 py-7 sm:px-10 lg:grid-cols-2">
        {(['closer', 'setter'] as const).map(r => (
          <div key={r}>
            <h3 className="text-[19px] font-semibold text-gray-900">{r === 'closer' ? 'Closers' : 'Setters'}</h3>
            <ul className="divide-y divide-gray-100">{v.membres.filter(m => m.role === r).map(m => <Ligne key={m.id} m={m} ecoule={v.ecoule} />)}</ul>
          </div>
        ))}
      </div>
      {v.membres.some(m => ['avance', 'rythme', 'retard'].includes(m.statut)) && <p className="flex items-center gap-2 px-6 pb-7 text-[13px] text-gray-500 sm:px-10"><span aria-hidden className="h-4 w-[3px] rounded-full bg-gray-900" /> Le trait noir montre où il faudrait être aujourd&apos;hui pour y arriver.</p>}
    </section>
  )
}
