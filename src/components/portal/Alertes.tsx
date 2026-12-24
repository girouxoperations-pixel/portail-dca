'use client'

// Cloche d'alertes : ce qui demande une action, avec un bouton qui y mène. Se met à jour toutes les 5 minutes.
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Bell, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { mesAlertes, masquerAlerte } from '@/app/(portal)/alertes/actions'
import type { Alerte } from '@/lib/alertes'

const POINT: Record<Alerte['ton'], string> = { rouge: 'bg-rose-500', orange: 'bg-amber-500', violet: 'bg-violet-500', vert: 'bg-emerald-500' }

export default function Alertes({ compact }: { compact?: boolean }) {
  const [liste, setListe] = useState<Alerte[] | null>(null)
  const [ouvert, setOuvert] = useState(false)
  const pathname = usePathname()
  const charger = useCallback(() => { mesAlertes().then(setListe).catch(() => setListe([])) }, [])
  useEffect(() => { charger(); const t = setInterval(charger, 5 * 60 * 1000); return () => clearInterval(t) }, [charger])
  useEffect(() => { setOuvert(false); charger() }, [pathname, charger])
  const n = liste?.length ?? 0

  return (
    <>
      <button onClick={() => setOuvert(true)}
        className={cn('flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-[13.5px] transition', n ? 'bg-violet-50 text-violet-800 hover:bg-violet-100' : 'text-gray-500 hover:bg-black/[0.045]', compact && 'w-auto')}>
        <Bell size={15} /> <span className="flex-1 text-left">Alertes</span>
        {n > 0 && <span className="rounded-full bg-violet-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">{n}</span>}
      </button>
      {ouvert && (
        <div className="fixed inset-0 z-[90] flex justify-end bg-black/20 backdrop-blur-[2px]" onClick={() => setOuvert(false)}>
          <div className="flex h-full w-full max-w-[440px] flex-col bg-[#fbfbfd] shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-gray-200/70 px-5 py-4">
              <h2 className="text-[18px] font-semibold tracking-tight text-gray-900">Alertes</h2>
              <button onClick={() => setOuvert(false)} className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100" aria-label="Fermer"><X className="h-4 w-4" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {liste === null && <p className="py-10 text-center text-[13px] text-gray-400">Chargement…</p>}
              {liste?.length === 0 && (
                <div className="py-16 text-center">
                  <p className="text-[15px] font-medium text-gray-900">Rien à signaler</p>
                  <p className="mt-1 text-[13px] text-gray-500">Les alertes apparaissent ici dès qu&apos;une action est à faire.</p>
                </div>
              )}
              <div className="space-y-2.5">
                {liste?.map(a => (
                  <div key={a.cle} className="rounded-[16px] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_2px_12px_rgba(0,0,0,0.04)]">
                    <div className="flex items-start gap-2.5">
                      <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', POINT[a.ton])} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[14px] font-semibold text-gray-900">{a.titre}</p>
                        <p className="mt-0.5 text-[12.5px] text-gray-500">{a.detail}</p>
                        <div className="mt-3 flex items-center gap-2">
                          <Link href={a.lien} onClick={() => setOuvert(false)} className="rounded-full bg-gray-900 px-3.5 py-1.5 text-[12.5px] font-medium text-white">{a.action}</Link>
                          <button onClick={async () => { setListe(l => (l ?? []).filter(x => x.cle !== a.cle)); await masquerAlerte(a.cle) }} className="rounded-full px-3 py-1.5 text-[12.5px] font-medium text-gray-500 hover:bg-gray-100">Masquer</button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
