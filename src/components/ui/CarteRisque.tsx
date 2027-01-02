// Carte « Suivi » sur le profil d'une cliente : son niveau de risque (À appeler / À surveiller / Léger / Tout va bien) et pourquoi.
import Link from 'next/link'
import { cn } from '@/lib/utils'
import TextoPret from '@/components/ui/TextoPret'
import { NOM_NIVEAU, PASTILLE_NIVEAU, type RisqueCliente } from '@/lib/risque'

const FOND = { rouge: 'bg-[#fff5f4] ring-[#ff3b30]/15', orange: 'bg-[#fff8ef] ring-[#ff9500]/20', jaune: 'bg-[#fffbea] ring-[#ffcc00]/30', ok: 'bg-[#f2fbf4] ring-[#34c759]/20' } as const
const quand = (s: string) => {
  const j = Math.floor((Date.now() - new Date(s).getTime()) / 86_400_000)
  return j <= 0 ? "aujourd'hui" : j === 1 ? 'hier' : `il y a ${j} jours`
}

export default function CarteRisque({ risque }: { risque: RisqueCliente | null | undefined }) {
  if (!risque) return null
  return (
    <section className={cn('rounded-[20px] p-5 ring-1', FOND[risque.niveau])}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-[17px] font-semibold text-gray-900">
          <span className={cn('h-2.5 w-2.5 rounded-full', PASTILLE_NIVEAU[risque.niveau])} />{NOM_NIVEAU[risque.niveau]}
        </p>
        <p className="text-[12.5px] text-gray-500">
          Jour {risque.jour} sur 92 · {risque.derniereConnexion ? `vue sur Circle ${quand(risque.derniereConnexion)}` : 'jamais vue sur Circle'}
        </p>
      </div>
      {risque.raisons.length ? (
        <ul className="mt-2 space-y-1">
          {risque.raisons.map((r, i) => (
            <li key={i} className="flex items-start gap-2 text-[13.5px] text-gray-700">
              <span className={cn('mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full', PASTILLE_NIVEAU[r.niveau])} />{r.texte}
            </li>
          ))}
        </ul>
      ) : <p className="mt-1 text-[13.5px] text-gray-600">Aucun signal : elle se connecte, participe et avance dans ses étapes.</p>}
      {risque.niveau !== 'ok' && (
        <div className="mt-3"><TextoPret raison={risque.raisons[0]?.texte} nomCliente={risque.nom} nomCsm={risque.csmNom} contactId={risque.contactGhl ?? null} telephone={risque.telephone ?? null} /></div>
      )}
      {risque.niveau !== 'ok' && <Link href="/a-risque" className="mt-3 inline-block text-[12.5px] font-medium text-violet-700 hover:underline">Voir toutes les clientes à risque</Link>}
    </section>
  )
}
