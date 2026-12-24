'use client'

// Prévision du cash : les 90 prochains jours semaine par semaine, et le rythme vers l'objectif de l'année.
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Info } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Prevision } from '@/lib/prevision'
import { enregistrerObjectifAnnee } from '@/app/(portal)/cash/transactions'

const carte = 'rounded-[20px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const argent = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(n)
const dateC = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
const pct = (x: number) => `${Math.round(x * 100)} %`

export default function PrevisionView({ p, isAdmin }: { p: Prevision; isAdmin: boolean }) {
  const router = useRouter()
  const [edition, setEdition] = useState(false)
  const [obj, setObj] = useState(String(p.annee.objectif ?? ''))
  const [enCours, demarrer] = useTransition()
  const max = Math.max(1, ...p.semaines.map(s => s.total))
  const a = p.annee
  const ratio = a.objectif ? a.projection / a.objectif : null
  const h = p.hypotheses

  return (
    <div className="space-y-6">
      {/* Les prochains jours */}
      <div className={cn(carte, 'grid grid-cols-1 gap-px overflow-hidden bg-gray-100 sm:grid-cols-3')}>
        {[['30 prochains jours', p.j30], ['60 prochains jours', p.j60], ['90 prochains jours', p.j90]].map(([l, v]) => (
          <div key={l as string} className="bg-white p-5">
            <p className="text-[12.5px] text-gray-500">Cash prévu · {l}</p>
            <p className="mt-0.5 text-[28px] font-semibold tracking-tight tabular-nums text-gray-900">{argent(v as number)}</p>
          </div>
        ))}
      </div>

      {/* Rythme de l'année */}
      <section className={cn(carte, 'p-6')}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-[18px] font-semibold tracking-tight text-gray-900">Rythme {a.annee}</h2>
            <p className="text-[13px] text-gray-500">
              {a.fait > 0 ? `${argent(a.fait)} déjà collectés. ` : ''}Au rythme des 3 derniers mois ({argent(a.moyenneMois)} par mois), {a.annee} finirait à <b className="font-semibold text-gray-900">{argent(a.projection)}</b>.
            </p>
          </div>
          {isAdmin && (edition ? (
            <div className="flex items-center gap-2">
              <input value={obj} onChange={e => setObj(e.target.value)} inputMode="numeric" className="w-36 rounded-[10px] bg-gray-50 px-3 py-1.5 text-[14px] tabular-nums ring-1 ring-black/[0.08] outline-none focus:ring-2 focus:ring-violet-500" />
              <button disabled={enCours} onClick={() => demarrer(async () => { await enregistrerObjectifAnnee(a.annee, Number(obj.replace(/\s/g, ''))); setEdition(false); router.refresh() })} className="rounded-full bg-gray-900 px-4 py-1.5 text-[13px] font-medium text-white">Enregistrer</button>
            </div>
          ) : <button onClick={() => setEdition(true)} className="rounded-full px-3 py-1.5 text-[12.5px] font-medium text-violet-700 hover:bg-violet-50">{a.objectif ? 'Modifier l\'objectif' : 'Fixer l\'objectif'}</button>)}
        </div>
        {a.objectif ? (
          <div className="mt-5">
            <div className="relative h-3 rounded-full bg-gray-100">
              <div className={cn('h-3 rounded-full', (ratio ?? 0) >= 1 ? 'bg-emerald-500' : 'bg-violet-500')} style={{ width: `${Math.min(100, (ratio ?? 0) * 100)}%` }} />
            </div>
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-[13px]">
              <span className="text-gray-600">Projection <b className="font-semibold text-gray-900">{argent(a.projection)}</b> sur un objectif de {argent(a.objectif)} ({pct(ratio ?? 0)})</span>
              {a.requisParMois !== null && (
                <span className={cn('font-medium', a.requisParMois > a.moyenneMois ? 'text-amber-700' : 'text-emerald-700')}>
                  {a.requisParMois > a.moyenneMois
                    ? `Il faut ${argent(a.requisParMois)} par mois, soit ${argent(a.requisParMois - a.moyenneMois)} de plus que le rythme actuel`
                    : `Le rythme actuel suffit : il faut ${argent(a.requisParMois)} par mois`}
                </span>
              )}
            </div>
          </div>
        ) : <p className="mt-3 text-[13px] text-gray-400">Aucun objectif fixé pour {a.annee}.</p>}
      </section>

      {/* Semaine par semaine */}
      <section className={cn(carte, 'p-6')}>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-semibold tracking-tight text-gray-900">Semaine par semaine</h2>
            <p className="text-[13px] text-gray-500">Cash prévu pour les 13 prochaines semaines.</p>
          </div>
          <div className="flex items-center gap-4 text-[12px] text-gray-500">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-violet-500" /> Nouvelles ventes</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-sky-400" /> Récurrents</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> Alveo</span>
          </div>
        </div>
        <div className="grid h-44 grid-cols-13 items-end gap-1.5 sm:gap-2" style={{ gridTemplateColumns: 'repeat(13, minmax(0, 1fr))' }}>
          {p.semaines.map(s => (
            <div key={s.debut} className="group flex h-full flex-col items-center justify-end gap-1" title={`Semaine du ${dateC(s.debut)} : ${argent(s.total)}`}>
              <span className="text-[10px] tabular-nums text-gray-400 group-hover:text-gray-900">{Math.round(s.total / 1000)} k</span>
              <div className="flex w-full flex-col-reverse overflow-hidden rounded-t-[5px]" style={{ height: `${Math.max(3, (s.total / max) * 100)}%` }}>
                <div className="bg-violet-500" style={{ flexGrow: s.ventes }} />
                <div className="bg-sky-400" style={{ flexGrow: s.recurrents }} />
                <div className="bg-amber-400" style={{ flexGrow: s.alveo }} />
              </div>
              <span className="text-[10px] text-gray-500">{dateC(s.debut)}</span>
            </div>
          ))}
        </div>
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[560px] text-[13px]">
            <thead><tr className="text-left text-[11px] uppercase tracking-wide text-gray-400">
              <th className="pb-2 font-medium">Semaine</th><th className="pb-2 text-right font-medium">Nouvelles ventes</th><th className="pb-2 text-right font-medium">Récurrents</th><th className="pb-2 text-right font-medium">Alveo</th><th className="pb-2 text-right font-medium">Total</th>
            </tr></thead>
            <tbody className="divide-y divide-gray-100">
              {p.semaines.map(s => (
                <tr key={s.debut}>
                  <td className="py-2 text-gray-700">{dateC(s.debut)} – {dateC(s.fin)}{s.source === 'agenda' && <span className="ml-2 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] text-violet-700">d&apos;après l&apos;agenda</span>}</td>
                  <td className="py-2 text-right tabular-nums">{argent(s.ventes)}</td>
                  <td className="py-2 text-right tabular-nums" title={`${argent(s.recurrentsPrevus)} prévus dans les plans · ${argent(s.recurrentsFuturs)} des ventes à venir`}>{argent(s.recurrents)}</td>
                  <td className="py-2 text-right tabular-nums">{s.alveo ? argent(s.alveo) : '—'}</td>
                  <td className="py-2 text-right font-semibold tabular-nums text-gray-900">{argent(s.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Hypothèses */}
      <section className={cn(carte, 'p-6')}>
        <h2 className="mb-3 flex items-center gap-2 text-[15px] font-semibold text-gray-900"><Info className="h-4 w-4 text-gray-400" /> Comment c&apos;est calculé</h2>
        <ul className="space-y-1.5 text-[13px] text-gray-600">
          <li><b className="font-medium text-gray-900">Récurrents déjà prévus :</b> les versements des plans de paiement × {pct(h.recouvrement)}, la part des versements réellement reçus ces derniers mois.</li>
          <li><b className="font-medium text-gray-900">Récurrents des ventes à venir :</b> chaque nouvelle vente laisse en moyenne {argent(h.resteParVente)} à payer, compté en 2 versements environ 4 et 8 semaines plus tard.</li>
          <li><b className="font-medium text-gray-900">Nouvelles ventes, semaine 1 :</b> {h.rdvAgenda === 0 ? 'aucun RDV à l\'agenda pour l\'instant, on prend la moyenne. Sinon : ' : ''}{h.rdvAgenda} RDV à l&apos;agenda des 7 prochains jours × {pct(h.show)} de show × {pct(h.closing)} de closing × {argent(h.cashParVente)} encaissés par vente en moyenne.</li>
          <li><b className="font-medium text-gray-900">Nouvelles ventes, semaines suivantes :</b> {argent(h.ventesSemaine)} par semaine, la moyenne des 8 dernières semaines.</li>
          <li><b className="font-medium text-gray-900">Alveo :</b> {argent(h.alveoMensuel)} vers le 7 de chaque mois, la moyenne des 3 derniers dépôts.</li>
          {p.enRetard.n > 0 && <li><b className="font-medium text-gray-900">Pas compté :</b> {p.enRetard.n} versements en retard ({argent(p.enRetard.montant)}). S&apos;ils rentrent, c&apos;est en plus.</li>}
        </ul>
      </section>
    </div>
  )
}
