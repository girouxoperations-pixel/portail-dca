'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, CalendarCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Cibles, RoleVente } from '@/lib/objectifs'
import { enregistrerObjectifsJour } from '@/app/(portal)/objectifs/actions'

// Objectifs du jour de toute l'équipe, à remplir chaque matin par l'admin.
// Ce qui est enregistré apparaît tout de suite dans la page Objectifs de chaque fille (anneau du jour, prochaine action).

export interface ObjectifJourMembre { id: string; nom: string; role: RoleVente; cible: Cibles; specifique: boolean }

const prenom = (n: string) => n.split(' ')[0]

export default function ObjectifsJourEquipe({ date, membres }: { date: string; membres: ObjectifJourMembre[] }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const [etat, setEtat] = useState<'' | 'ok' | string>('')
  const [v, setV] = useState(() => Object.fromEntries(membres.map(m => [m.id, { ventes: m.cible.ventes, rdv: m.cible.rdv, confirmations: m.cible.confirmations }])))
  const dow = new Date(date + 'T00:00:00Z').getUTCDay()
  const jourWebi = dow === 1 || dow === 2
  const titre = new Intl.DateTimeFormat('fr-CA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'))
  const nbFixes = membres.filter(m => m.specifique).length

  const champ = (id: string, cle: 'ventes' | 'rdv' | 'confirmations', label: string) => (
    <label className="block">
      <span className="text-[11.5px] text-gray-500">{label}</span>
      <input
        type="number" min={0} inputMode="numeric" value={v[id][cle] || ''} placeholder="0"
        onChange={e => { setEtat(''); setV(x => ({ ...x, [id]: { ...x[id], [cle]: Number(e.target.value) || 0 } })) }}
        className="mt-0.5 w-full rounded-[10px] bg-gray-50 px-3 py-2 text-[16px] font-semibold tabular-nums ring-1 ring-black/[0.06] outline-none focus:ring-2 focus:ring-violet-500"
      />
    </label>
  )

  const enregistrer = () => demarrer(async () => {
    try {
      await enregistrerObjectifsJour(date, membres.map(m => ({ userId: m.id, ...v[m.id] })))
      setEtat('ok'); router.refresh()
    } catch (e) { setEtat(e instanceof Error ? e.message : 'Erreur') }
  })

  const groupes: { titre: string; role: RoleVente }[] = [{ titre: 'Closers', role: 'closer' }, { titre: 'Setters', role: 'setter' }]

  return (
    <section className="rounded-[22px] bg-white p-6 sm:p-8 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-[22px] font-semibold tracking-tight text-gray-900"><CalendarCheck size={20} className="text-violet-600" /> Objectifs du jour</h2>
          <p className="text-[13px] text-gray-500 first-letter:uppercase">
            {titre} · {nbFixes === membres.length ? 'fixés pour toute l’équipe ✓' : nbFixes ? `fixés pour ${nbFixes} sur ${membres.length}` : 'pas encore fixés : on voit l’objectif standard'}
          </p>
        </div>
        <button onClick={enregistrer} disabled={enCours}
          className="inline-flex items-center gap-1.5 self-start rounded-full bg-violet-600 px-5 py-2 text-[14px] font-medium text-white hover:bg-violet-700 disabled:opacity-60">
          <Check size={15} /> {enCours ? 'Enregistrement…' : etat === 'ok' ? 'Enregistré' : 'Enregistrer pour l’équipe'}
        </button>
      </div>
      {etat && etat !== 'ok' && <p className="mt-2 text-[13px] text-red-600">{etat}</p>}

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-8">
        {groupes.map(g => (
          <div key={g.role}>
            <p className="mb-3 text-[13px] font-semibold text-gray-900">{g.titre} <span className="font-normal text-gray-400">· {g.role === 'closer' ? 'deals à fermer' : jourWebi ? 'confirmations webi + RDV' : 'RDV à booker'}</span></p>
            <div className="space-y-3">
              {membres.filter(m => m.role === g.role).map(m => (
                <div key={m.id} className="grid grid-cols-[110px_1fr] items-end gap-3">
                  <div className="pb-2">
                    <p className="text-[14px] font-medium text-gray-900">{prenom(m.nom)}</p>
                    <p className={cn('text-[11px]', m.specifique ? 'text-[#248a3d]' : 'text-gray-400')}>{m.specifique ? 'fixé' : 'standard'}</p>
                  </div>
                  <div className={cn('grid gap-2', g.role === 'setter' && jourWebi ? 'grid-cols-2' : 'grid-cols-1')}>
                    {g.role === 'closer'
                      ? champ(m.id, 'ventes', 'Deals')
                      : <>{jourWebi && champ(m.id, 'confirmations', 'Confirmations')}{champ(m.id, 'rdv', 'RDV bookés')}</>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
