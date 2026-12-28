// Objectifs de la CSM : par semaine et par mois (certifications setter, closer, placements),
// et par jour (les rencontres à faire : onboarding, M2, M3, M4).
// Le réel vient des commissions CSM (créées quand une certification ou un placement est coché).

import type { createAdminClient } from '@/lib/supabase/admin'

type DB = ReturnType<typeof createAdminClient>
type Row = Record<string, unknown>
const TZ = 'America/Toronto'
const plus = (s: string, n: number) => { const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const jourDe = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
export const jourSemaine = (s: string) => ((new Date(s + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1   // 1 = lundi

export type TypeRencontre = 'onboarding' | 'm2' | 'm3' | 'm4'
export const RENCONTRES: { cle: TypeRencontre; nom: string }[] = [
  { cle: 'onboarding', nom: 'Onboarding' }, { cle: 'm2', nom: 'M2' }, { cle: 'm3', nom: 'M3' }, { cle: 'm4', nom: 'M4' },
]
export interface Mesures { cert_setter: number; cert_closer: number; placements: number }
export type Taches = Record<number, Record<TypeRencontre, boolean>>   // jour 1..7

export interface RencontreDuJour {
  clientId: string; nom: string; type: TypeRencontre; date: string; enRetard: boolean; faite: boolean
}
export interface ObjectifsCsm {
  userId: string; nom: string
  semaine: { debut: string; fin: string; cible: Mesures; reel: Mesures }
  mois: { annee: number; mois: number; cible: Mesures; reel: Mesures; upsell: number }
  taches: Taches
  journee: { jour: string; types: TypeRencontre[]; rencontres: RencontreDuJour[] }
}

const vide = (): Mesures => ({ cert_setter: 0, cert_closer: 0, placements: 0 })
const tachesVides = (): Taches => Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(j => [j, { onboarding: false, m2: false, m3: false, m4: false }]))

/** Les CSM actives (rôle csm ou head_csm). */
export async function listeCsm(db: DB) {
  const { data } = await db.from('profiles').select('id, full_name, active, roles').or('roles.cs.{csm},roles.cs.{head_csm}')
  return ((data ?? []) as Row[]).filter(p => p.active !== false).map(p => ({ id: String(p.id), nom: String(p.full_name ?? 'CSM') }))
}

export async function chargerObjectifsCsm(db: DB, userId: string, nom: string, aujourdhui: string, moisChoisi?: { annee: number; mois: number }): Promise<ObjectifsCsm> {
  const lundi = plus(aujourdhui, -(jourSemaine(aujourdhui) - 1)), dimanche = plus(lundi, 6)
  const annee = moisChoisi?.annee ?? Number(aujourdhui.slice(0, 4)), mois = moisChoisi?.mois ?? Number(aujourdhui.slice(5, 7))

  const [{ data: sem }, { data: goal }, { data: taches }, { data: comms }, { data: clients }] = await Promise.all([
    db.from('objectifs_csm_semaine').select('*').eq('user_id', userId).maybeSingle(),
    db.from('user_goals').select('target_cert_setter, target_cert_closer, target_placement, target_upsell').eq('user_id', userId).eq('year', annee).eq('month', mois).maybeSingle(),
    db.from('taches_csm').select('*').eq('user_id', userId),
    db.from('csm_commissions').select('type, created_at, month, year').eq('csm_id', userId).in('type', ['cert_setter', 'cert_closer', 'placement'])
      .or(`created_at.gte.${plus([lundi, `${annee}-${String(mois).padStart(2, '0')}-01`].sort()[0], -1)}T00:00:00Z,and(year.eq.${annee},month.eq.${mois})`),
    db.from('csm_clients').select('id, name, status, onboarding_date, onboarding_done, m2_date, m2_done, m2_missed, m3_date, m3_done, m3_missed, m4_date, m4_done, m4_missed').eq('csm_id', userId).eq('status', 'active'),
  ])

  const compter = (l: Row[]): Mesures => ({
    cert_setter: l.filter(c => c.type === 'cert_setter').length,
    cert_closer: l.filter(c => c.type === 'cert_closer').length,
    placements: l.filter(c => c.type === 'placement').length,
  })
  const cs = (comms ?? []) as Row[]
  const reelSemaine = compter(cs.filter(c => { const j = jourDe(String(c.created_at)); return j >= lundi && j <= dimanche }))
  const reelMois = compter(cs.filter(c => Number(c.month) === mois && Number(c.year) === annee))

  const t = tachesVides()
  for (const r of (taches ?? []) as Row[]) t[Number(r.jour)] = { onboarding: !!r.onboarding, m2: !!r.m2, m3: !!r.m3, m4: !!r.m4 }
  const types = RENCONTRES.map(r => r.cle).filter(k => t[jourSemaine(aujourdhui)][k])

  // Rencontres du jour pour les types cochés : prévues aujourd'hui, ou passées sans être marquées faites
  const rencontres: RencontreDuJour[] = []
  for (const c of (clients ?? []) as Row[]) {
    for (const k of types) {
      const date = c[`${k}_date`] as string | null
      if (!date) continue
      const faite = !!c[`${k}_done`]
      const manquee = k !== 'onboarding' && !!c[`${k}_missed`]
      if (date === aujourdhui || (date < aujourdhui && !faite && !manquee && date >= plus(aujourdhui, -30))) {
        rencontres.push({ clientId: String(c.id), nom: String(c.name), type: k, date, enRetard: date < aujourdhui, faite })
      }
    }
  }
  rencontres.sort((a, b) => Number(a.faite) - Number(b.faite) || a.date.localeCompare(b.date) || a.nom.localeCompare(b.nom, 'fr'))

  const g = (goal ?? {}) as Row
  return {
    userId, nom,
    semaine: { debut: lundi, fin: dimanche, cible: sem ? { cert_setter: Number(sem.cert_setter), cert_closer: Number(sem.cert_closer), placements: Number(sem.placements) } : vide(), reel: reelSemaine },
    mois: { annee, mois, cible: { cert_setter: Number(g.target_cert_setter ?? 0), cert_closer: Number(g.target_cert_closer ?? 0), placements: Number(g.target_placement ?? 0) }, reel: reelMois, upsell: Number(g.target_upsell ?? 0) },
    taches: t,
    journee: { jour: aujourdhui, types, rencontres },
  }
}
