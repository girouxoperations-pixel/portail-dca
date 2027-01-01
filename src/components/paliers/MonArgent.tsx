// « Mon argent », juste sous le voyage : ce qu'elle a gagné ce mois-ci et ce qu'elle a investi, contre ses objectifs.
import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC } from '@/lib/dates'
import { fenetre, cibleDe, chargerDonnees, reelDe, type ObjectifRow, type RoleVente } from '@/lib/objectifs'

const argent = (n: number) => `${Math.round(n).toLocaleString('fr-CA')} $`

export interface Argent { mois: string; paie: number; objectifPaie: number | null; investiMois: number; investiAn: number; mensuel: number | null }

export default async function MonArgent({ userId, nom, role }: { userId: string; nom: string; role: RoleVente }) {
  let a: Argent
  try {
    const db = createAdminClient()
    const auj = todayQC()
    const f = fenetre('mois', auj, auj)
    const an = auj.slice(0, 4)
    const [donnees, { data: obj, error: e1 }, { data: plan, error: e2 }, { data: inv, error: e3 }] = await Promise.all([
      chargerDonnees(db, f.debut, f.fin, [userId]),
      db.from('objectifs_vente').select('user_id, periode, debut, cash, ventes, rdv, paie, confirmations').eq('user_id', userId).lte('debut', f.fin),
      db.from('plans_investissement').select('mensuel').eq('user_id', userId).maybeSingle(),
      db.from('investissements_reels').select('date, montant').eq('user_id', userId).gte('date', `${an}-01-01`),
    ])
    const erreur = e1 ?? e2 ?? e3
    if (erreur) throw new Error(erreur.message)
    const somme = (l: { montant: number | null }[]) => l.reduce((t, x) => t + Number(x.montant ?? 0), 0)
    a = {
      mois: new Intl.DateTimeFormat('fr-CA', { month: 'long', timeZone: 'UTC' }).format(new Date(f.debut + 'T00:00:00Z')),
      paie: reelDe(donnees, f, { id: userId, nom, role }, auj).paie,
      objectifPaie: cibleDe(f, (obj ?? []) as ObjectifRow[]).cible.paie || null,
      investiMois: somme((inv ?? []).filter(x => x.date >= f.debut && x.date <= f.fin)), investiAn: somme(inv ?? []),
      mensuel: plan ? Number(plan.mensuel) || null : null,
    }
  } catch (e) {
    console.error('MonArgent', e)
    return null
  }
  return <CarteMonArgent a={a} />
}

function Mesure({ titre, reel, cible, sans, couleur }: { titre: string; reel: number; cible: number | null; sans: string; couleur: string }) {
  const part = cible ? Math.min(1, Math.max(0, reel / cible)) : 0
  return (
    <div>
      <p className="text-[14px] font-medium text-gray-600">{titre}</p>
      <p className="mt-1 text-[32px] font-semibold leading-tight tracking-tight tabular-nums text-gray-900 sm:text-[38px]">{argent(reel)}</p>
      {cible ? (
        <>
          <div className="mt-3 h-3 rounded-full bg-gray-100"><div className={`h-full rounded-full ${couleur}`} style={{ width: `${part * 100}%` }} /></div>
          <p className="mt-2 text-[14px] tabular-nums text-gray-600">{reel >= cible ? <b className="font-semibold text-emerald-700">Objectif de {argent(cible)} atteint</b> : <>Encore <b className="font-semibold text-gray-900">{argent(cible - reel)}</b> pour ton objectif de {argent(cible)}</>}</p>
        </>
      ) : <p className="mt-2 text-[14px] text-gray-600">{sans}</p>}
    </div>
  )
}

export function CarteMonArgent({ a }: { a: Argent }) {
  return (
    <div className="mx-auto max-w-6xl px-6 pt-5">
      <section className="rounded-[28px] bg-white px-6 py-7 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_30px_rgba(0,0,0,0.06)] sm:px-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[22px] font-semibold text-gray-900">Ton argent</h2>
          <Link href="#investissement" className="rounded-full bg-gray-900 px-4 py-2 text-[13.5px] font-medium text-white hover:bg-gray-800">{a.mensuel ? 'Ajouter un investissement' : 'Créer mon plan d’investissement'}</Link>
        </div>
        <div className="mt-5 grid gap-8 sm:grid-cols-2 sm:gap-12">
          <Mesure titre={`Gagné en ${a.mois}`} reel={a.paie} cible={a.objectifPaie} couleur="bg-violet-600" sans="Ton objectif de paie n’est pas encore fixé." />
          <div>
            <Mesure titre={`Investi en ${a.mois}`} reel={a.investiMois} cible={a.mensuel} couleur="bg-emerald-600" sans="Choisis combien tu veux investir chaque mois." />
            {a.investiAn > 0 && <p className="mt-1 text-[13px] tabular-nums text-gray-500">{argent(a.investiAn)} investis depuis janvier</p>}
          </div>
        </div>
      </section>
    </div>
  )
}
