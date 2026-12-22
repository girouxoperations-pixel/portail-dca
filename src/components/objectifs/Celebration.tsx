'use client'

import { useEffect, useState } from 'react'

// Petite célébration (confettis discrets + message) la première fois qu'un anneau se ferme
// ou qu'un trophée est débloqué. Mémorisé dans le navigateur pour ne la montrer qu'une fois.

const COULEURS = ['#FF2D55', '#FF9F0A', '#831E3E', '#34C759', '#FFD60A']

export default function Celebration({ cleUtilisatrice, evenements }: {
  cleUtilisatrice: string
  evenements: { cle: string; message: string }[]   // tout ce qui est accompli en ce moment
}) {
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    let vus: string[] = []
    try { vus = JSON.parse(localStorage.getItem(`sc-celebrations-${cleUtilisatrice}`) ?? '[]') } catch { vus = [] }
    const nouveaux = evenements.filter(e => !vus.includes(e.cle))
    if (!nouveaux.length) return
    // Première visite : on enregistre l'existant sans tout célébrer d'un coup
    if (!vus.length && nouveaux.length > 2) {
      try { localStorage.setItem(`sc-celebrations-${cleUtilisatrice}`, JSON.stringify(evenements.map(e => e.cle))) } catch {}
      return
    }
    setMessage(nouveaux[0].message)
    try { localStorage.setItem(`sc-celebrations-${cleUtilisatrice}`, JSON.stringify([...vus, ...nouveaux.map(e => e.cle)].slice(-300))) } catch {}
    const t = setTimeout(() => setMessage(null), 4200)
    return () => clearTimeout(t)
  }, [cleUtilisatrice, evenements])

  if (!message) return null
  return (
    <div className="pointer-events-none fixed inset-0 z-[80] overflow-hidden">
      {Array.from({ length: 60 }, (_, i) => (
        <span
          key={i}
          className="absolute top-[-12px] block h-2.5 w-1.5 rounded-[2px] sc-confetti"
          style={{
            left: `${(i * 37) % 100}%`,
            background: COULEURS[i % COULEURS.length],
            animationDelay: `${(i % 12) * 0.07}s`,
            animationDuration: `${2.2 + (i % 5) * 0.25}s`,
            transform: `rotate(${i * 29}deg)`,
          }}
        />
      ))}
      <div className="absolute left-1/2 top-10 -translate-x-1/2 rounded-full bg-gray-900/90 px-5 py-2.5 text-[14px] font-medium text-white shadow-xl backdrop-blur sc-toast">
        {message}
      </div>
      <style>{`
        @keyframes sc-tombe { 0% { transform: translateY(0) rotate(0); opacity: 1 } 100% { transform: translateY(105vh) rotate(540deg); opacity: 0.2 } }
        .sc-confetti { animation-name: sc-tombe; animation-timing-function: cubic-bezier(.25,.6,.4,1); animation-fill-mode: forwards }
        @keyframes sc-toast { 0% { opacity: 0; transform: translate(-50%, -8px) } 10%, 85% { opacity: 1; transform: translate(-50%, 0) } 100% { opacity: 0 } }
        .sc-toast { animation: sc-toast 4.2s ease forwards }
        @media (prefers-reduced-motion: reduce) { .sc-confetti { display: none } }
      `}</style>
    </div>
  )
}
