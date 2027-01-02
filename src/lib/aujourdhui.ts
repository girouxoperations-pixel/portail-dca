// « Aujourd'hui » (admins) : cash et sa provenance, deals, RDV bookés par setter, appels des closers et ce qui reste à venir.
import { allRows } from '@/lib/supabase/fetchAll'
import type { createAdminClient } from '@/lib/supabase/admin'
import { DEBUT_JOUR_STANDARD, type RoleVente } from '@/lib/objectifs'
import { debutJour } from '@/lib/planEquipe'
import { enConge } from '@/lib/conges'
import { chargerHabitudes, type Habitudes } from '@/lib/habitudes'

type DB = ReturnType<typeof createAdminClient>
const num = (v: unknown) => Number(v ?? 0) || 0
const plus = (s: string, n: number) => { const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }

export type Provenance = 'Nouvelles ventes, webinaire' | 'Nouvelles ventes, VSL' | 'Nouvelles ventes, autre' | 'Versements récurrents' | 'Alveo'
export interface PaiementJour { id: string; client: string; montant: number; provenance: Provenance; closer: string | null; setter: string | null }
export interface DealJour { id: string; client: string; closer: string | null; setter: string | null; valeur: number; paye: number; source: string | null }
export interface SetterJour { id: string; nom: string; rdv: number; cible: number; rebook: number; appels: number; contacts: number; confirmations: number }
export interface AppelJour { id: string; debut: string; prospect: string; closer: string | null; setter: string | null; absente: boolean; confirme: boolean }
export interface Aujourdhui {
  jour: string; maintenant: string; jourWebi: boolean
  cash: { total: number; paiements: PaiementJour[] }
  deals: DealJour[]; cibleDeals: number; closersEnConge: boolean
  setters: SetterJour[]
  appels: AppelJour[]; annules: number
  attendus: { client: string; montant: number }[]      // versements prévus aujourd'hui, pas encore reçus
  closers: string[]                                    // toutes les closers actives, même sans appel
  prochaine: { jour: string; rdv: number; parCloser: { nom: string; rdv: number }[] } | null   // prochain jour avec des RDV confirmés
  agendaMaj: string | null
  habitudes: Habitudes | null                          // une journée normale ; null si l'historique n'a pas pu être lu
}

interface Vente {
  id: string; client_name: string | null; montant_courant: number | null; collected: number | null
  close_type: string | null; source_type: string | null; notes: string | null; closed_by: string | null; set_by: string | null
}
const estAlveo = (e: Pick<Vente, 'client_name'>) => (e.client_name ?? '').trim().toLowerCase().startsWith('alveo')
const estRecurrent = (e: Pick<Vente, 'close_type' | 'notes'>) => e.close_type === 'recurring' || !!e.notes?.startsWith('Récurrent') || !!e.notes?.startsWith('Versement')
const estDeal = (e: Pick<Vente, 'client_name' | 'close_type' | 'notes'>) => !estAlveo(e) && !estRecurrent(e) && e.close_type !== 'refund'

export function provenanceDe(e: Vente): Provenance {
  if (estAlveo(e)) return 'Alveo'
  if (estRecurrent(e)) return 'Versements récurrents'
  return e.source_type === 'webi' ? 'Nouvelles ventes, webinaire' : e.source_type === 'vsl' ? 'Nouvelles ventes, VSL' : 'Nouvelles ventes, autre'
}

export async function chargerAujourdhui(db: DB, jour: string, membres: { id: string; nom: string; role: RoleVente }[]): Promise<Aujourdhui> {
  const S = debutJour(jour), E = debutJour(plus(jour, 1))
  const ids = membres.map(m => m.id)
  const [ventesR, settersR, rdvR, objR, occR, suiteR, nomsR, majR, habitudes] = await Promise.all([
    allRows(db.from('cash_entries').select('id, client_name, montant_courant, collected, close_type, source_type, notes, closed_by, set_by').eq('entry_date', jour).eq('is_refunded', false).order('created_at', { ascending: false })),
    db.from('setter_entries').select('user_id, rdv_booked, rebook, attempts, contacts, confirmations').eq('entry_date', jour),
    db.from('rdv_closers').select('id, debut, prospect, statut, closer_id, setter_id').gte('debut', S).lt('debut', E).order('debut'),
    db.from('objectifs_vente').select('user_id, debut, ventes, rdv').eq('periode', 'jour').in('debut', [jour, DEBUT_JOUR_STANDARD]).in('user_id', ids),
    db.from('recurring_occurrences').select('montant_attendu, recurring_deals!inner(client_name, actif, annule_le, rembourse_le)').eq('date_attendue', jour).eq('recu', false),
    allRows(db.from('rdv_closers').select('debut, closer_id').gte('debut', E).lt('debut', debutJour(plus(jour, 15))).eq('statut', 'confirmed').order('debut')),
    db.from('profiles').select('id, full_name'),
    db.from('rdv_closers').select('maj').order('maj', { ascending: false }).limit(1).maybeSingle(),
    chargerHabitudes(db, jour, estDeal).catch(e => { console.error('chargerHabitudes', e); return null }),
  ])
  const erreur = [ventesR, settersR, rdvR, objR, occR, suiteR, nomsR].map(r => r.error).find(Boolean)
  if (erreur) throw new Error(erreur.message)

  const noms = new Map((nomsR.data ?? []).map(p => [p.id as string, ((p.full_name ?? '') as string).split(' ')[0]]))
  const nom = (id: string | null) => (id ? noms.get(id) || null : null)
  const cible = (id: string, champ: 'ventes' | 'rdv') => {
    const l = (objR.data ?? []).filter(o => o.user_id === id)
    return num((l.find(o => o.debut === jour) ?? l.find(o => o.debut === DEBUT_JOUR_STANDARD))?.[champ])
  }

  const ventes = (ventesR.data ?? []) as Vente[]
  const paiements = ventes.filter(e => num(e.collected) !== 0).map((e): PaiementJour => ({
    id: e.id, client: e.client_name?.trim() || 'Cliente', montant: num(e.collected), provenance: provenanceDe(e), closer: nom(e.closed_by), setter: nom(e.set_by),
  })).sort((a, b) => b.montant - a.montant)
  const deals = ventes.filter(estDeal).map((e): DealJour => ({
    id: e.id, client: e.client_name?.trim() || 'Cliente', closer: nom(e.closed_by), setter: nom(e.set_by), valeur: num(e.montant_courant), paye: num(e.collected),
    source: e.source_type === 'webi' ? 'Webinaire' : e.source_type === 'vsl' ? 'VSL' : null,
  }))

  const setters = membres.filter(m => m.role === 'setter').map((m): SetterJour => {
    const l = (settersR.data ?? []).filter(e => e.user_id === m.id)
    const s = (k: 'rdv_booked' | 'rebook' | 'attempts' | 'contacts' | 'confirmations') => l.reduce((t, e) => t + num(e[k]), 0)
    return { id: m.id, nom: m.nom.split(' ')[0], rdv: s('rdv_booked'), cible: cible(m.id, 'rdv'), rebook: s('rebook'), appels: s('attempts'), contacts: s('contacts'), confirmations: s('confirmations') }
  }).sort((a, b) => b.rdv - a.rdv || a.nom.localeCompare(b.nom, 'fr'))

  const rdv = rdvR.data ?? []
  const jourDe = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date(iso))
  const suivants = (suiteR.data ?? []) as { debut: string; closer_id: string | null }[]
  const suite = suivants.filter(r => jourDe(r.debut) === jourDe(suivants[0].debut))
  const closers = membres.filter(m => m.role === 'closer')
  const attendus = (occR.data ?? []).flatMap(o => {
    const d = (Array.isArray(o.recurring_deals) ? o.recurring_deals[0] : o.recurring_deals) as { client_name: string; actif: boolean; annule_le: string | null; rembourse_le: string | null } | undefined
    return d && d.actif && !d.annule_le && !d.rembourse_le ? [{ client: d.client_name.trim(), montant: num(o.montant_attendu) }] : []
  })
  const dow = new Date(jour + 'T00:00:00Z').getUTCDay()
  return {
    jour, maintenant: new Date().toISOString(), jourWebi: dow === 1 || dow === 2,
    cash: { total: paiements.reduce((t, p) => t + p.montant, 0), paiements },
    deals, closersEnConge: enConge('closer', jour), cibleDeals: enConge('closer', jour) ? 0 : membres.filter(m => m.role === 'closer').reduce((t, m) => t + cible(m.id, 'ventes'), 0),
    setters,
    appels: rdv.filter(r => r.statut !== 'cancelled').map(r => ({ id: r.id, debut: r.debut, prospect: r.prospect?.trim() || 'Prospect', closer: nom(r.closer_id), setter: nom(r.setter_id), absente: r.statut === 'noshow', confirme: r.statut === 'confirmed' })),
    annules: rdv.filter(r => r.statut === 'cancelled').length,
    attendus,
    closers: closers.map(m => m.nom.split(' ')[0]),
    prochaine: suite.length ? {
      jour: jourDe(suite[0].debut), rdv: suite.length,
      parCloser: closers.map(m => ({ nom: m.nom.split(' ')[0], rdv: suite.filter(r => r.closer_id === m.id).length })).sort((a, b) => b.rdv - a.rdv || a.nom.localeCompare(b.nom, 'fr')),
    } : null,
    agendaMaj: majR.data?.maj ?? null,
    habitudes,
  }
}
