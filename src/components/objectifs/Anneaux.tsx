'use client'

// Trois anneaux concentriques à la Apple Fitness : jour (extérieur), semaine, mois (intérieur).

export interface Anneau {
  cle:    string
  label:  string
  valeur: string      // ex. « 2 / 3 deals »
  pct:    number      // 0 à 1+, peut dépasser 1
  couleur: string
  fond:    string
}

export default function Anneaux({ anneaux, taille = 200 }: { anneaux: Anneau[]; taille?: number }) {
  const epaisseur = taille * 0.11
  const ecart = epaisseur * 0.18
  const c = taille / 2

  return (
    <div className="flex flex-col sm:flex-row items-center gap-8">
      <svg width={taille} height={taille} viewBox={`0 0 ${taille} ${taille}`} className="shrink-0 -rotate-90">
        {anneaux.map((a, i) => {
          const r = c - epaisseur / 2 - i * (epaisseur + ecart)
          const circ = 2 * Math.PI * r
          const p = Math.min(a.pct, 1)
          return (
            <g key={a.cle}>
              <circle cx={c} cy={c} r={r} fill="none" stroke={a.fond} strokeWidth={epaisseur} />
              {p > 0 && (
                <circle
                  cx={c} cy={c} r={r} fill="none" stroke={a.couleur} strokeWidth={epaisseur} strokeLinecap="round"
                  strokeDasharray={`${circ * p} ${circ}`}
                  style={{ transition: 'stroke-dasharray 1.2s cubic-bezier(0.22, 1, 0.36, 1)' }}
                />
              )}
            </g>
          )
        })}
      </svg>
      <ul className="space-y-4 w-full sm:w-auto">
        {anneaux.map(a => (
          <li key={a.cle}>
            <p className="flex items-center gap-1.5 text-[13px] font-semibold text-gray-600"><span className="h-2.5 w-2.5 rounded-full" style={{ background: a.couleur }} />{a.label}</p>
            <p className="text-[22px] leading-tight font-semibold tracking-tight tabular-nums text-gray-900">{a.valeur}</p>
            <p className="text-[12px] text-gray-500 tabular-nums">{Math.round(a.pct * 100)} %{a.pct >= 1 ? ' · fermé ✓' : ''}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}
