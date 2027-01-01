// Carte « Remboursé » sur le profil d'une cliente : le total avant taxes en gros, puis le détail.
import type { RembProfil } from '@/lib/remboursementsProfil'

const argent = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 2 }).format(n)
const date = (s: string | null) => (s ? new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(s.slice(0, 10) + 'T00:00:00Z')) : 'date inconnue')

export default function CarteRemboursement({ remboursements }: { remboursements: RembProfil[] }) {
  if (!remboursements.length) return null
  const total = remboursements.reduce((t, r) => t + r.montant, 0)
  const paye = remboursements.every(r => r.paye != null) ? remboursements.reduce((t, r) => t + (r.paye ?? 0), 0) : null
  return (
    <section className="rounded-[20px] bg-[#fff5f4] ring-1 ring-[#ff3b30]/15 p-5">
      <p className="text-[12.5px] font-medium text-[#c93400]">Remboursée</p>
      <p className="mt-0.5 text-[28px] font-semibold tabular-nums tracking-tight text-gray-900">{argent(total)} <span className="text-[14px] font-medium text-gray-500">avant taxes</span></p>
      <p className="text-[12.5px] text-gray-600">
        {argent(total * 1.14975)} avec taxes
        {paye != null && paye > 0 && <> · elle avait payé {argent(paye)} avant taxes, on a gardé {argent(Math.max(0, paye - total))}</>}
      </p>
      <ul className="mt-3 space-y-1.5">
        {remboursements.map(r => (
          <li key={r.id} className="flex items-start justify-between gap-3 text-[13px]">
            <span className="text-gray-700">
              {date(r.date)}{r.categorie ? ` · ${r.categorie}` : ''}
              {r.raison && <span className="block text-[12px] text-gray-500">{r.raison}</span>}
            </span>
            {remboursements.length > 1 && <span className="font-semibold tabular-nums text-gray-900">{argent(r.montant)}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}
