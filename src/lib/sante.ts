// Santé de l'entreprise : indicateurs mensuels calculés à partir des données du portail.
// Tous les montants sont hors taxes (comme dans cash_entries).

export interface SanteEntree {
  entry_date: string
  client_name: string | null
  client_email: string | null
  montant_courant: number
  collected: number
  close_type: string | null
  notes: string | null
  source_type: 'webi' | 'vsl' | null
  is_refunded: boolean | null
  recurrent: boolean
}
export interface SanteOccurrence { date_attendue: string; montant_attendu: number; montant_recu: number | null; recu: boolean; actif: boolean }
export interface SantePerf { year: number; week_number: number; source_type: 'webi' | 'vsl'; budget: number }
export interface SanteActivite { mois: string; rdv: number; prevus: number; shows: number }
export interface SanteCommission { date: string; montant: number }
export interface SanteEleve { enrollment_date: string | null; opportunite: boolean; certifiee: boolean; remboursee: boolean }

export type Sens = 'haut' | 'bas'          // une hausse est bonne / une baisse est bonne
export type Format = 'argent' | 'nombre' | 'pct' | 'ratio'

export interface Indicateur {
  cle:      string
  titre:    string
  aide:     string                    // une phrase : ce que ça mesure et pourquoi c'est important
  format:   Format
  sens:     Sens
  seuils?:  { bon: number; mauvais: number }   // valeur absolue : bon si meilleur que « bon », mauvais si pire que « mauvais »
  serie:    (number | null)[]         // une valeur par mois, alignée sur `mois`
  mature?:  number                    // nombre de mois récents encore incomplets (taux de remboursement, élèves)
  manque?:  string                    // message si la donnée n'est pas entrée
}

export interface Groupe { titre: string; sousTitre: string; indicateurs: Indicateur[] }
export interface Instantane { titre: string; valeur: number; format: Format; aide: string; ton: 'bon' | 'neutre' | 'mauvais' }

export interface Sante { mois: string[]; groupes: Groupe[]; instantanes: Instantane[] }

const cleMois = (d: string) => d.slice(0, 7)
const div = (a: number, b: number) => (b > 0 ? a / b : null)

/** Lundi de la semaine ISO `w` de l'année `y`, puis on rattache la semaine au mois de son jeudi. */
function moisDeSemaine(y: number, w: number) {
  const j4 = new Date(Date.UTC(y, 0, 4))
  const lundi1 = new Date(j4); lundi1.setUTCDate(j4.getUTCDate() - ((j4.getUTCDay() + 6) % 7))
  const jeudi = new Date(lundi1); jeudi.setUTCDate(lundi1.getUTCDate() + (w - 1) * 7 + 3)
  return jeudi.toISOString().slice(0, 7)
}

export function calculerSante(args: {
  aujourdhui:  string
  nbMois:      number
  entrees:     SanteEntree[]
  occurrences: SanteOccurrence[]
  perfs:       SantePerf[]
  activite:    SanteActivite[]
  commissions: SanteCommission[]
  eleves:      SanteEleve[]
}): Sante {
  const { aujourdhui, nbMois, occurrences, perfs, activite, commissions, eleves } = args
  const entrees = args.entrees.filter(e => !/\btest\b/i.test(e.client_name ?? ''))

  // Liste des mois (du plus ancien au plus récent, le mois en cours inclus)
  const mois: string[] = []
  const d = new Date(aujourdhui.slice(0, 7) + '-01T00:00:00Z')
  for (let i = nbMois - 1; i >= 0; i--) {
    const x = new Date(d); x.setUTCMonth(d.getUTCMonth() - i)
    mois.push(x.toISOString().slice(0, 7))
  }
  const idx = new Map(mois.map((m, i) => [m, i]))
  const zeros = () => mois.map(() => 0)

  // ── Ventes et cash ─────────────────────────────────────────────
  const cash = zeros(), ventes = zeros(), contrats = zeros(), cashVentes = zeros(), rembVentes = zeros()
  const ventesWebi = zeros(), ventesVsl = zeros()
  for (const e of entrees) {
    const i = idx.get(cleMois(e.entry_date)); if (i === undefined) continue
    cash[i] += e.collected ?? 0
    if (e.recurrent) continue
    ventes[i]++; contrats[i] += e.montant_courant ?? 0; cashVentes[i] += e.collected ?? 0
    if (e.is_refunded) rembVentes[i]++
    if (e.source_type === 'webi') ventesWebi[i]++
    if (e.source_type === 'vsl') ventesVsl[i]++
  }

  // ── Dépense pub (Perf hebdo) ───────────────────────────────────
  const pub = zeros(); const pubEntree = mois.map(() => false)
  for (const p of perfs) {
    const i = idx.get(moisDeSemaine(p.year, p.week_number)); if (i === undefined) continue
    pub[i] += Number(p.budget ?? 0)
    if (Number(p.budget) > 0) pubEntree[i] = true
  }
  const siPub = (v: number | null, i: number) => (pubEntree[i] ? v : null)

  // ── Activité de vente ──────────────────────────────────────────
  const rdv = zeros(), prevus = zeros(), shows = zeros()
  for (const a of activite) {
    const i = idx.get(a.mois); if (i === undefined) continue
    rdv[i] += a.rdv; prevus[i] += a.prevus; shows[i] += a.shows
  }

  // ── Versements (récurrents) ────────────────────────────────────
  const attendu = zeros(), recuATemps = zeros()
  let enRetard = 0, aVenir90 = 0
  const dans90 = new Date(Date.parse(aujourdhui + 'T00:00:00Z') + 90 * 86400_000).toISOString().slice(0, 10)
  for (const o of occurrences) {
    if (!o.actif && !o.recu) continue
    if (o.date_attendue < aujourdhui) {
      const i = idx.get(cleMois(o.date_attendue))
      if (i !== undefined) { attendu[i] += o.montant_attendu; if (o.recu) recuATemps[i] += Math.min(o.montant_recu ?? o.montant_attendu, o.montant_attendu) }
      if (!o.recu && o.actif) enRetard += o.montant_attendu
    } else if (!o.recu && o.actif && o.date_attendue <= dans90) aVenir90 += o.montant_attendu
  }

  // ── Commissions ────────────────────────────────────────────────
  const comm = zeros()
  for (const c of commissions) { const i = idx.get(cleMois(c.date)); if (i !== undefined) comm[i] += c.montant }

  // ── Valeur à vie (LTV) : cash total par cliente, selon le mois de sa première vente ──
  const parCliente = new Map<string, { premier: string; total: number }>()
  for (const e of entrees) {
    const k = (e.client_name || e.client_email || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase(); if (!k) continue
    const c = parCliente.get(k) ?? { premier: e.entry_date, total: 0 }
    if (!e.recurrent && e.entry_date < c.premier) c.premier = e.entry_date
    c.total += e.collected ?? 0
    parCliente.set(k, c)
  }
  const ltvSomme = zeros(), ltvN = zeros()
  for (const c of parCliente.values()) {
    const i = idx.get(cleMois(c.premier)); if (i === undefined) continue
    ltvSomme[i] += c.total; ltvN[i]++
  }

  // ── Élèves ─────────────────────────────────────────────────────
  const elN = zeros(), elOpp = zeros(), elCert = zeros()
  for (const el of eleves) {
    if (!el.enrollment_date || el.remboursee) continue
    const i = idx.get(cleMois(el.enrollment_date)); if (i === undefined) continue
    elN[i]++; if (el.opportunite) elOpp[i]++; if (el.certifiee) elCert[i]++
  }

  // CAC sur 3 mois glissants (plus stable), pour le ratio LTV / CAC
  const cac3 = mois.map((_, i) => {
    const r = [i, i - 1, i - 2].filter(j => j >= 0 && pubEntree[j])
    if (!r.length) return null
    return div(r.reduce((s, j) => s + pub[j], 0), r.reduce((s, j) => s + ventes[j], 0))
  })
  // LTV : clientes dont la première vente date de 6 à 18 mois (assez de recul pour les versements)
  const ltvGlissante = mois.map((_, i) => {
    const r = Array.from({ length: 12 }, (_, k) => i - 6 - k).filter(j => j >= 0)
    const n = r.reduce((s, j) => s + ltvN[j], 0)
    return n >= 10 ? r.reduce((s, j) => s + ltvSomme[j], 0) / n : null
  })

  const manquePub = 'Entre la dépense pub (webi et VSL) dans l’onglet Perf hebdo.'
  const groupes: Groupe[] = [
    {
      titre: 'Croissance', sousTitre: 'Est-ce que l’entreprise grandit ?',
      indicateurs: [
        { cle: 'cash', titre: 'Cash encaissé', aide: 'Tout l’argent réellement entré : ventes et versements.', format: 'argent', sens: 'haut', serie: cash },
        { cle: 'contrats', titre: 'Ventes signées', aide: 'Valeur totale des contrats signés dans le mois.', format: 'argent', sens: 'haut', serie: contrats },
        { cle: 'ventes', titre: 'Nombre de ventes', aide: 'Nouvelles clientes, sans les versements.', format: 'nombre', sens: 'haut', serie: ventes },
        { cle: 'panier', titre: 'Valeur moyenne d’une vente', aide: 'Contrats signés ÷ nombre de ventes.', format: 'argent', sens: 'haut', serie: mois.map((_, i) => div(contrats[i], ventes[i])) },
      ],
    },
    {
      titre: 'Acquisition', sousTitre: 'Combien coûte une nouvelle cliente ?',
      indicateurs: [
        { cle: 'pub', titre: 'Dépense pub', aide: 'Webi + VSL, entrée chaque semaine dans Perf hebdo.', format: 'argent', sens: 'bas', serie: mois.map((_, i) => siPub(pub[i], i)), manque: manquePub },
        { cle: 'cac', titre: 'Coût par vente (CAC)', aide: 'Dépense pub ÷ nombre de ventes. Plus c’est bas, mieux c’est.', format: 'argent', sens: 'bas', serie: mois.map((_, i) => siPub(div(pub[i], ventes[i]), i)), manque: manquePub },
        { cle: 'roas', titre: 'Retour sur la pub (ROAS)', aide: 'Cash encaissé à la vente ÷ dépense pub. À 3, chaque 1 $ de pub ramène 3 $.', format: 'ratio', sens: 'haut', seuils: { bon: 3, mauvais: 1.5 }, serie: mois.map((_, i) => siPub(div(cashVentes[i], pub[i]), i)), manque: manquePub },
        { cle: 'cprdv', titre: 'Coût par RDV booké', aide: 'Dépense pub ÷ rendez-vous bookés par les setters.', format: 'argent', sens: 'bas', serie: mois.map((_, i) => siPub(div(pub[i], rdv[i]), i)), manque: manquePub },
        { cle: 'show', titre: 'Taux de présence (show)', aide: 'Rendez-vous où la prospect s’est présentée ÷ rendez-vous prévus.', format: 'pct', sens: 'haut', seuils: { bon: 0.65, mauvais: 0.5 }, serie: mois.map((_, i) => div(shows[i], prevus[i])) },
        { cle: 'close', titre: 'Taux de closing', aide: 'Ventes ÷ shows.', format: 'pct', sens: 'haut', seuils: { bon: 0.3, mauvais: 0.18 }, serie: mois.map((_, i) => div(ventes[i], shows[i])) },
        { cle: 'vsl', titre: 'Part des ventes VSL', aide: 'Ventes VSL ÷ ventes webi + VSL. Montre si on dépend d’une seule source.', format: 'pct', sens: 'haut', serie: mois.map((_, i) => div(ventesVsl[i], ventesWebi[i] + ventesVsl[i])) },
      ],
    },
    {
      titre: 'Qualité des revenus', sousTitre: 'Est-ce que l’argent vendu rentre et reste ?',
      indicateurs: [
        { cle: 'avance', titre: 'Cash encaissé à la vente', aide: 'Part du contrat payée le jour de la vente. Plus c’est haut, moins on dépend des versements.', format: 'pct', sens: 'haut', serie: mois.map((_, i) => div(cashVentes[i], contrats[i])) },
        { cle: 'recouvrement', titre: 'Versements reçus', aide: 'Versements attendus dans le mois et réellement reçus.', format: 'pct', sens: 'haut', seuils: { bon: 0.92, mauvais: 0.85 }, serie: mois.map((_, i) => div(recuATemps[i], attendu[i])) },
        { cle: 'remb', titre: 'Taux de remboursement', aide: 'Ventes du mois remboursées depuis. Les 2 derniers mois peuvent encore monter.', format: 'pct', sens: 'bas', seuils: { bon: 0.05, mauvais: 0.1 }, mature: 2, serie: mois.map((_, i) => div(rembVentes[i], ventes[i])) },
        { cle: 'ltv', titre: 'Valeur à vie d’une cliente (LTV)', aide: 'Cash moyen qu’une cliente rapporte au total, back end inclus (clientes arrivées il y a 6 à 18 mois).', format: 'argent', sens: 'haut', serie: ltvGlissante },
        { cle: 'ltvcac', titre: 'LTV ÷ CAC', aide: 'Ce qu’une cliente rapporte ÷ ce qu’elle coûte à aller chercher. 3 et plus = entreprise en santé.', format: 'ratio', sens: 'haut', seuils: { bon: 3, mauvais: 2 }, serie: mois.map((_, i) => (ltvGlissante[i] && cac3[i] ? ltvGlissante[i]! / cac3[i]! : null)), manque: manquePub },
      ],
    },
    {
      titre: 'Équipe et élèves', sousTitre: 'Est-ce que la croissance est rentable et durable ?',
      indicateurs: [
        { cle: 'comm', titre: 'Commissions ÷ cash', aide: 'Part du cash versée en commissions aux closers et setters.', format: 'pct', sens: 'bas', serie: mois.map((_, i) => div(comm[i], cash[i])) },
        { cle: 'opp', titre: 'Élèves avec accès aux opportunités', aide: 'Élèves inscrites ce mois-là qui ont débloqué les opportunités. Les 3 derniers mois peuvent encore monter.', format: 'pct', sens: 'haut', mature: 3, serie: mois.map((_, i) => div(elOpp[i], elN[i])) },
        { cle: 'cert', titre: 'Élèves certifiées', aide: 'Élèves inscrites ce mois-là qui ont obtenu un certificat setter ou closer.', format: 'pct', sens: 'haut', mature: 3, serie: mois.map((_, i) => div(elCert[i], elN[i])) },
      ],
    },
  ]

  const instantanes: Instantane[] = [
    { titre: 'Versements à venir (90 jours)', valeur: aVenir90, format: 'argent', aide: 'Cash déjà vendu qui doit entrer dans les 3 prochains mois.', ton: 'neutre' },
    { titre: 'Versements en retard', valeur: enRetard, format: 'argent', aide: 'Versements dont la date est passée et qui ne sont pas reçus.', ton: enRetard > 0 ? 'mauvais' : 'bon' },
  ]
  return { mois, groupes, instantanes }
}
