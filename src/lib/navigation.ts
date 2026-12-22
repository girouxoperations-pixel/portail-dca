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
  Mic,
  Crosshair,
  ClipboardList,
  GraduationCap,
  TrendingUp,
  Landmark,
  Target,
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
    { label: 'Objectifs',   href: '/objectifs',    icon: Target          },
    { label: 'Hunting Season 🏹', href: '/chasse',      icon: Crosshair       },
    { label: 'Équipe',      href: '/equipe',       icon: Trophy          },
    { label: 'Management',  href: '/management',   icon: ClipboardList   },
    { label: 'Todo',        href: '/todo',         icon: ListTodo        },
    { label: 'Closers',     href: '/closer',       icon: Phone           },
    { label: 'Setters',     href: '/setter',       icon: Users           },
    { label: 'Paie',        href: '/payes',        icon: Banknote        },
    { label: 'Récurrents',  href: '/recurrents',   icon: RefreshCw       },
    { label: 'Cash / Stats', href: '/cash',         icon: Wallet          },
    { label: 'À déposer',   href: '/depot',        icon: Landmark        },
    { label: 'Alveo',       href: '/alveo',        icon: CreditCard      },
    { label: 'Backend',     href: '/backend',      icon: TrendingUp      },
    { label: 'Suivi client', href: '/suivi-client', icon: HeartHandshake  },
    { label: 'Clientes CSM', href: '/csm',         icon: BookUser        },
    { label: 'Clients',     href: '/clients',      icon: Archive         },
    { label: 'Communauté',  href: '/cm',          icon: MessagesSquare  },
    { label: 'Analyseur',   href: '/analyseur',    icon: Mic             },
    { label: 'Feedback',    href: '/feedback',     icon: MessageSquare   },
    { label: 'Documents',   href: '/documents',    icon: FolderOpen      },
    { label: 'Admin',       href: '/admin',        icon: ShieldCheck     },
  ],
  head_csm: [
    { label: 'Dashboard',    href: '/dashboard',  icon: LayoutDashboard },
    { label: 'Management',   href: '/management', icon: ClipboardList   },
    { label: 'Paie',         href: '/payes',      icon: Banknote        },
    { label: 'Récurrents',   href: '/recurrents', icon: RefreshCw       },
    { label: 'Cash / Stats', href: '/cash',       icon: Wallet          },
    { label: 'À déposer',    href: '/depot',      icon: Landmark        },
    { label: 'Alveo',        href: '/alveo',      icon: CreditCard      },
    { label: 'Backend',      href: '/backend',    icon: TrendingUp      },
    { label: 'Clientes CSM', href: '/csm',        icon: BookUser        },
    { label: 'Analyseur',    href: '/analyseur',  icon: Mic             },
    { label: 'Feedback',     href: '/feedback',   icon: MessageSquare   },
    { label: 'Documents',    href: '/documents',  icon: FolderOpen      },
    { label: 'Admin',        href: '/admin',      icon: ShieldCheck     },
  ],
  csm: [
    { label: 'Dashboard',    href: '/dashboard',  icon: LayoutDashboard },
    { label: 'Ma Paie',      href: '/payes',      icon: Banknote        },
    { label: 'Récurrents',   href: '/recurrents', icon: RefreshCw       },
    { label: 'Cash / Stats', href: '/cash',       icon: Wallet          },
    { label: 'À déposer',    href: '/depot',      icon: Landmark        },
    { label: 'Alveo',        href: '/alveo',      icon: CreditCard      },
    { label: 'Clientes CSM', href: '/csm',        icon: BookUser        },
    { label: 'Analyseur',    href: '/analyseur',  icon: Mic             },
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
    { label: 'Objectifs',   href: '/objectifs',    icon: Target          },
    { label: 'Todo',         href: '/todo',         icon: ListTodo        },
    { label: 'Dashboard',    href: '/dashboard',    icon: LayoutDashboard },
    { label: 'Hunting Season 🏹', href: '/chasse',       icon: Crosshair       },
    { label: 'Équipe',       href: '/equipe',        icon: Trophy          },
    { label: 'Mon Suivi',    href: '/closer',       icon: Phone           },
    { label: 'Suivi client', href: '/suivi-client', icon: HeartHandshake  },
    { label: 'Analyseur',   href: '/analyseur',    icon: Mic             },
    { label: 'Coach',        href: '/coach',        icon: GraduationCap   },
    { label: 'Feedback',     href: '/feedback',     icon: MessageSquare   },
    { label: 'Ma Paie',      href: '/payes',        icon: Banknote        },
    { label: 'Documents',    href: '/documents',    icon: FolderOpen      },
  ],
  setter: [
    { label: 'Objectifs',   href: '/objectifs',    icon: Target          },
    { label: 'Dashboard',   href: '/dashboard',  icon: LayoutDashboard },
    { label: 'Hunting Season 🏹', href: '/chasse',    icon: Crosshair       },
    { label: 'Équipe',      href: '/equipe',      icon: Trophy          },
    { label: 'Mon Suivi',  href: '/setter',      icon: Users           },
    { label: 'Analyseur',  href: '/analyseur',   icon: Mic             },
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
  { titre: 'Performance', hrefs: ['/objectifs', '/dashboard', '/equipe', '/chasse', '/todo'] },
  { titre: 'Ventes',      hrefs: ['/closer', '/setter', '/management', '/analyseur', '/coach', '/analyse-closer'] },
  { titre: 'Finances',    hrefs: ['/cash', '/depot', '/recurrents', '/alveo', '/payes', '/backend'] },
  { titre: 'Clientes',    hrefs: ['/suivi-client', '/csm', '/clients', '/cm'] },
  { titre: 'Ressources',  hrefs: ['/feedback', '/documents', '/admin'] },
]
