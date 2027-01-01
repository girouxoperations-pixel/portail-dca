'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { choisirMonObjectifMois } from '@/app/(portal)/objectifs/actions'

export interface MoisChoix { debut: string; nom: string; cash: number | null; paie: number | null }

const argent = (n: number) => `${Math.round(n).toLocaleString('fr-CA')} $`
const de = (mois: string) => (/^[ao]/.test(mois) ? `d’${mois}` : `de ${mois}`)
const lire = (s: string) => Number(s.replace(/[\s\u00a0\u202f$]/g, '').replace(',', '.'))

function Formulaire({ m, voyageParMois, fermer }: { m: MoisChoix; voyageParMois: number | null; fermer?: () => void }) {
  const router = useRouter()
  const [cash, setCash] = useState(m.cash ? String(m.cash) : '')
  const [paie, setPaie] = useState(m.paie ? String(m.paie) : '')
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, demarrer] = useTransition()
  const enregistrer = (e: React.FormEvent) => {
    e.preventDefault()
    setErreur(null)
    demarrer(async () => {
      try {
        const r = await choisirMonObjectifMois(m.debut, lire(cash), paie.trim() ? lire(paie) : 0)
        if (r.erreur) { setErreur(r.erreur); return }
        window.dispatchEvent(new Event('objectifs-maj'))
        router.refresh()
        fermer?.()
      } catch { setErreur('L’objectif n’a pas été enregistré. Réessaie.') }
    })
  }
  const champ = 'mt-1.5 w-full rounded-xl border border-gray-300 bg-white px-4 py-3 text-[20px] font-semibold tabular-nums text-gray-900 outline-none focus:border-violet-600 focus:ring-2 focus:ring-violet-200'
  return (
    <form onSubmit={enregistrer} className="mt-5">
      <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="text-[14px] font-medium text-gray-600">Cash collecté ($)
          <input inputMode="decimal" required value={cash} onChange={e => setCash(e.target.value)} className={champ} />
        </label>
        <label className="text-[14px] font-medium text-gray-600">Ta paie ($)
          <input inputMode="decimal" value={paie} onChange={e => setPaie(e.target.value)} className={champ} />
        </label>
        <div className="flex gap-2">
          <button type="submit" disabled={enCours} className="rounded-full bg-violet-600 px-6 py-3.5 text-[15px] font-medium text-white hover:bg-violet-700 disabled:opacity-60">{enCours ? 'Enregistrement…' : 'Enregistrer'}</button>
          {fermer && <button type="button" onClick={fermer} className="rounded-full px-4 py-3.5 text-[15px] font-medium text-gray-600 hover:bg-gray-100">Annuler</button>}
        </div>
      </div>
      {erreur && <p role="alert" className="mt-3 text-[14px] font-medium text-red-700">{erreur}</p>}
      {voyageParMois ? <p className="mt-3 text-[14px] tabular-nums text-gray-600">Repère : environ {argent(voyageParMois)} par mois t’amènent au voyage.</p> : null}
    </form>
  )
}

export default function CarteMonMois({ courant, prochain, reel, voyageParMois, lecture }: {
  courant: MoisChoix; prochain: MoisChoix | null; reel: number; voyageParMois: number | null; lecture: boolean
}) {
  const [ouvert, setOuvert] = useState<string | null>(null)
  const part = courant.cash ? Math.min(1, Math.max(0, reel / courant.cash)) : 0
  const bouton = 'rounded-full bg-gray-100 px-4 py-2 text-[13.5px] font-medium text-gray-900 hover:bg-gray-200'
  return (
    <div id="objectif-mois" className="mx-auto max-w-6xl px-6 pt-5">
      <section className="rounded-[28px] bg-white px-6 py-7 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_30px_rgba(0,0,0,0.06)] sm:px-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[22px] font-semibold text-gray-900">{lecture ? `Son objectif ${de(courant.nom)}` : courant.cash === null ? `Choisis ton objectif ${de(courant.nom)}` : `Ton objectif ${de(courant.nom)}`}</h2>
          {courant.cash !== null && !lecture && ouvert !== courant.debut && <button type="button" onClick={() => setOuvert(courant.debut)} className={bouton}>Modifier</button>}
        </div>

        {courant.cash === null
          ? lecture ? <p className="mt-3 text-[15px] text-gray-600">Elle n’a pas encore choisi son objectif du mois.</p> : <Formulaire m={courant} voyageParMois={voyageParMois} />
          : ouvert === courant.debut
            ? <Formulaire m={courant} voyageParMois={voyageParMois} fermer={() => setOuvert(null)} />
            : (
              <>
                <p className="mt-3 text-[32px] font-semibold leading-tight tracking-tight tabular-nums text-gray-900 sm:text-[38px]">{argent(reel)} <span className="text-[20px] font-medium text-gray-500">/ {argent(courant.cash)}</span></p>
                <div className="mt-3 h-3 rounded-full bg-gray-100"><div className={`h-full rounded-full ${part >= 1 ? 'bg-emerald-600' : 'bg-violet-600'}`} style={{ width: `${part * 100}%` }} /></div>
                <p className="mt-2 text-[14px] tabular-nums text-gray-600">{part >= 1 ? <b className="font-semibold text-emerald-700">Objectif atteint</b> : <>Encore <b className="font-semibold text-gray-900">{argent(courant.cash - reel)}</b> à collecter</>}</p>
              </>
            )}

        {prochain && (
          <div className="mt-6 border-t border-black/[0.06] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[15px] text-gray-700">{prochain.cash === null ? `Objectif ${de(prochain.nom)} à choisir` : <>Objectif {de(prochain.nom)} : <b className="font-semibold text-gray-900">{argent(prochain.cash)}</b></>}</p>
              {!lecture && ouvert !== prochain.debut && <button type="button" onClick={() => setOuvert(prochain.debut)} className={bouton}>{prochain.cash === null ? 'Choisir' : 'Modifier'}</button>}
            </div>
            {ouvert === prochain.debut && <Formulaire m={prochain} voyageParMois={voyageParMois} fermer={() => setOuvert(null)} />}
          </div>
        )}
      </section>
    </div>
  )
}
