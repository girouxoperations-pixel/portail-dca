// Page Remboursements : combien, combien d'argent, après combien de temps, à quelle étape, pourquoi,
// et chez qui (closer, setter, source, méthode de paiement).

import type { createAdminClient } from '@/lib/supabase/admin'
import { allRows } from '@/lib/supabase/fetchAll'
import { nomCategorie } from '@/lib/remboursementsCommun'

type DB = ReturnType<typeof createAdminClient>
type Row = Record<string, unknown>
const num = (v: unknown) => Number(v ?? 0) || 0
const str = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const plus = (s: string, n: number) => { const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const jours = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)
const mediane = (l: number[]) => { if (!l.length) return null; const s = [...l].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
// Montants affichés avant taxes : la table garde le remboursement taxes incluses (TPS 5 % + TVQ 9,975 %)
const TAXES = 1.14975
const ht = (v: unknown) => Math.round((num(v) / TAXES) * 100) / 100
const recurrent = (e: Row) => e.close_type === 'recurring' || str(e.notes).startsWith('Récurrent') || str(e.notes).startsWith('Versement')

export type Periode = '30' | '90' | 'annee' | 'tout'
export interface Barre { cle: string; nom: string; n: number; montant?: number; total?: number; taux?: number | null }
export interface LigneRemb {
  id: string; client: string; dateVente: string | null; dateRemb: string | null; jours: number | null; etape: string
  montant: number | null; pctPrix: number | null; categorie: string | null; raison: string | null; closer: string; setter: string
}
export interface DonneesRemb {
  periode: Periode; debut: string; fin: string
  n: number; total: number; moyenne: number | null; medianeJours: number | null; pctDix: number | null; pctPrix: number | null
  taux: number | null; ventes: number
  avant: { n: number; total: number }
  nonClasses: number
  delais: Barre[]; etapes: Barre[]; raisons: Barre[]
  closers: Barre[]; setters: Barre[]; sources: Barre[]; methodes: Barre[]
  mois: { mois: string; n: number; montant: number; taux: number | null }[]
  lignes: LigneRemb[]
}

const DELAIS = [
  { cle: '0-3', nom: '0 à 3 jours', max: 3 }, { cle: '4-10', nom: '4 à 10 jours', max: 10 }, { cle: '11-30', nom: '11 à 30 jours', max: 30 },
  { cle: '31-60', nom: '31 à 60 jours', max: 60 }, { cle: '61-92', nom: '61 à 92 jours', max: 92 }, { cle: '93+', nom: 'Plus de 92 jours', max: Infinity },
]
const ETAPES = ['Avant l’onboarding', 'Après l’onboarding', 'Après la 2e rencontre', 'Après la 3e rencontre', 'Après la 4e rencontre']
const METHODE = (m: string) => {
  const x = m.toLowerCase()
  if (!x) return 'Non indiquée'
  if (x.includes('interac')) return 'Interac'
  if (x.includes('créd') || x.includes('cred') || x === 'cc' || x.includes('carte') || x.includes('stripe')) return 'Carte de crédit'
  if (x.includes('alveo') || x.includes('financ')) return 'Financement Alveo'
  return m
}

export async function chargerRemboursements(db: DB, periode: Periode, aujourdhui: string): Promise<DonneesRemb> {
  const debut = periode === '30' ? plus(aujourdhui, -29) : periode === '90' ? plus(aujourdhui, -89) : periode === 'annee' ? `${aujourdhui.slice(0, 4)}-01-01` : '2020-01-01'
  const longueur = jours(debut, aujourdhui) + 1
  const debutAvant = periode === 'tout' ? '2000-01-01' : plus(debut, -longueur)

  const [{ data: profils }, { data: rembs }, ventesR, { data: clients }] = await Promise.all([
    db.from('profiles').select('id, full_name'),
    db.from('remboursements').select('*').order('date_remboursement', { ascending: false }).limit(5000),
    allRows(db.from('cash_entries').select('id, entry_date, client_name, close_type, notes, closed_by, set_by, source_type, methode').gte('entry_date', plus(aujourdhui, -400))),
    db.from('csm_clients').select('id, name, cash_entry_id, onboarding_date, m2_date, m3_date, m4_date, onboarding_done, m2_done, m3_done, m4_done'),
  ])
  const noms = new Map((profils ?? []).map(p => [p.id as string, (p.full_name ?? '?') as string]))
  const prenom = (id: unknown) => (id ? (noms.get(String(id)) ?? '?').split(' ')[0] : 'Non indiquée')

  const tous = (rembs ?? []) as Row[]
  const dans = (r: Row) => { const d = str(r.date_remboursement || r.date_vente); return d >= debut && d <= aujourdhui }
  const liste = tous.filter(dans)
  const avantL = tous.filter(r => { const d = str(r.date_remboursement); return d >= debutAvant && d < debut })

  // Étape atteinte au moment du remboursement
  const parCe = new Map<string, Row>(), parId = new Map<string, Row>(), parNom = new Map<string, Row>()
  for (const c of (clients ?? []) as Row[]) { parId.set(str(c.id), c); if (c.cash_entry_id) parCe.set(str(c.cash_entry_id), c); parNom.set(norm(str(c.name)), c) }
  const etapeDe = (r: Row) => {
    const c = parId.get(str(r.csm_client_id)) ?? parCe.get(str(r.cash_entry_id)) ?? parNom.get(norm(str(r.client_name)))
    if (!c) return 'Inconnue'
    const fin = str(r.date_remboursement) || '9999'
    const fait = (d: unknown, ok: unknown) => (d ? str(d) <= fin : !!ok && !r.date_remboursement)
    if (fait(c.m4_date, c.m4_done)) return ETAPES[4]
    if (fait(c.m3_date, c.m3_done)) return ETAPES[3]
    if (fait(c.m2_date, c.m2_done)) return ETAPES[2]
    if (fait(c.onboarding_date, c.onboarding_done)) return ETAPES[1]
    return ETAPES[0]
  }

  const lignes: LigneRemb[] = liste.map(r => {
    const j = r.date_vente && r.date_remboursement ? Math.max(0, jours(str(r.date_vente), str(r.date_remboursement))) : null
    const prix = num(r.montant_vente)
    return {
      id: str(r.id), client: str(r.client_name), dateVente: (r.date_vente as string) ?? null, dateRemb: (r.date_remboursement as string) ?? null, jours: j,
      etape: etapeDe(r), montant: r.montant_rembourse === null ? null : ht(r.montant_rembourse),
      pctPrix: prix > 0 && r.montant_rembourse !== null ? Math.min(1.5, ht(r.montant_rembourse) / prix) : null,
      categorie: (r.categorie as string) ?? null, raison: (r.raison as string) ?? null, closer: prenom(r.closer_id), setter: prenom(r.setter_id),
    }
  })

  const montants = lignes.filter(l => l.montant !== null).map(l => l.montant as number)
  const total = montants.reduce((s, x) => s + x, 0)
  const delaisL = lignes.filter(l => l.jours !== null).map(l => l.jours as number)
  const pcts = lignes.filter(l => l.pctPrix !== null).map(l => l.pctPrix as number)

  // Taux : parmi les ventes faites dans la période, combien ont été remboursées
  const ventes = ((ventesR.data ?? []) as Row[]).filter(e => !recurrent(e) && !str(e.client_name).toLowerCase().startsWith('alveo'))
  const ventesP = ventes.filter(e => str(e.entry_date) >= debut && str(e.entry_date) <= aujourdhui)
  const rembourseeP = (e: Row) => e.close_type === 'refund'
  const tauxPar = (cle: (e: Row) => string, nomDe: (k: string) => string): Barre[] => {
    const m = new Map<string, { n: number; total: number }>()
    for (const e of ventesP) { const k = cle(e); const x = m.get(k) ?? { n: 0, total: 0 }; x.total++; if (rembourseeP(e)) x.n++; m.set(k, x) }
    return [...m.entries()].map(([k, x]) => ({ cle: k, nom: nomDe(k), n: x.n, total: x.total, taux: x.total ? x.n / x.total : null }))
      .filter(b => b.total >= 3).sort((a, b) => (b.taux ?? 0) - (a.taux ?? 0))
  }

  const compte = (cles: string[], f: (l: LigneRemb) => string): Barre[] => cles.map(c => {
    const l = lignes.filter(x => f(x) === c)
    return { cle: c, nom: c, n: l.length, montant: l.reduce((s, x) => s + (x.montant ?? 0), 0) }
  })
  const raisonsCles = [...new Set(lignes.map(l => l.categorie ?? ''))]
  const raisons = raisonsCles.map(c => {
    const l = lignes.filter(x => (x.categorie ?? '') === c)
    return { cle: c || 'non_classe', nom: nomCategorie(c || null), n: l.length, montant: l.reduce((s, x) => s + (x.montant ?? 0), 0) }
  }).sort((a, b) => (a.cle === 'non_classe' ? 1 : b.cle === 'non_classe' ? -1 : b.n - a.n))

  // 12 derniers mois
  const mois: DonneesRemb['mois'] = []
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(Number(aujourdhui.slice(0, 4)), Number(aujourdhui.slice(5, 7)) - 1 - i, 1)).toISOString().slice(0, 7)
    const r = tous.filter(x => str(x.date_remboursement).startsWith(d))
    const v = ventes.filter(e => str(e.entry_date).startsWith(d))
    mois.push({ mois: d, n: r.length, montant: r.reduce((s, x) => s + ht(x.montant_rembourse), 0), taux: v.length ? v.filter(rembourseeP).length / v.length : null })
  }

  return {
    periode, debut, fin: aujourdhui,
    n: lignes.length, total, moyenne: montants.length ? total / montants.length : null,
    medianeJours: mediane(delaisL), pctDix: delaisL.length ? delaisL.filter(j => j <= 10).length / delaisL.length : null,
    pctPrix: pcts.length ? pcts.reduce((s, x) => s + x, 0) / pcts.length : null,
    taux: ventesP.length ? ventesP.filter(rembourseeP).length / ventesP.length : null, ventes: ventesP.length,
    avant: { n: avantL.length, total: avantL.reduce((s, x) => s + ht(x.montant_rembourse), 0) },
    nonClasses: lignes.filter(l => !l.categorie).length,
    delais: DELAIS.map(d => ({ cle: d.cle, nom: d.nom, n: delaisL.filter(j => j <= d.max && j > (DELAIS[DELAIS.indexOf(d) - 1]?.max ?? -1)).length })),
    etapes: compte([...ETAPES, 'Inconnue'], l => l.etape).filter(b => b.cle !== 'Inconnue' || b.n > 0),
    raisons,
    closers: tauxPar(e => str(e.closed_by), k => prenom(k || null)),
    setters: tauxPar(e => str(e.set_by), k => prenom(k || null)),
    sources: tauxPar(e => str(e.source_type), k => (k === 'webi' ? 'Webinaire' : k === 'vsl' ? 'VSL' : 'Non indiquée')),
    methodes: tauxPar(e => METHODE(str(e.methode)), k => k),
    mois, lignes,
  }
}
