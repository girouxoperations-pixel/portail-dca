// Clientes à risque : calcul dans la base (fonction clientes_a_risque) + dernières relances des CSM.
import type { createAdminClient } from '@/lib/supabase/admin'

type DB = ReturnType<typeof createAdminClient>
export type Niveau = 'rouge' | 'orange' | 'jaune' | 'ok'

export interface ClienteRisque {
  id: string; nom: string; csmId: string | null; csmNom: string | null; jour: number; email: string | null
  derniereConnexion: string | null; joursSansConnexion: number | null; participation: number
  niveau: Niveau; score: number; raisons: { niveau: Niveau; texte: string }[]
  relance: { le: string; par: string | null; note: string | null } | null
  contactGhl: string | null; telephone: string | null
}

export async function chargerRisques(db: DB): Promise<{ clientes: ClienteRisque[]; synchro: string | null }> {
  const [{ data, error }, { data: contacts }, { data: synchro }] = await Promise.all([
    db.rpc('clientes_a_risque'),
    db.from('risque_contacts').select('csm_client_id, le, note, par, profiles:par(full_name)').gte('le', new Date(Date.now() - 30 * 86_400_000).toISOString()).order('le', { ascending: false }),
    db.from('circle_membres').select('synchro_le').order('synchro_le', { ascending: false }).limit(1).maybeSingle(),
  ])
  if (error) throw new Error(error.message)
  const dernier = new Map<string, ClienteRisque['relance']>()
  for (const c of (contacts ?? []) as any[]) {
    if (dernier.has(c.csm_client_id)) continue
    const p = Array.isArray(c.profiles) ? c.profiles[0] : c.profiles
    dernier.set(c.csm_client_id, { le: c.le, par: p?.full_name ?? null, note: c.note ?? null })
  }
  const ids = ((data ?? []) as any[]).map(r => r.id)
  const [rdv, tels] = await Promise.all([
    enLots(ids, l => db.from('csm_rdv_ghl').select('client_id, contact_id').in('client_id', l).not('contact_id', 'is', null)),
    enLots(ids, l => db.from('csm_clients').select('id, phone').in('id', l)),
  ])
  const contact = new Map<string, string>(((rdv ?? []) as any[]).map(x => [x.client_id, x.contact_id]))
  const telGhl = await telephonesGhl(db, [...contact.values()])
  const tel = new Map<string, string | null>(((tels ?? []) as any[]).map(x => [x.id, x.phone || telGhl.get(contact.get(x.id) ?? '') || null]))
  const clientes = ((data ?? []) as any[]).map(r => ({
    id: r.id, nom: r.nom, csmId: r.csm_id, csmNom: r.csm_nom, jour: r.jour, email: r.email,
    derniereConnexion: r.derniere_connexion, joursSansConnexion: r.jours_sans_connexion, participation: r.participation ?? 0,
    niveau: r.niveau as Niveau, score: r.score, raisons: r.raisons ?? [], relance: dernier.get(r.id) ?? null,
    contactGhl: contact.get(r.id) ?? null, telephone: tel.get(r.id) ?? null,
  }))
  return { clientes, synchro: synchro?.synchro_le ?? null }
}

/** Relancée dans les 3 derniers jours : on la garde dans la liste, mais en bas. */
export const relanceeRecemment = (c: ClienteRisque) => !!c.relance && Date.now() - new Date(c.relance.le).getTime() < 3 * 86_400_000

export const NOM_NIVEAU: Record<Niveau, string> = { rouge: 'À appeler', orange: 'À surveiller', jaune: 'Léger', ok: 'Tout va bien' }
export const PASTILLE_NIVEAU: Record<Niveau, string> = { rouge: 'bg-[#ff3b30]', orange: 'bg-[#ff9500]', jaune: 'bg-[#ffcc00]', ok: 'bg-[#34c759]' }
export const normNom = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[-\s]+/g, ' ').trim()

export interface RisqueCliente { id: string; nom: string; csmNom: string | null; niveau: Niveau; jour: number; raisons: { niveau: Niveau; texte: string }[]; derniereConnexion: string | null; contactGhl?: string | null; telephone?: string | null }

/** Niveau de risque de quelques clientes (par nom). Seules les clientes actives dans leurs 92 jours en ont un. */
export async function risqueDe(db: DB, noms: string[]): Promise<Map<string, RisqueCliente>> {
  const m = new Map<string, RisqueCliente>()
  const liste = [...new Set(noms.filter(Boolean))]
  if (!liste.length) return m
  const { data } = await db.rpc('clientes_a_risque', { p_noms: liste })
  for (const r of (data ?? []) as any[]) {
    const k = normNom(r.nom ?? '')
    const avant = m.get(k)
    if (avant && avant.jour <= r.jour) continue // deux fiches au même nom : on garde l'inscription la plus récente
    m.set(k, { id: r.id, nom: r.nom, csmNom: r.csm_nom, niveau: r.niveau, jour: r.jour, raisons: r.raisons ?? [], derniereConnexion: r.derniere_connexion })
  }
  const ids = [...m.values()].map(r => r.id)
  if (ids.length) {
    const [{ data: rdv }, { data: tels }] = await Promise.all([
      db.from('csm_rdv_ghl').select('client_id, contact_id').in('client_id', ids).not('contact_id', 'is', null),
      db.from('csm_clients').select('id, phone').in('id', ids),
    ])
    const telGhl = await telephonesGhl(db, ((rdv ?? []) as any[]).map(x => x.contact_id))
    for (const r of m.values()) {
      r.contactGhl = ((rdv ?? []) as any[]).find(x => x.client_id === r.id)?.contact_id ?? null
      r.telephone = ((tels ?? []) as any[]).find(x => x.id === r.id)?.phone || telGhl.get(r.contactGhl ?? '') || null
    }
  }
  return m
}

/** Téléphones des contacts GHL déjà synchronisés (ghl_contacts_csm). */
async function telephonesGhl(db: DB, contactIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(contactIds.filter(Boolean))]
  if (!ids.length) return new Map()
  const data = await enLots(ids, l => db.from('ghl_contacts_csm').select('contact_id, telephone').in('contact_id', l))
  return new Map((data as any[]).filter(x => x.telephone).map(x => [x.contact_id, x.telephone]))
}

/** Requêtes « in (...) » par lots de 60, pour ne pas dépasser la longueur d'adresse permise. */
async function enLots(ids: string[], q: (lot: string[]) => PromiseLike<{ data: any[] | null }>): Promise<any[]> {
  const lots: string[][] = []
  for (let i = 0; i < ids.length; i += 60) lots.push(ids.slice(i, i + 60))
  const res = await Promise.all(lots.map(l => q(l)))
  return res.flatMap(r => r.data ?? [])
}
