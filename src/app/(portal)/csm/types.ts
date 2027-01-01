export interface CsmTask {
  id:                    string
  csm_client_id:         string
  title:                 string
  due_date:              string
  done:                  boolean
  done_at:               string | null
  created_at:            string
  recurring_occurrences?: { date_attendue: string } | { date_attendue: string }[] | null
}

export interface CsmClient {
  id:                  string
  name:                string
  enrollment_date:     string
  csm_id:              string | null
  payment_type:        string | null
  invoice_sent:        boolean
  onboarding_notes:    string | null
  onboarding_date:     string | null
  m1_date:             string | null
  m1_notes:            string | null
  m1_missed:           boolean
  m2_date:             string | null
  m2_notes:            string | null
  m2_missed:           boolean
  m3_date:             string | null
  m3_notes:            string | null
  m3_missed:           boolean
  m4_date:             string | null
  m4_notes:            string | null
  m4_missed:           boolean
  text_j7_done:        boolean
  text_j7_date:        string | null
  text_j24_done:       boolean
  text_j24_date:       string | null
  text_j49_done:       boolean
  text_j49_date:       string | null
  text_j63_done:       boolean
  text_j63_date:       string | null
  text_j77_done:       boolean
  text_j77_date:       string | null
  text_j90_done:       boolean
  text_j90_date:       string | null
  theory_pct:          number
  quiz_setter_done:    boolean
  cert_setter_done:    boolean
  opportunity_setter:  boolean
  theory_closer_done:  boolean
  quiz_closer_done:    boolean
  cert_closer_done:    boolean
  opportunity_closer:  boolean
  onboarding_done:     boolean
  m2_done:             boolean
  m3_done:             boolean
  m4_done:             boolean
  cert_setter_date:    string | null
  cert_closer_date:    string | null
  /** Colonne non utilisée : une cliente est « placée » quand Opp S ou Opp C est cochée (voir estPlacee) */
  placed:              boolean
  placed_date:         string | null
  placed_company:      string | null
  circle_last_login:   string | null
  email_avis:          '1er_avis' | '2e_avis' | '3e_avis' | 'mise_en_demeure' | 'out' | null
  status:              'active' | 'paused' | 'eval_failed' | 'completed' | 'dropped' | 'refund'
  refund_done:         boolean
  notes:               string | null
  created_at:          string
}

export interface CsmDueDates {
  j7:  string
  j24: string
  j49: string
  j63: string
  j77: string
  j90: string
}

// J+7 uses onboardingDate if provided, all others use enrollmentDate
export function computeDueDates(enrollmentDate: string, onboardingDate?: string | null): CsmDueDates {
  // For J+7/J+49: skip only Sat/Sun
  function wd(days: number, base: string): string {
    const d = new Date(base + 'T00:00')
    d.setDate(d.getDate() + days)
    const dow = d.getDay()
    if (dow === 0) d.setDate(d.getDate() + 1) // Sun -> Mon
    if (dow === 6) d.setDate(d.getDate() + 2) // Sat -> Mon
    return d.toISOString().split('T')[0]
  }
  // For J+24/J+49/J+63/J+77/J+90: always round up to the next Monday
  function nextMonday(days: number, base: string): string {
    const d = new Date(base + 'T12:00:00') // noon avoids DST/UTC offset issues
    d.setDate(d.getDate() + days)
    const dow = d.getDay() // 0=Sun, 1=Mon, ..., 6=Sat
    if (dow !== 1) {
      const daysToMon = dow === 0 ? 1 : 8 - dow
      d.setDate(d.getDate() + daysToMon)
    }
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }
  const j7Base = onboardingDate || enrollmentDate
  return {
    j7:  wd(7,  j7Base),
    j24: nextMonday(24, enrollmentDate),
    j49: nextMonday(49, enrollmentDate),
    j63: nextMonday(63, enrollmentDate),
    j77: nextMonday(77, enrollmentDate),
    j90: nextMonday(90, enrollmentDate),
  }
}

// Color for a date cell: red = today, green = past, yellow = future, null = no date
export function dateColor(dateStr: string | null, todayStr: string): 'red' | 'green' | 'yellow' | 'none' {
  if (!dateStr) return 'none'
  if (dateStr === todayStr) return 'red'
  if (dateStr < todayStr)  return 'green'
  return 'yellow'
}

// Color for a text/check-in milestone
export function textMilestoneColor(
  done: boolean,
  dueDate: string,
  todayStr: string,
): 'green' | 'red' | 'yellow' | 'gray' {
  if (done) return 'green'
  if (dueDate < todayStr) return 'red'   // overdue
  if (dueDate === todayStr) return 'red' // today
  return 'yellow'                         // future
}

export function today(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })
}

export function formatDate(d: string | null): string {
  if (!d) return '—'
  return new Date(d + 'T00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}


// ── Étape actuelle d'une cliente ──────────────────────────────────────
// Parcours : Onboarding → M2 → M3 → Cert. setter → Cert. closer → Recherche d'emploi → Placée (Opp S ou Opp C).
// « En retard » quand l'étape dépasse son délai (jours depuis l'inscription).
// « À confirmer » quand une rencontre prévue est passée sans être marquée faite ou manquée.

export type EtapeKey =
  | 'onboarding' | 'm2' | 'm3' | 'cert_setter' | 'cert_closer' | 'emploi' | 'placee'
  | 'pause' | 'eval_failed' | 'abandon' | 'remboursee'

export const ETAPES: { key: EtapeKey; label: string; cls: string; delai?: number }[] = [
  { key: 'onboarding',  label: 'Onboarding',        cls: 'bg-gray-100 text-gray-700',       delai: 7  },
  { key: 'm2',          label: 'M2',                cls: 'bg-sky-100 text-sky-700',         delai: 30 },
  { key: 'm3',          label: 'M3',                cls: 'bg-indigo-100 text-indigo-700',   delai: 60 },
  { key: 'cert_setter', label: 'Cert. setter',      cls: 'bg-violet-100 text-violet-700',   delai: 90 },
  { key: 'cert_closer', label: 'Cert. closer',      cls: 'bg-fuchsia-100 text-fuchsia-700' },
  { key: 'emploi',      label: "Recherche d'emploi", cls: 'bg-amber-100 text-amber-800'    },
  { key: 'placee',      label: 'Placée',            cls: 'bg-green-100 text-green-700'     },
  { key: 'pause',       label: 'En pause',          cls: 'bg-amber-50 text-amber-600'      },
  { key: 'eval_failed', label: 'Éval échouée',      cls: 'bg-orange-100 text-orange-700'   },
  { key: 'abandon',     label: 'Abandon',           cls: 'bg-gray-100 text-gray-400'       },
  { key: 'remboursee',  label: 'Remboursée',        cls: 'bg-red-100 text-red-600'         },
]

export interface Etape {
  key:        EtapeKey
  label:      string
  cls:        string
  enRetard:   boolean
  aConfirmer: string[]   // ex. ['M2'] : rencontre passée, ni faite ni manquée
}

/** Placée = crochet sur Opp S ou Opp C */
export function estPlacee(c: CsmClient): boolean {
  return c.opportunity_setter || c.opportunity_closer
}

export function etapeCliente(c: CsmClient, todayStr: string): Etape {
  const def = (k: EtapeKey) => ETAPES.find(e => e.key === k)!
  let key: EtapeKey
  if (c.status === 'refund')           key = 'remboursee'
  else if (c.status === 'dropped')     key = 'abandon'
  else if (c.status === 'paused')      key = 'pause'
  else if (c.status === 'eval_failed') key = 'eval_failed'
  else if (estPlacee(c))               key = 'placee'
  else if (c.cert_closer_done)         key = 'emploi'
  else if (c.cert_setter_done)         key = 'cert_closer'
  else if (c.m3_done)                  key = 'cert_setter'
  else if (c.m2_done)                  key = 'm3'
  else if (c.onboarding_done)          key = 'm2'
  else                                 key = 'onboarding'

  const d = def(key)
  const jours = Math.floor((new Date(todayStr + 'T00:00').getTime() - new Date(c.enrollment_date + 'T00:00').getTime()) / 86400000)
  const aConfirmer: string[] = []
  const actif = !['remboursee', 'abandon'].includes(key)
  if (actif) {
    if (c.onboarding_date && c.onboarding_date < todayStr && !c.onboarding_done) aConfirmer.push('Onb.')
    if (c.m2_date && c.m2_date < todayStr && !c.m2_done && !c.m2_missed) aConfirmer.push('M2')
    if (c.m3_date && c.m3_date < todayStr && !c.m3_done && !c.m3_missed) aConfirmer.push('M3')
    if (c.m4_date && c.m4_date < todayStr && !c.m4_done && !c.m4_missed) aConfirmer.push('M4')
  }
  return {
    key, label: d.label, cls: d.cls,
    enRetard: d.delai !== undefined && jours > d.delai,
    aConfirmer,
  }
}

/** En parcours = 90 premiers jours ; En suivi = après 90 jours, toujours suivie jusqu'à son placement */
export function phaseCliente(c: CsmClient, todayStr: string): 'parcours' | 'suivi' | 'terminee' | 'inactive' {
  if (c.status !== 'active') return c.status === 'completed' ? (estPlacee(c) ? 'terminee' : 'suivi') : 'inactive'
  if (estPlacee(c)) return 'terminee'
  const jours = Math.floor((new Date(todayStr + 'T00:00').getTime() - new Date(c.enrollment_date + 'T00:00').getTime()) / 86400000)
  return jours <= 90 ? 'parcours' : 'suivi'
}

// ── Rendez-vous GHL annulés sans nouveau rendez-vous ────────────────────
// Vue csm_rdv_annules, alimentée par la synchro GHL (fonction ghl-csm-rdv, toutes les 30 min).
export type RdvAnnule = {
  client_id:    string
  etape:        'onboarding' | 'm2' | 'm3' | 'm4'
  date_annulee: string
  jours:        number   // jours depuis l'annulation
  alerte:       boolean  // 7 jours et plus sans nouveau rendez-vous
}

export const ETAPE_RDV_LABEL: Record<RdvAnnule['etape'], string> = {
  onboarding: 'Onboarding', m2: 'M2', m3: 'M3', m4: 'M4',
}

// ── Paiements récurrents pour les KPI CSM ───────────────────────────────
// Un plan de paiement (recurring_deals, front end) : montants des versements déjà dus.
export type RecurrentKpi = {
  csm_id:     string | null
  date_debut: string | null
  attendu:    number
  recu:       number
}
