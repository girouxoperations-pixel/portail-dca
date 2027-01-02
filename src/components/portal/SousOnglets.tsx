'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { ESPACES, liensDe, estGestion, actif } from '@/lib/navigation'

/** Sous-onglets de l'espace courant (gestion seulement) : toutes les pages d'un même sujet au même endroit. */
export default function SousOnglets({ roles, badges = {} }: { roles: string[]; badges?: Record<string, number> }) {
  const pathname = usePathname()
  if (!estGestion(roles)) return null
  const liens = liensDe(roles)
  const espace = ESPACES.find(e => e.hrefs.some(h => actif(pathname, h)))
  if (!espace) return null
  const onglets = espace.hrefs.map(h => liens.find(l => l.href === h)).filter((l): l is NonNullable<typeof l> => !!l)
  if (onglets.length < 2) return null
  return (
    <div className="sticky top-14 lg:top-0 z-30 border-b border-black/[0.05]"
      style={{ background: 'rgba(245,245,247,0.85)', backdropFilter: 'saturate(180%) blur(20px)', WebkitBackdropFilter: 'saturate(180%) blur(20px)' }}>
      <div className="mx-auto flex max-w-7xl items-center gap-4 overflow-x-auto px-6 py-3" style={{ scrollbarWidth: 'none' }}>
        <p className="shrink-0 text-[15px] font-semibold text-gray-900">{espace.titre}</p>
        <div className="flex shrink-0 rounded-full bg-black/[0.05] p-1">
          {onglets.map(o => {
            const on = actif(pathname, o.href)
            return (
              <Link key={o.href} href={o.href}
                className={cn('flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors', on ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900')}>
                {o.label}
                {badges[o.href] ? <span className="min-w-[18px] rounded-full bg-red-500 px-1.5 text-center text-[11px] font-semibold leading-[18px] text-white">{badges[o.href]}</span> : null}
              </Link>
            )
          })}
        </div>
      </div>
    </div>
  )
}
