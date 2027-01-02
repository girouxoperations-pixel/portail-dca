import {
  LayoutDashboard,
  Phone,
  Users,
  Banknote,
  Wallet,
  MessageSquare,
  FolderOpen,
  ShieldCheck,
  RefreshCw,
  HeartHandshake,
  BookUser,
  ListTodo,
  MessagesSquare,
  CreditCard,
  Trophy,
  Archive,
  TrendingUp,
  Landmark,
  Target,
  Sun,
  CalendarCheck,
  Award,
  ClipboardList,
  Undo2,
  AlertTriangle,
  CalendarDays,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export interface NavItem {
  label: string
  href: string
  icon: LucideIcon
}

/**
 * Éléments de navigation par rôle.
 * admin et csm voient tout ; closer et setter voient uniquement
 * les sections pertinentes à leur activité.
 */
export const NAV_ITEMS: Record<string, NavItem[]> = {
  admin: [
    { label: 'Dashboard',   href: '/dashboard',   icon: LayoutDashboard },
    { label: 'Plan du jour', href: '/plan',       icon: CalendarDays    },
    { label: 'Revue de la semaine', href: '/revue', icon: CalendarCheck },
    { label: 'Objectifs',   href: '/objectifs',    icon: Target          },
    { label: '1:1',         href: '/un-a-un',      icon: MessageSquare   },
    { label: 'Paliers',     href: '/paliers',      icon: Award           },
    { label: 'Classement',  href: '/equipe',       icon: Trophy          },
    { label: 'Todo',        href: '/todo',         icon: ListTodo        },
    { label: 'Closers',     href: '/closer',       icon: Phone           },
    { label: 'Setters',     href: '/setter',       icon: Users           },
    { label: 'Paie',        href: '/payes',        icon: Banknote        },
    { label: 'Rapport du jour', href: '/rapport',  icon: ClipboardList   },
    { label: 'Récurrents',  href: '/recurrents',   icon: RefreshCw       },
    { label: 'Cash / Stats', href: '/cash',         icon: Wallet          },
    { label: 'Remboursements', href: '/remboursements', icon: Undo2 },
    { label: 'À déposer',   href: '/depot',        icon: Landmark        },
    { label: 'Alveo',       href: '/alveo',        icon: CreditCard      },
    { label: 'Paiements sautés', href: '/paiements-sautes', icon: AlertTriangle },
    { label: 'Backend',     href: '/backend',      icon: TrendingUp      },
    { label: 'Suivi client', href: '/suivi-client', icon: HeartHandshake  },
    { label: 'Clientes CSM', href: '/csm',         icon: BookUser        },
    { label: 'À risque',    href: '/a-risque',     icon: AlertTriangle   },
    { label: 'Clients',     href: '/clients',      icon: Archive         },
    { label: 'Communauté',  href: '/cm',          icon: MessagesSquare  },
    { label: 'Feedback',    href: '/feedback',     icon: MessageSquare   },
    { label: 'Documents',   href: '/documents',    icon: FolderOpen      },
    { label: 'Admin',       href: '/admin',        icon: ShieldCheck     },
  ],
  head_csm: [
    { label: 'Dashboard',    href: '/dashboard',  icon: LayoutDashboard },
    { label: 'Rapport du jour', href: '/rapport', icon: ClipboardList   },
    { label: 'Paie',         href: '/payes',      icon: Banknote        },
    { label: 'Récurrents',   href: '/recurrents', icon: RefreshCw       },
    { label: 'Cash / Stats', href: '/cash',       icon: Wallet          },
    { label: 'Remboursements', href: '/remboursements', icon: Undo2 },
    { label: 'À déposer',    href: '/depot',      icon: Landmark        },
    { label: 'Alveo',        href: '/alveo',      icon: CreditCard      },
    { label: 'Paiements sautés', href: '/paiements-sautes', icon: AlertTriangle },
    { label: 'Backend',      href: '/backend',    icon: TrendingUp      },
    { label: 'Clientes CSM', href: '/csm',        icon: BookUser        },
    { label: 'À risque',     href: '/a-risque',   icon: AlertTriangle   },
    { label: 'Feedback',     href: '/feedback',   icon: MessageSquare   },
    { label: 'Documents',    href: '/documents',  icon: FolderOpen      },
    { label: 'Admin',        href: '/admin',      icon: ShieldCheck     },
  ],
  csm: [
    { label: 'Dashboard',    href: '/dashboard',  icon: LayoutDashboard },
    { label: 'Ma Paie',      href: '/payes',      icon: Banknote        },
    { label: 'Récurrents',   href: '/recurrents', icon: RefreshCw       },
    { label: 'Cash / Stats', href: '/cash',       icon: Wallet          },
    { label: 'Remboursements', href: '/remboursements', icon: Undo2 },
    { label: 'À déposer',    href: '/depot',      icon: Landmark        },
    { label: 'Alveo',        href: '/alveo',      icon: CreditCard      },
    { label: 'Paiements sautés', href: '/paiements-sautes', icon: AlertTriangle },
    { label: 'Clientes CSM', href: '/csm',        icon: BookUser        },
    { label: 'À risque',     href: '/a-risque',   icon: AlertTriangle   },
    { label: 'Feedback',     href: '/feedback',   icon: MessageSquare   },
    { label: 'Documents',    href: '/documents',  icon: FolderOpen      },
    { label: 'Admin',        href: '/admin',      icon: ShieldCheck     },
  ],
  closer_backend: [
    { label: 'Backend',    href: '/backend',    icon: TrendingUp      },
  ],
  cm: [
    { label: 'Communauté',  href: '/cm',          icon: MessagesSquare  },
    { label: 'Documents',   href: '/documents',   icon: FolderOpen      },
  ],
  closer: [
    { label: 'Mon Suivi',    href: '/closer',       icon: Phone           },
    { label: 'Todo',         href: '/todo',         icon: ListTodo        },
    { label: 'Équipe',       href: '/equipe',        icon: Trophy          },
    { label: 'Suivi client', href: '/suivi-client', icon: HeartHandshake  },
    { label: 'Feedback',     href: '/feedback',     icon: MessageSquare   },
    { label: 'Ma Paie',      href: '/payes',        icon: Banknote        },
    { label: 'Documents',    href: '/documents',    icon: FolderOpen      },
  ],
  setter: [
    { label: 'Mon Suivi',  href: '/setter',      icon: Users           },
    { label: 'Équipe',      href: '/equipe',      icon: Trophy          },
    { label: 'Feedback',   href: '/feedback',    icon: MessageSquare   },
    { label: 'Ma Paie',    href: '/payes',        icon: Banknote        },
    { label: 'Documents',  href: '/documents',   icon: FolderOpen      },
  ],
}

/**
 * Sections de la barre latérale : chaque lien est classé par son adresse.
 * Les liens sans section tombent dans « Autres ».
 */
export const NAV_SECTIONS: { titre: string; hrefs: string[] }[] = [
  { titre: 'Performance', hrefs: ['/objectifs', '/dashboard', '/plan', '/revue', '/paliers', '/equipe', '/todo'] },
  { titre: 'Ventes',      hrefs: ['/closer', '/setter'] },
  { titre: 'Finances',    hrefs: ['/rapport', '/cash', '/remboursements', '/depot', '/recurrents', '/alveo', '/paiements-sautes', '/payes', '/backend'] },
  { titre: 'Clientes',    hrefs: ['/suivi-client', '/csm', '/a-risque', '/clients', '/cm'] },
  { titre: 'Ressources',  hrefs: ['/feedback', '/documents', '/admin'] },
]

/** Liens d'une personne selon tous ses rôles, sans doublons, dans l'ordre de priorité. */
export function liensDe(roles: string[]): NavItem[] {
  const vus = new Set<string>()
  return roles.flatMap(r => NAV_ITEMS[r] ?? []).filter(i => (vus.has(i.href) ? false : (vus.add(i.href), true)))
}

/**
 * Espaces de la gestion (admins, CSM) : le menu de gauche montre un espace par grand sujet,
 * et les pages de l'espace apparaissent en sous-onglets en haut de la page.
 */
export const ESPACES: { titre: string; icon: NavItem['icon']; hrefs: string[] }[] = [
  { titre: "Aujourd'hui", icon: Sun,            hrefs: ['/dashboard', '/plan', '/rapport', '/revue'] },
  { titre: 'Ventes',      icon: Phone,          hrefs: ['/closer', '/setter', '/objectifs', '/un-a-un', '/paliers', '/equipe', '/todo'] },
  { titre: 'Argent',      icon: Wallet,         hrefs: ['/cash', '/recurrents', '/remboursements', '/depot', '/alveo', '/paiements-sautes', '/backend'] },
  { titre: 'Paie',        icon: Banknote,       hrefs: ['/payes'] },
  { titre: 'Clientes',    icon: HeartHandshake, hrefs: ['/suivi-client', '/csm', '/a-risque', '/clients', '/cm'] },
  { titre: 'Admin',       icon: ShieldCheck,    hrefs: ['/admin', '/documents', '/feedback'] },
]

export const estGestion = (roles: string[]) => roles.some(r => ['admin', 'csm', 'head_csm'].includes(r))
export const actif = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + '/')
