/**
 * Logique de périodes bi-hebdomadaires glissantes.
 * Toutes les périodes sont calculées depuis l'ancre PAYROLL_ANCHOR.
 * Chaque période dure 14 jours.
 */

import { MOIS_FR } from '@/lib/constants'
import { dateQC } from '@/lib/dates'

// Date de départ du premier cycle de paie
export const PAYROLL_ANCHOR = '2026-06-06'

function anchorDate() {
  return new Date(PAYROLL_ANCHOR + 'T00:00:00')
}

function formatRange(start: Date, end: Date): string {
  const sd = start.getDate()
  const ed = end.getDate()
  const sm = MOIS_FR[start.getMonth()]
  const em = MOIS_FR[end.getMonth()]
  const sy = start.getFullYear()
  const ey = end.getFullYear()

  if (sy === ey && start.getMonth() === end.getMonth()) {
    return `${sd}-${ed} ${sm} ${sy}`
  }
  if (sy === ey) {
    return `${sd} ${sm} – ${ed} ${em} ${sy}`
  }
  return `${sd} ${sm} ${sy} – ${ed} ${em} ${ey}`
}

function periodFor(dateStr: string) {
  const anchor = anchorDate()
  const d      = new Date(dateStr + 'T00:00:00')
  const days   = Math.floor((d.getTime() - anchor.getTime()) / 86400000)
  const idx    = Math.floor(days / 14)

  const start = new Date(anchor)
  start.setDate(start.getDate() + idx * 14)
  const end = new Date(start)
  end.setDate(end.getDate() + 13)

  return { idx, start, end, label: formatRange(start, end) }
}

export function periodLabel(entryDateStr: string): string {
  return periodFor(entryDateStr).label
}

export interface PeriodeItem {
  label: string
  month: number
  year:  number
  start: string
  end:   string
}

export function currentPeriode(now = dateQC()): PeriodeItem {
  const p = periodFor(now.toISOString().split('T')[0])
  return {
    label: p.label,
    month: p.start.getMonth() + 1,
    year:  p.start.getFullYear(),
    start: p.start.toISOString().split('T')[0],
    end:   p.end.toISOString().split('T')[0],
  }
}

export function genPeriodes(now = dateQC(), count = 10): PeriodeItem[] {
  const anchor  = anchorDate()
  const current = periodFor(now.toISOString().split('T')[0])
  const list: PeriodeItem[] = []

  for (let i = current.idx + 5; i >= current.idx - (count - 2); i--) {
    const start = new Date(anchor)
    start.setDate(start.getDate() + i * 14)
    const end = new Date(start)
    end.setDate(end.getDate() + 13)
    list.push({
      label: formatRange(start, end),
      month: start.getMonth() + 1,
      year:  start.getFullYear(),
      start: start.toISOString().split('T')[0],
      end:   end.toISOString().split('T')[0],
    })
  }
  return list
}

// ── Salaires fixes (partagés par la page Paie et la page Objectifs) ──────────

export const PAYROLL_PRENOMS = ['emma', 'kalianna', 'jacinthe']

export const PAYROLL_SALAIRES: Record<string, number> = {
  emma:     750,
  kalianna: 500,
  jacinthe: 2000,
}

// Salaires ajustés pour une période précise (libellé de période → prénom → salaire).
// Remplace le salaire habituel seulement pour cette période.
export const SALAIRES_PAR_PERIODE: Record<string, Record<string, number>> = {
  '19 Décembre 2026 – 1 Janvier 2027': { jacinthe: 1250, emma: 0 },
}

// Salaires de base hors payroll (par prénom)
export const HORS_PAYROLL_SALAIRES: Record<string, number> = {
  charlie: 1375,
}

export function isPayroll(nom: string): boolean {
  const prenom = nom.trim().toLowerCase().split(' ')[0]
  return PAYROLL_PRENOMS.includes(prenom)
}

export function getSalaire(nom: string, periode?: string): number {
  const prenom = nom.trim().toLowerCase().split(' ')[0]
  const special = periode ? SALAIRES_PAR_PERIODE[periode]?.[prenom] : undefined
  if (special !== undefined) return special
  return PAYROLL_SALAIRES[prenom] ?? HORS_PAYROLL_SALAIRES[prenom] ?? 0
}

