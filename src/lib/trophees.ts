// Gamification de la page Objectifs : trophées, records personnels et « prochaine action ».
// Tout est calculé à partir des données déjà chargées : rien n'est stocké.

import { fenetre, cibleDe, reelDe, type BlocObjectif, type JourKPI, type ObjectifRow, type RoleVente } from '@/lib/objectifs'

export interface Trophee {
  cle:      string
  titre:    string
  detail:   string
  icone:    string          // emoji sobre
  obtenu:   boolean
  quand?:   string          // date (YYYY-MM-DD) où il a été débloqué, si connue
  progres?: number          // 0 à 1 pour un trophée pas encore obtenu
}

export interface RecordPerso {
  cle:     string
  titre:   string
  valeur:  number
  format:  'argent' | 'nombre'
  date:    string           // début de la journée, semaine ou mois du record
  periode: 'jour' | 'semaine' | 'mois'
  nouveau: boolean          // battu pendant la semaine en cours
}

const d = (s: string) => new Date(s + 'T00:00:00Z')
const iso = (x: Date) => x.toISOString().slice(0, 10)
const lundi = (s: string) => { const x = d(s); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return iso(x) }

// ── Trophées ───────────────────────────────────────────────────────────

const CLUBS = [100_000, 250_000, 500_000, 1_000_000]

export function calculerTrophees(args: {
  role:       RoleVente
  jours:      JourKPI[]                       // objectif du jour atteint ou non, sur l'année
  cashAnnee:  number
  ventesMois: number
  moisAtteints: { mois: string; atteint: boolean }[]
  annee:      number
}): Trophee[] {
  const { jours, cashAnnee, ventesMois, moisAtteints, annee, role } = args

  // Semaines parfaites : au moins 4 jours comptés dans la semaine, tous atteints
  const parSemaine = new Map<string, JourKPI[]>()
  for (const j of jours) {
    const l = lundi(j.date)
    parSemaine.set(l, [...(parSemaine.get(l) ?? []), j])
  }
  const parfaites = [...parSemaine.entries()].filter(([, js]) => js.length >= 4 && js.every(j => j.atteint)).map(([l]) => l)

  // Séries
  let cur = 0, meilleure = 0
  const atteinteA: Record<number, string> = {}
  for (const j of jours) {
    cur = j.atteint ? cur + 1 : 0
    if (cur > meilleure) meilleure = cur
    for (const n of [5, 10, 20]) if (cur === n && !atteinteA[n]) atteinteA[n] = j.date
  }

  const mois = moisAtteints.filter(m => m.atteint)
  const t: Trophee[] = [
    { cle: 'premier', titre: role === 'closer' ? 'Premier deal du mois' : 'Première vente settée du mois', detail: 'Lance ton mois', icone: '🚀', obtenu: ventesMois > 0, progres: ventesMois > 0 ? 1 : 0 },
    { cle: 'semaine', titre: 'Semaine parfaite', detail: `Objectif du jour atteint chaque jour d'une semaine${parfaites.length > 1 ? ` · ×${parfaites.length}` : ''}`, icone: '⭐', obtenu: parfaites.length > 0, quand: parfaites.at(-1) },
    ...[5, 10, 20].map(n => ({
      cle: `serie${n}`, titre: `Série de ${n}`, detail: `${n} jours d'affilée à l'objectif`, icone: n === 5 ? '🔥' : n === 10 ? '⚡' : '💎',
      obtenu: meilleure >= n, quand: atteinteA[n], progres: Math.min(1, meilleure / n),
    })),
    { cle: 'mois', titre: 'Mois atteint', detail: `Objectif de cash du mois atteint${mois.length > 1 ? ` · ×${mois.length}` : ''}`, icone: '🏆', obtenu: mois.length > 0 },
    ...CLUBS.map(c => ({
      cle: `club${c}`, titre: `Club ${c >= 1_000_000 ? '1 M' : `${c / 1000} k`}`, detail: `${c.toLocaleString('fr-CA')} $ de cash collecté en ${annee}`, icone: c >= 1_000_000 ? '👑' : c >= 500_000 ? '💜' : c >= 250_000 ? '🥇' : '🥈',
      obtenu: cashAnnee >= c, progres: Math.min(1, cashAnnee / c),
    })),
  ]
  return t
}

/** Mois de l'année (jusqu'au mois en cours) : objectif de cash atteint ou non. */
export function moisAtteints(
  data: Parameters<typeof reelDe>[0], membre: { id: string; nom: string; role: RoleVente }, rows: ObjectifRow[], annee: number, aujourdhui: string,
) {
  const liste: { mois: string; atteint: boolean }[] = []
  for (let m = 1; m <= 12; m++) {
    const debut = `${annee}-${String(m).padStart(2, '0')}-01`
    if (debut > aujourdhui) break
    const f = fenetre('mois', debut, aujourdhui)
    const { cible } = cibleDe(f, rows)
    if (!cible.cash) continue
    const fini = f.fin < aujourdhui
    const reel = reelDe(data, f, membre, aujourdhui)
    if (reel.cash >= cible.cash || fini) liste.push({ mois: debut, atteint: reel.cash >= cible.cash })
  }
  return liste
}

// ── Records personnels (depuis toujours) ───────────────────────────────

export function calculerRecords(args: {
  role:       RoleVente
  ventes:     { entry_date: string; collected: number | null; recurrent: boolean }[]
  rdvParJour: { entry_date: string; rdv: number }[]
  aujourdhui: string
}): RecordPerso[] {
  const { role, ventes, rdvParJour, aujourdhui } = args
  const debutSemaine = lundi(aujourdhui)
  const somme = (cle: (s: string) => string) => {
    const m = new Map<string, number>()
    for (const v of ventes) m.set(cle(v.entry_date), (m.get(cle(v.entry_date)) ?? 0) + (v.collected ?? 0))
    return m
  }
  const meilleur = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]

  const recs: RecordPerso[] = []
  const pousser = (cle: string, titre: string, m: Map<string, number>, format: RecordPerso['format'], periode: RecordPerso['periode']) => {
    const b = meilleur(m)
    if (!b || !b[1]) return
    const fin = periode === 'jour' ? b[0] : periode === 'semaine' ? iso(new Date(d(b[0]).getTime() + 6 * 86_400_000)) : `${b[0].slice(0, 7)}-31`
    recs.push({ cle, titre, valeur: b[1], format, date: b[0], periode, nouveau: fin >= debutSemaine })
  }

  pousser('jour', 'Meilleure journée', somme(s => s), 'argent', 'jour')
  pousser('semaine', 'Meilleure semaine', somme(lundi), 'argent', 'semaine')
  pousser('mois', 'Meilleur mois', somme(s => `${s.slice(0, 7)}-01`), 'argent', 'mois')

  if (role === 'closer') {
    const deals = new Map<string, number>()
    for (const v of ventes) if (!v.recurrent) deals.set(v.entry_date, (deals.get(v.entry_date) ?? 0) + 1)
    pousser('deals', 'Plus de deals en une journée', deals, 'nombre', 'jour')
  } else {
    const rdv = new Map<string, number>()
    for (const r of rdvParJour) rdv.set(r.entry_date, (rdv.get(r.entry_date) ?? 0) + r.rdv)
    pousser('rdv', 'Plus de RDV en une journée', rdv, 'nombre', 'jour')
  }
  return recs
}

// ── Prochaine action ───────────────────────────────────────────────────

const fmt = (n: number) => new Intl.NumberFormat('fr-CA', { maximumFractionDigits: 0 }).format(Math.ceil(n))
const argent = (n: number) => new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(Math.ceil(n))

export function prochaineAction(blocs: BlocObjectif[], role: RoleVente): string | null {
  const jour = blocs.find(b => b.fenetre.periode === 'jour')
  const sem = blocs.find(b => b.fenetre.periode === 'semaine')
  const mois = blocs.find(b => b.fenetre.periode === 'mois')

  if (jour) {
    const dow = d(jour.fenetre.debut).getUTCDay()
    const [reel, cible, mot] = role === 'closer'
      ? [jour.reel.ventes, jour.cible.ventes, 'deal']
      : dow === 1 || dow === 2
        ? [jour.reel.confirmations, jour.cible.confirmations, 'confirmation']
        : [jour.reel.rdv, jour.cible.rdv, 'RDV']
    if (cible > 0 && reel < cible) {
      const reste = cible - reel
      return `Encore ${fmt(reste)} ${mot}${reste > 1 && mot !== 'RDV' ? 's' : ''} pour fermer ton anneau du jour.`
    }
    if (cible > 0 && reel >= cible) {
      if (sem && sem.cible.cash > sem.reel.cash) return `Anneau du jour fermé 🎉 Il te reste ${argent(sem.cible.cash - sem.reel.cash)} pour fermer ta semaine.`
      return 'Anneau du jour fermé 🎉 Continue sur ta lancée.'
    }
  }
  if (sem && sem.cible.cash > sem.reel.cash) return `Il te reste ${argent(sem.cible.cash - sem.reel.cash)} pour fermer ton anneau de la semaine.`
  if (mois && mois.cible.cash > mois.reel.cash) return `Il te reste ${argent(mois.cible.cash - mois.reel.cash)} pour fermer ton anneau du mois.`
  if (mois && mois.cible.cash > 0) return 'Tous tes anneaux sont fermés. Incroyable 👑'
  return null
}
