'use client'
// Barre toujours visible en haut de chaque page des closers et des setters : ses chiffres contre ses objectifs.
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import type { MesureBarre } from '@/lib/mesObjectifs'

const long = (n: number) => Math.round(n).toLocaleString('fr-CA')
const court = (n: number) => (Math.abs(n) >= 1000 ? `${(n / 1000).toLocaleString('fr-CA', { maximumFractionDigits: Math.abs(n) < 10_000 ? 1 : 0 })} k` : long(n))

export default function BarreObjectifs() {
  const pathname = usePathname()
  const [mesures, setMesures] = useState<MesureBarre[] | null>(null)

  useEffect(() => {
    let actif = true
    const charger = async () => {
      if (document.hidden) return
      try {
        const r = await fetch('/api/mes-objectifs')
        if (r.ok) { const d = await r.json(); if (actif) setMesures(d.mesures) }
      } catch { /* on garde les derniers chiffres connus */ }
    }
    charger()
    const t = setInterval(charger, 60_000)
    document.addEventListener('visibilitychange', charger)
    window.addEventListener('objectifs-maj', charger)
    return () => { actif = false; clearInterval(t); document.removeEventListener('visibilitychange', charger); window.removeEventListener('objectifs-maj', charger) }
  }, [pathname])

  return <BarreObjectifsVue mesures={mesures} />
}

export function BarreObjectifsVue({ mesures }: { mesures: MesureBarre[] | null }) {
  return (
    <Link href="/dashboard" aria-label="Mes objectifs : ouvrir Mon suivi"
      className="sticky top-14 z-30 block border-b border-black/[0.08] bg-white lg:top-0">
      <span className="mx-auto grid h-[66px] max-w-6xl grid-cols-4 items-center gap-3 px-4 sm:gap-8 sm:px-6">
        {(mesures ?? []).map(m => {
          const part = m.cible ? Math.min(1, Math.max(0, m.reel / m.cible)) : 0
          const ok = m.cible !== null && m.reel >= m.cible
          const s = m.unite === '$' ? ' $' : ''
          return (
            <span key={m.cle} className="min-w-0">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[11.5px] font-medium text-gray-600 sm:text-[13px]">{m.label}</span>
                {m.cible === null && m.cle === 'mois' && <span className="hidden shrink-0 text-[12.5px] font-semibold text-violet-700 sm:inline">À choisir</span>}
                {m.cible !== null && <span className={cn('hidden text-[12.5px] font-semibold tabular-nums sm:inline', ok ? 'text-emerald-700' : 'text-gray-600')}>{ok ? 'Atteint' : `${Math.floor(part * 100)} %`}</span>}
              </span>
              <span className="block truncate text-[12.5px] tabular-nums text-gray-500 sm:text-[14px]">
                <span className="hidden sm:inline"><b className="font-semibold text-gray-900">{long(m.reel)}{m.cible === null ? s : ''}</b>{m.cible !== null && ` / ${long(m.cible)}${s}`}{s ? '' : ` ${m.unite}`}</span>
                <span className="sm:hidden">{m.cible === null && m.cle === 'mois' ? <b className="font-semibold text-violet-700">À choisir</b> : <><b className="font-semibold text-gray-900">{court(m.reel)}</b>{m.cible !== null && `/${court(m.cible)}`}</>}</span>
              </span>
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-gray-100"><span className={cn('block h-full rounded-full', ok ? 'bg-emerald-600' : 'bg-violet-600')} style={{ width: `${part * 100}%` }} /></span>
            </span>
          )
        })}
      </span>
    </Link>
  )
}
