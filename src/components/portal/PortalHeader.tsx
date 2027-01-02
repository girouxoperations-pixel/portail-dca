'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { LogOut, Menu, X, Search } from 'lucide-react'
import { ouvrirRecherche } from '@/components/portal/Recherche'
import Alertes from '@/components/portal/Alertes'
import { createClient } from '@/lib/supabase/client'
import { NAV_SECTIONS, ESPACES, liensDe, estGestion, actif as estActif, type NavItem } from '@/lib/navigation'
import { cn } from '@/lib/utils'

// ── Types ────────────────────────────────────────────────────────

export interface PortalProfile {
  full_name:  string | null
  email:      string | null
  role:       string
  roles?:     string[] | null
  avatar_url: string | null
}

interface PortalHeaderProps {
  profile: PortalProfile
  badges?: Record<string, number>
}

// ── Helpers ──────────────────────────────────────────────────────

/** Retourne les initiales (max 2 lettres) depuis un nom ou un email. */
function getInitials(fullName: string | null, email: string | null): string {
  if (fullName) {
    return fullName
      .split(' ')
      .filter(Boolean)
      .map((w) => w[0])
      .join('')
      .toUpperCase()
      .slice(0, 2)
  }
  return email?.[0]?.toUpperCase() ?? '?'
}

/** Libellé du rôle en français. */
const ROLE_LABELS: Record<string, string> = {
  admin:          'Administrateur',
  head_csm:       'Head of CSM',
  csm:            'CSM',
  closer:         'Closer',
  closer_backend: 'Closer Backend',
  setter:         'Setter',
  cm:             'Community Manager',
}

// ── Composant ────────────────────────────────────────────────────
// Barre latérale style macOS (bureau) et barre du haut avec menu (mobile).

export default function PortalHeader({ profile, badges = {} }: PortalHeaderProps) {
  const pathname  = usePathname()
  const router    = useRouter()
  const supabase  = createClient()
  const [ouvert, setOuvert] = useState(false)

  useEffect(() => { setOuvert(false) }, [pathname])

  // Liens de tous les rôles, sans doublons, dans l'ordre de priorité
  const userRoles = (profile.roles?.length ? profile.roles : [profile.role])
  const navItems: NavItem[] = liensDe(userRoles)

  // Regroupement par section
  const sections = NAV_SECTIONS
    .map(s => ({ titre: s.titre, items: s.hrefs.map(h => navItems.find(n => n.href === h)).filter((n): n is NavItem => !!n) }))
    .filter(s => s.items.length > 0)
  // Closers et setters : leur Mon suivi en premier
  const gestion = userRoles.some(r => ['admin', 'csm', 'head_csm'].includes(r))
  if (!gestion) {
    const k = sections.findIndex(s => s.items.some(i => i.href === '/closer' || i.href === '/setter'))
    if (k > 0) { const [mon] = sections.splice(k, 1); sections.unshift({ ...mon, titre: 'Mon espace' }) }
  }
  const classes = new Set(NAV_SECTIONS.flatMap(s => s.hrefs))
  const autres = navItems.filter(n => !classes.has(n.href))
  if (autres.length) sections.push({ titre: 'Autres', items: autres })

  // Gestion : un lien par espace (les pages de l'espace sont en sous-onglets dans la page)
  const espaces = estGestion(userRoles)
    ? ESPACES.map(e => ({ ...e, liens: e.hrefs.filter(h => navItems.some(n => n.href === h)) })).filter(e => e.liens.length > 0)
    : []
  const horsEspaces = estGestion(userRoles) ? navItems.filter(n => !ESPACES.some(e => e.hrefs.includes(n.href))) : []

  const initials  = getInitials(profile.full_name, profile.email)
  const roleLabel = ROLE_LABELS[profile.role] ?? profile.role

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(href + '/')

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  const contenu = (
    <div className="flex h-full flex-col">
      {/* Logo */}
      <Link href={navItems[0]?.href ?? '/dashboard'} className="flex items-center gap-2.5 px-5 h-16 shrink-0">
        <div className="w-7 h-7 rounded-[8px] bg-violet-600 flex items-center justify-center">
          <span className="text-white font-semibold text-[11px] tracking-tight select-none">SC</span>
        </div>
        <span className="text-[15px] font-semibold tracking-tight text-gray-900">She Closes</span>
      </Link>

      {/* Navigation */}
      {espaces.length > 0 ? (
        <nav className="flex-1 overflow-y-auto px-3 pb-4 pt-2">
          <button onClick={() => { setOuvert(false); ouvrirRecherche() }}
            className="mb-3 flex w-full items-center gap-2.5 rounded-[10px] bg-black/[0.04] px-3 py-2 text-[13.5px] text-gray-500 hover:bg-black/[0.07]">
            <Search size={15} /> <span className="flex-1 text-left">Rechercher</span>
            <kbd className="rounded bg-white px-1.5 py-0.5 text-[10.5px] text-gray-400 ring-1 ring-black/[0.06]">⌘K</kbd>
          </button>
          <div className="mb-3 -mt-1"><Alertes /></div>
          <ul className="space-y-0.5">
            {[...espaces.map(e => ({ cle: e.titre, label: e.titre, href: e.liens[0], icon: e.icon, on: e.liens.some(h => estActif(pathname, h)) })),
              ...horsEspaces.map(n => ({ cle: n.href, label: n.label, href: n.href, icon: n.icon, on: estActif(pathname, n.href) }))].map(x => {
              const esp = espaces.find(e => e.titre === x.cle)
              const pastille = (esp ? esp.liens : [x.href]).reduce((t, h) => t + (badges[h] ?? 0), 0)
              const cible = esp?.liens.find(h => badges[h]) ?? x.href
              const Icon = x.icon
              return (
                <li key={x.cle}>
                  <Link href={x.on ? x.href : cible} className={cn('flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[14.5px] transition-colors',
                    x.on ? 'bg-violet-600 text-white font-medium' : 'text-gray-700 hover:bg-black/[0.045]')}>
                    <Icon size={18} strokeWidth={x.on ? 2.2 : 1.8} className={cn('shrink-0', x.on ? 'text-white' : 'text-gray-500')} />
                    <span className="truncate flex-1">{x.label}</span>
                    {pastille > 0 && <span className={cn('min-w-[20px] rounded-full px-1.5 text-center text-[11px] font-semibold leading-5', x.on ? 'bg-white text-violet-700' : 'bg-red-500 text-white')}>{pastille}</span>}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
      ) : (
      <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-5">
        <Alertes />
        {sections.map(s => (
          <div key={s.titre}>
            <p className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-400">{s.titre}</p>
            <ul className="space-y-px">
              {s.items.map(item => {
                const Icon = item.icon
                const actif = isActive(item.href)
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={cn(
                        'flex items-center gap-2.5 rounded-[8px] px-2.5 py-[7px] text-[13.5px] transition-colors',
                        actif
                          ? 'bg-violet-600 text-white font-medium'
                          : 'text-gray-700 hover:bg-black/[0.045]',
                      )}
                    >
                      <Icon size={16} strokeWidth={actif ? 2.2 : 1.8} className={cn('shrink-0', actif ? 'text-white' : 'text-gray-500')} />
                      <span className="truncate flex-1">{item.label.replace(' 🏹', '')}</span>
                      {badges[item.href] ? <span className={cn('min-w-[18px] rounded-full px-1.5 text-center text-[11px] font-semibold leading-[18px]', actif ? 'bg-white text-violet-700' : 'bg-red-500 text-white')}>{badges[item.href]}</span> : null}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>
      )}

      {/* Utilisatrice */}
      <div className="border-t border-black/[0.06] p-3">
        <div className="flex items-center gap-2.5 rounded-[10px] px-2 py-2">
          {profile.avatar_url ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={profile.avatar_url} alt={profile.full_name ?? 'Avatar'} className="w-8 h-8 rounded-full object-cover" />
          ) : (
            <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center text-[11px] font-semibold text-gray-700">
              {initials}
            </div>
          )}
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[13px] font-medium text-gray-900">{profile.full_name ?? profile.email}</p>
            <p className="truncate text-[11.5px] text-gray-500">{roleLabel}</p>
          </div>
          <button
            onClick={handleLogout}
            title="Déconnexion"
            aria-label="Déconnexion"
            className="rounded-[8px] p-1.5 text-gray-400 hover:text-gray-900 hover:bg-black/[0.05] transition-colors"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <>
      {/* Bureau : barre latérale fixe */}
      <aside
        className="hidden lg:block fixed inset-y-0 left-0 z-40 w-60 border-r border-black/[0.06]"
        style={{ background: 'rgba(246,246,248,0.82)', backdropFilter: 'saturate(180%) blur(20px)', WebkitBackdropFilter: 'saturate(180%) blur(20px)' }}
      >
        {contenu}
      </aside>

      {/* Mobile : barre du haut + tiroir */}
      <header
        className="lg:hidden fixed top-0 inset-x-0 z-50 h-14 flex items-center gap-3 px-4 border-b border-black/[0.06]"
        style={{ background: 'rgba(255,255,255,0.8)', backdropFilter: 'saturate(180%) blur(20px)', WebkitBackdropFilter: 'saturate(180%) blur(20px)' }}
      >
        <button onClick={() => setOuvert(true)} aria-label="Menu" className="rounded-[8px] p-1.5 -ml-1.5 text-gray-700 hover:bg-black/[0.05]">
          <Menu size={20} />
        </button>
        <span className="text-[15px] font-semibold tracking-tight text-gray-900">She Closes</span>
      </header>
      {ouvert && (
        <div className="lg:hidden fixed inset-0 z-[60]">
          <div className="absolute inset-0 bg-black/25" onClick={() => setOuvert(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-[#f6f6f8] shadow-xl">
            <button onClick={() => setOuvert(false)} aria-label="Fermer" className="absolute right-3 top-4 rounded-[8px] p-1.5 text-gray-500 hover:bg-black/[0.05]">
              <X size={18} />
            </button>
            {contenu}
          </aside>
        </div>
      )}
    </>
  )
}
