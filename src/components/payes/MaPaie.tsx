'use client'

// « Ma paie » : le relevé de la membre pour une période, en lecture seule.
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Lock } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { PersonnePaie } from '@/lib/paie'
import RelevePaie from './RelevePaie'

type Periode = { label: string; start: string; end: string }
const carte = 'rounded-[22px] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_4px_20px_rgba(0,0,0,0.04)]'
const titrePeriode = (a: string, b: string) => {
  const f = (s: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-CA', { ...o, timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
  if (a.slice(0, 7) === b.slice(0, 7)) return `${f(a, { day: 'numeric' })} – ${f(b, { day: 'numeric', month: 'long', year: 'numeric' })}`
  return `${f(a, { day: 'numeric', month: 'long' })} – ${f(b, { day: 'numeric', month: 'long', year: 'numeric' })}`
}

export default function MaPaie({ p, periode, periodes, payee }: { p: PersonnePaie | null; periode: Periode; periodes: Periode[]; payee: boolean }) {
  const i = periodes.findIndex(x => x.label === periode.label)
  const lien = (x?: Periode) => (x ? `/payes?p=${encodeURIComponent(x.label)}` : '#')
  const enCoursPeriode = new Date().toISOString().slice(0, 10) <= periode.end

  return (
    <div className="mx-auto max-w-3xl px-5 pt-8 sm:px-8 sm:pt-12">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-gray-500">Ma paie</p>
          <h1 className="text-[28px] font-semibold tracking-tight text-gray-900">{titrePeriode(periode.start, periode.end)}</h1>
          <p className="mt-0.5 text-[13px] text-gray-500">{payee ? 'Payée' : enCoursPeriode ? 'Période en cours : le total va bouger jusqu\'à la fin de la période' : 'En préparation'}</p>
        </div>
        <div className="flex items-center gap-1.5">
          {i < periodes.length - 1 && <Link href={lien(periodes[i + 1])} className="rounded-full bg-white p-2 shadow-sm ring-1 ring-black/[0.06]" aria-label="Paie précédente"><ChevronLeft className="h-4 w-4" /></Link>}
          {i > 0 && <Link href={lien(periodes[i - 1])} className="rounded-full bg-white p-2 shadow-sm ring-1 ring-black/[0.06]" aria-label="Paie suivante"><ChevronRight className="h-4 w-4" /></Link>}
        </div>
      </div>
      <section className={cn(carte, 'p-6 sm:p-8')}>
        {p ? <RelevePaie p={p} periode={titrePeriode(periode.start, periode.end)} pourMembre /> : <p className="py-10 text-center text-[14px] text-gray-500">Rien dans cette paie pour l&apos;instant.</p>}
        {p && !payee && <p className="mt-8 border-t border-gray-100 pt-5 text-[13px] text-gray-500">{enCoursPeriode ? 'Ta paie se met à jour au fil de la période.' : 'Ta paie est en vérification par la gestion avant d\'être versée.'} Une question sur une ligne ? Écris à Jacinthe.</p>}
        {payee && <p className="mt-8 flex items-center gap-1.5 border-t border-gray-100 pt-5 text-[13px] text-gray-500"><Lock className="h-3.5 w-3.5" /> Cette paie a été versée.</p>}
      </section>
    </div>
  )
}
