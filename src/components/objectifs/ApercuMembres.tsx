import Link from 'next/link'
import { Eye, X } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Admins : voir exactement le Mon suivi d'une fille (aperçu), ou revenir à la vue d'équipe. */
export default function ApercuMembres({ base, membres, actif }: { base: string; membres: { id: string; full_name: string | null }[]; actif?: string }) {
  const nom = membres.find(m => m.id === actif)?.full_name?.split(' ')[0]
  return (
    <div className={cn('mx-auto max-w-6xl px-6 pt-6', actif && 'pb-0')}>
      {actif ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] bg-gray-900 px-5 py-3 text-white">
          <p className="flex items-center gap-2 text-[14px]"><Eye size={16} /> Aperçu : tu vois exactement le Mon suivi de <span className="font-semibold">{nom}</span>. Les boutons d&apos;enregistrement ne s&apos;appliquent qu&apos;à elle.</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {membres.filter(m => m.id !== actif).map(m => (
              <Link key={m.id} href={`${base}?u=${m.id}`} className="rounded-full bg-white/10 px-3 py-1 text-[13px] hover:bg-white/20">{m.full_name?.split(' ')[0]}</Link>
            ))}
            <Link href={base} className="ml-1 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[13px] font-medium text-gray-900 hover:bg-gray-100"><X size={13} /> Vue d&apos;équipe</Link>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 flex items-center gap-1.5 text-[13px] text-gray-500"><Eye size={15} /> Voir le Mon suivi de :</span>
          {membres.map(m => (
            <Link key={m.id} href={`${base}?u=${m.id}`} className="rounded-full bg-white px-3 py-1 text-[13px] font-medium text-gray-700 ring-1 ring-black/[0.06] hover:bg-gray-100">{m.full_name?.split(' ')[0]}</Link>
          ))}
        </div>
      )}
    </div>
  )
}
