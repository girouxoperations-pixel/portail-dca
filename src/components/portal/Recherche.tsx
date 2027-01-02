'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { NOM_NIVEAU, PASTILLE_NIVEAU, type Niveau } from '@/lib/risque'
import { useRouter } from 'next/navigation'
import { Search, User, Users, CornerDownLeft, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import { liensDe } from '@/lib/navigation'
import { rechercher, type ResultatRecherche } from '@/app/(portal)/fiche/actions'
import Commande from '@/components/portal/Commande'

// Recherche universelle (⌘K / Ctrl+K) : une cliente, une membre de l'équipe ou une page.

const SOURCES: Record<string, string> = { vente: 'Vente', csm: 'Suivi CSM', recurrent: 'Récurrent', alveo: 'Alveo', paiement: 'Paiement' }

type Ligne = { cle: string; titre: string; sous: string; href: string; type: 'cliente' | 'membre' | 'page'; rembourse?: number | null; risque?: { niveau: Niveau; raison: string | null } | null }

export function ouvrirRecherche() { window.dispatchEvent(new Event('sc-recherche')) }

export default function Recherche({ roles }: { roles: string[] }) {
  const router = useRouter()
  const [ouvert, setOuvert] = useState(false)
  const [q, setQ] = useState('')
  const [res, setRes] = useState<ResultatRecherche>({ clientes: [], membres: [] })
  const [chargement, setChargement] = useState(false)
  const [sel, setSel] = useState(0)
  const [mode, setMode] = useState<'chercher' | 'faire'>('chercher')
  const peutFaire = roles.some(r => ['admin', 'csm', 'head_csm'].includes(r))
  const champ = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOuvert(o => !o) }
      if (e.key === 'Escape') setOuvert(false)
    }
    const ouvrir = () => setOuvert(true)
    window.addEventListener('keydown', touche)
    window.addEventListener('sc-recherche', ouvrir)
    return () => { window.removeEventListener('keydown', touche); window.removeEventListener('sc-recherche', ouvrir) }
  }, [])
  useEffect(() => { if (ouvert) { setTimeout(() => champ.current?.focus(), 10) } else { setQ(''); setRes({ clientes: [], membres: [] }); setSel(0); setMode('chercher') } }, [ouvert])

  // Recherche avec un petit délai pendant la frappe
  useEffect(() => {
    if (q.trim().length < 2) { setRes({ clientes: [], membres: [] }); return }
    setChargement(true)
    const t = setTimeout(async () => {
      try { setRes(await rechercher(q)) } finally { setChargement(false); setSel(0) }
    }, 220)
    return () => clearTimeout(t)
  }, [q])

  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const pages: Ligne[] = q.trim().length >= 2
    ? liensDe(roles).filter(l => norm(l.label).includes(norm(q.trim()))).slice(0, 4).map(l => ({ cle: l.href, titre: l.label, sous: 'Page', href: l.href, type: 'page' as const }))
    : []
  // « novembre », « sept 2026 », « mars » → le résumé de ce mois dans Cash / Stats (le plus récent s'il n'y a pas d'année)
  const MOIS_NOMS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre']
  const moisTrouves: Ligne[] = (() => {
    const t = norm(q.trim())
    if (t.length < 3 || !(roles.includes('admin') || roles.includes('csm') || roles.includes('head_csm'))) return []
    const an = t.match(/\b(20\d{2})\b/)?.[1]
    const mot = t.replace(/\b20\d{2}\b/, '').trim()
    if (mot.length < 3) return []
    const i = MOIS_NOMS.findIndex(m => m.startsWith(mot))
    if (i < 0) return []
    const auj = new Date()
    let annee = an ? Number(an) : auj.getFullYear()
    if (!an && i > auj.getMonth()) annee--
    const k = `${annee}-${String(i + 1).padStart(2, '0')}`
    const nom = `${MOIS_NOMS[i] === 'fevrier' ? 'février' : MOIS_NOMS[i] === 'aout' ? 'août' : MOIS_NOMS[i] === 'decembre' ? 'décembre' : MOIS_NOMS[i]} ${annee}`
    return [{ cle: 'mois' + k, titre: `Résumé de ${nom}`, sous: 'Cash / Stats', href: `/cash?mois=${k}`, type: 'page' as const }]
  })()
  const lignes: Ligne[] = [
    ...moisTrouves,
    ...res.clientes.map(c => ({
      cle: 'c' + c.nom, titre: c.nom, type: 'cliente' as const,
      sous: [c.email, c.sources.map(s => SOURCES[s] ?? s).join(' · ')].filter(Boolean).join(' — '),
      href: `/fiche?nom=${encodeURIComponent(c.nom)}`,
      rembourse: c.rembourse ?? null,
      risque: c.risque ?? null,
    })),
    ...res.membres.map(m => ({
      cle: 'm' + m.id, titre: m.nom, type: 'membre' as const, sous: `Équipe · ${m.role}`,
      href: m.role === 'setter' ? `/setter?u=${m.id}` : m.role === 'closer' ? `/closer?u=${m.id}` : '/admin',
    })),
    ...pages,
  ]

  const aller = useCallback((l: Ligne | undefined) => { if (!l) return; setOuvert(false); router.push(l.href) }, [router])

  if (!ouvert) return null
  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/25 px-4 pt-[12vh]" onMouseDown={() => setOuvert(false)}>
      <div className="w-full max-w-xl overflow-hidden rounded-[18px] bg-white shadow-2xl ring-1 ring-black/10" onMouseDown={e => e.stopPropagation()}>
        {peutFaire && (
          <div className="flex items-center gap-1 border-b border-black/[0.06] px-3 pt-2.5 pb-2">
            {([['chercher', 'Chercher', Search], ['faire', 'Demander', Sparkles]] as const).map(([k, n, I]) => (
              <button key={k} onClick={() => setMode(k)}
                className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-medium', mode === k ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100')}>
                <I size={13} /> {n}
              </button>
            ))}
            <span className="ml-auto text-[11.5px] text-gray-400">{mode === 'faire' ? 'Une question : je réponds. Une action : je te montre avant de la faire' : ''}</span>
          </div>
        )}
        {mode === 'faire' ? <Commande onFermer={() => setOuvert(false)} /> : <>
        <div className="flex items-center gap-3 border-b border-black/[0.06] px-4">
          <Search size={18} className="text-gray-400" />
          <input
            ref={champ} value={q} onChange={e => setQ(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(lignes.length - 1, s + 1)) }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSel(s => Math.max(0, s - 1)) }
              if (e.key === 'Enter') { e.preventDefault(); aller(lignes[sel]) }
            }}
            placeholder="Chercher une cliente, une membre de l'équipe ou une page…"
            className="h-14 flex-1 bg-transparent text-[16px] outline-none placeholder:text-gray-400"
          />
          <kbd className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[11px] text-gray-500">esc</kbd>
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-2">
          {q.trim().length < 2 && <p className="px-3 py-6 text-center text-[13px] text-gray-400">Tape au moins 2 lettres : un nom, un courriel…</p>}
          {q.trim().length >= 2 && !chargement && lignes.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-gray-400">Aucun résultat pour « {q} ».</p>}
          {lignes.map((l, i) => {
            const Icone = l.type === 'cliente' ? User : l.type === 'membre' ? Users : CornerDownLeft
            return (
              <button key={l.cle} onMouseEnter={() => setSel(i)} onClick={() => aller(l)}
                className={cn('flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left', i === sel ? 'bg-violet-600 text-white' : 'hover:bg-gray-50')}>
                <Icone size={16} className={cn('shrink-0', i === sel ? 'text-white/80' : 'text-gray-400')} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium">{l.titre}</p>
                  <p className={cn('truncate text-[12px]', i === sel ? 'text-white/70' : 'text-gray-500')}>{l.sous}</p>
                  {l.risque && (
                    <p className={cn('mt-0.5 flex items-center gap-1.5 truncate text-[12px] font-medium', i === sel ? 'text-white' : 'text-gray-800')}>
                      <span className={cn('h-2 w-2 shrink-0 rounded-full', PASTILLE_NIVEAU[l.risque.niveau])} />
                      {NOM_NIVEAU[l.risque.niveau]}{l.risque.raison ? <span className={cn('font-normal', i === sel ? 'text-white/80' : 'text-gray-500')}> · {l.risque.raison}</span> : null}
                    </p>
                  )}
                </div>
                {l.rembourse != null && (
                  <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-medium tabular-nums', i === sel ? 'bg-white/20 text-white' : 'bg-[#ff3b30]/10 text-[#c93400]')}>
                    Remboursée · {new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' }).format(l.rembourse)} av. taxes
                  </span>
                )}
                {i === sel && <CornerDownLeft size={14} className="shrink-0 text-white/70" />}
              </button>
            )
          })}
          {chargement && <p className="px-3 py-2 text-[12px] text-gray-400">Recherche…</p>}
        </div>
        </>}
      </div>
    </div>
  )
}
