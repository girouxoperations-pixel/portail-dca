'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Handshake } from 'lucide-react'
import { cn } from '@/lib/utils'
import { cocherEngagement } from '@/app/(portal)/un-a-un/actions'

/** Les engagements pris au dernier 1:1, que la fille coche au fur et à mesure. */
export default function MesEngagements({ id, semaine, liste }: { id: string; semaine: string; liste: { texte: string; fait: boolean }[] }) {
  const router = useRouter()
  const [enCours, demarrer] = useTransition()
  const date = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(semaine + 'T00:00:00Z'))
  return (
    <div>
      <p className="mb-3 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-gray-400"><Handshake size={14} /> Mes engagements · 1:1 du {date}</p>
      <ul className="space-y-2">
        {liste.map((e, i) => (
          <li key={i}>
            <button disabled={enCours} onClick={() => demarrer(async () => { await cocherEngagement(id, i, !e.fait); router.refresh() })}
              className="flex w-full items-center gap-3 rounded-[14px] bg-gray-50 px-4 py-3 text-left hover:bg-gray-100">
              <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full ring-1', e.fait ? 'bg-[#34c759] ring-[#34c759]' : 'ring-gray-300')}>{e.fait && <Check size={13} className="text-white" />}</span>
              <span className={cn('text-[14px]', e.fait ? 'text-gray-500 line-through' : 'text-gray-900')}>{e.texte}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
