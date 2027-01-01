// Carte « Club She Closes » : l'échelle du cash généré (100 k → 5 M) et le prochain Club.
import { Lock } from 'lucide-react'
import { cn } from '@/lib/utils'
import { nomPalier, type ProgresMembre } from '@/lib/paliersCommun'

const argent = (n: number) => `${Math.round(n).toLocaleString('fr-CA')} $`
const dateC = (s: string) => new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
const carte = 'rounded-[22px] bg-white p-6 sm:p-8 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'

export default function CarteClub({ p }: { p: ProgresMembre }) {
  const prochainP = p.prochainPalier
  return (
    <section className={carte}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-[22px] font-semibold tracking-tight text-gray-900">Club She Closes</h2>
        <p className="text-[13px] text-gray-500"><b className="font-semibold text-gray-900">{argent(p.cumul)}</b> générés depuis le 1er janvier 2027</p>
      </div>
      <p className="text-[13px] text-gray-500">{p.debut ? `Dans l'équipe depuis le ${dateC(p.debut)} · ${p.anciennete} mois` : 'Pas encore d\'activité'}</p>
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
    </section>
  )
}
