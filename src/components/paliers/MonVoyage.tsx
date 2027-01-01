// Ce qu'une closer ou une setter voit en premier en se connectant : son voyage, puis ses Clubs.
// Ses propres chiffres seulement.
import { Plane, Trophy } from 'lucide-react'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import { chargerVoyage } from '@/lib/voyage'
import { chargerPaliers } from '@/lib/paliers'
import type { RoleVente } from '@/lib/objectifs'
import type { EtatVoyage } from '@/lib/voyageCommun'
import { nomPalier, type ProgresMembre } from '@/lib/paliersCommun'

const argent = (n: number) => `${Math.round(n).toLocaleString('fr-CA')} $`
const moisAn = (s: string) => new Intl.DateTimeFormat('fr-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))

export default async function MonVoyage({ userId, nom, role }: { userId: string; nom: string; role: RoleVente }) {
  const db = createAdminClient()
  const membre = { id: userId, nom, role }
  let donnees: { v: EtatVoyage; p: ProgresMembre }
  try {
    const auj = todayQC()
    const [v, { progres }] = await Promise.all([chargerVoyage(db, [membre], auj, userId), chargerPaliers(db, [membre], auj)])
    donnees = { v, p: progres[0] }
  } catch (e) {
    console.error('MonVoyage', e)       // la page de la vendeuse doit s'afficher même si cette carte échoue
    return null
  }
  return <CarteMonVoyage {...donnees} />
}

export function CarteMonVoyage({ v, p }: { v: EtatVoyage; p: ProgresMembre }) {
  const m = v.membres[0]
  const c = v.config
  const clubs = p.club.filter(x => x.atteintLe).reverse()
  const mot = m.statut === 'avance' ? 'Tu es en avance' : m.statut === 'rythme' ? 'Tu es dans le rythme' : m.statut === 'retard' ? `${argent(-m.ecart)} à rattraper` : null
  return (
    <div className="mx-auto max-w-6xl px-6 pt-6">
      <section className="overflow-hidden rounded-[28px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_30px_rgba(0,0,0,0.06)]">
        <div className="bg-violet-600 px-6 py-7 text-white sm:px-10 sm:py-9">
          <p className="flex flex-wrap items-center gap-x-2.5 text-[16px] font-medium"><Plane className="h-5 w-5" /> {c.nom}, {c.quand.toLowerCase()} <span className="text-violet-100">{c.recompense}</span></p>
          {m.statut === 'qualifiee' ? (
            <h2 className="mt-3 text-[38px] font-semibold leading-[1.05] sm:text-[60px]">Tu pars en voyage.</h2>
          ) : m.objectif === null ? (
            <>
              <h2 className="mt-3 text-[38px] font-semibold leading-[1.05] tabular-nums sm:text-[60px]">{argent(m.cash)}</h2>
              <p className="mt-2 text-[16px] text-violet-100">collectés en {c.debut.slice(0, 4)}. Ton objectif personnel est à confirmer.</p>
            </>
          ) : m.statut === 'non_atteint' ? (
            <h2 className="mt-3 text-[32px] font-semibold leading-tight tabular-nums sm:text-[44px]">{argent(m.cash)} sur {argent(m.objectif)}</h2>
          ) : (
            <>
              <h2 className="mt-3 text-[42px] font-semibold leading-none tracking-tight tabular-nums sm:text-[68px]">{argent(m.reste)}</h2>
              <p className="mt-2 text-[17px] text-violet-100">avant de gagner ta place</p>
            </>
          )}
          {m.objectif !== null && (
            <>
              <div className="relative mt-6 h-4 rounded-full bg-white/20" role="progressbar" aria-label="Ta progression vers le voyage" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(m.part * 100)}>
                <div className="h-full rounded-full bg-white" style={{ width: `${m.part * 100}%`, minWidth: m.cash > 0 ? 16 : 0 }} />
              </div>
              <div className="mt-3 flex flex-wrap justify-between gap-x-6 gap-y-1 text-[15px] tabular-nums">
                <span><b className="font-semibold">{argent(m.cash)}</b> <span className="text-violet-100">sur {argent(m.objectif)}</span></span>
                {m.statut !== 'qualifiee' && m.statut !== 'non_atteint' && <span className="text-violet-100">{mot && <>{mot}. </>}Vise <b className="font-semibold text-white">{argent(m.parMois)} par mois</b> jusqu&apos;au 31 octobre</span>}
              </div>
            </>
          )}
        </div>
        <div className="px-6 py-6 sm:px-10">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h3 className="text-[19px] font-semibold text-gray-900">Tes Clubs</h3>
            {p.prochainPalier && <p className="text-[14px] tabular-nums text-gray-600">Encore <b className="font-semibold text-gray-900">{argent(p.prochainPalier.reste)}</b> pour le Club {nomPalier(p.prochainPalier.palier)}</p>}
          </div>
          {clubs.length > 0 ? (
            <ul className="mt-4 flex flex-wrap gap-3">
              {clubs.map(x => (
                <li key={x.palier} className="flex items-center gap-3 rounded-[18px] bg-amber-50 py-3 pl-3 pr-5">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-amber-400 text-amber-950"><Trophy className="h-5 w-5" /></span>
                  <span>
                    <span className="block text-[18px] font-semibold leading-tight text-gray-900">Club {nomPalier(x.palier)}</span>
                    <span className="block text-[13px] text-amber-900">{moisAn(x.atteintLe!)}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-[14px] text-gray-600">Ton premier Club arrive à 100 000 $ de cash collecté.</p>}
        </div>
      </section>
    </div>
  )
}
