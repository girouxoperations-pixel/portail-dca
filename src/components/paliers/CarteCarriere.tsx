// Carte « Ma carrière » : niveau actuel, ce qu'il manque pour le prochain, et l'échelle du Club (100 k → 5 M).
import { Check, Lock, Crown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { nomPalier, type ProgresMembre, type Critere } from '@/lib/paliersCommun'

const argent = (n: number) => `${Math.round(n).toLocaleString('fr-CA')} $`
const dateC = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
const carte = 'rounded-[22px] bg-white p-6 sm:p-8 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const NIVEAUX = ['Recrue', 'Confirmée', 'Senior', 'Leader']

const val = (c: Critere, x: number) => (c.format === 'argent' ? argent(x) : c.format === 'mois' ? `${x} mois` : `${x}`)

export function LigneCritere({ c }: { c: Critere }) {
  const p = c.requis ? Math.min(1, c.actuel / c.requis) : 1
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
        <span className={cn('flex items-center gap-1.5', c.ok ? 'text-gray-900' : 'text-gray-600')}>
          {c.ok ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <span className="h-3.5 w-3.5 rounded-full ring-1 ring-gray-300" />}
          {c.label}
        </span>
        <span className="tabular-nums text-gray-500"><b className="font-semibold text-gray-900">{val(c, c.actuel)}</b> / {val(c, c.requis)}</span>
      </div>
      <div className="mt-1.5 h-1.5 rounded-full bg-gray-100"><div className={cn('h-1.5 rounded-full', c.ok ? 'bg-emerald-500' : 'bg-violet-500')} style={{ width: `${p * 100}%` }} /></div>
      {c.note && <p className="mt-1 text-[11.5px] text-gray-400">{c.note}</p>}
    </div>
  )
}

export default function CarteCarriere({ p, toi = true }: { p: ProgresMembre; toi?: boolean }) {
  const prochainP = p.prochainPalier
  return (
    <section className={carte}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">{toi ? 'Ma carrière' : 'Sa carrière'}</h2>
          <p className="text-[13px] text-gray-500">{p.debut ? `Dans l'équipe depuis le ${dateC(p.debut)} · ${p.anciennete} mois` : 'Pas encore d\'activité'}</p>
        </div>
        <div className="text-right">
          <div className="inline-block rounded-full bg-violet-50 px-3.5 py-1.5 text-[13px] font-semibold text-violet-700">{p.niveau.nom} {p.annee}</div>
          {p.niveauAnPasse && <p className="mt-1 text-[11.5px] text-gray-400">{p.annee - 1} : {p.niveauAnPasse.nom}</p>}
        </div>
      </div>

      <p className="mt-4 text-[12.5px] text-gray-500">{toi ? 'Ton' : 'Son'} niveau se regagne chaque année : le cash et les objectifs comptent du 1er janvier au 31 décembre. En {p.annee} : <b className="font-semibold text-gray-900">{argent(p.cashAnnee)}</b> générés jusqu&apos;ici.</p>

      {/* Échelle des niveaux */}
      <div className="mt-6 grid grid-cols-4 gap-2">
        {NIVEAUX.map((n, i) => {
          const fait = i + 1 <= p.niveau.niveau
          return (
            <div key={n} className="text-center">
              <div className={cn('h-2 rounded-full', fait ? 'bg-violet-600' : i + 1 === p.prochain?.niveau ? 'bg-violet-200' : 'bg-gray-100')} />
              <p className={cn('mt-1.5 text-[12px]', fait ? 'font-semibold text-gray-900' : 'text-gray-400')}>{n}</p>
            </div>
          )
        })}
      </div>

      {p.prochain && (
        <div className="mt-6 rounded-[16px] bg-gray-50 p-5">
          <p className="text-[14px] font-semibold text-gray-900">
            {p.prochain.eligible
              ? p.prochain.nomination ? `${toi ? 'Tu es éligible' : 'Éligible'} à la nomination ${p.prochain.nom}` : `Prochain niveau : ${p.prochain.nom} ✓`
              : `Pour devenir ${p.prochain.nom}`}
          </p>
          {p.prochain.nomination && <p className="mt-0.5 text-[12.5px] text-gray-500">Le niveau Leader est accordé par les fondatrices quand ces critères sont atteints.</p>}
          <div className="mt-4 space-y-3.5">{p.prochain.criteres.map(c => <LigneCritere key={c.label} c={c} />)}</div>
        </div>
      )}
      {!p.prochain && <p className="mt-6 flex items-center gap-2 text-[14px] font-medium text-violet-700"><Crown className="h-4 w-4" /> Niveau le plus haut atteint.</p>}

      {/* Club du cash généré */}
      <div className="mt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[16px] font-semibold text-gray-900">Club She Closes</h3>
          <p className="text-[13px] text-gray-500"><b className="font-semibold text-gray-900">{argent(p.cumul)}</b> générés depuis {toi ? 'ton' : 'son'} arrivée</p>
        </div>
        {prochainP && (
          <div className="mt-3">
            <div className="h-2.5 rounded-full bg-gray-100"><div className="h-2.5 rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500" style={{ width: `${Math.max(2, prochainP.progres * 100)}%` }} /></div>
            <p className="mt-1.5 text-[12.5px] text-gray-500">Encore <b className="font-semibold text-gray-900">{argent(prochainP.reste)}</b> pour le Club {nomPalier(prochainP.palier)}</p>
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          {p.club.map(c => (
            <div key={c.palier} title={c.atteintLe ? `Atteint le ${dateC(c.atteintLe)}${c.remis ? ` · trophée remis le ${dateC(c.remis.remis_le)}` : ''}` : 'Pas encore atteint'}
              className={cn('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium',
                c.atteintLe ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200' : 'bg-gray-50 text-gray-400')}>
              {c.atteintLe ? '🏆' : <Lock className="h-3 w-3" />} {nomPalier(c.palier)}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
