// Onglet « Perdus » : ce que chaque cliente a payé en tout, ce qui reste, et son accès à Circle.
import { allRows } from '@/lib/supabase/fetchAll'
import type { createAdminClient } from '@/lib/supabase/admin'

type DB = ReturnType<typeof createAdminClient>

export interface SuiviPerdu {
  paye: number | null                 // tout ce qu'elle a payé, vente et versements (avant taxes) ; null = vente introuvable
  reste: number | null                // prix de vente moins ce qu'elle a payé
  acces: 'oui' | 'non' | 'inconnu'    // accès à Circle ; inconnu = pas de courriel ou synchro indisponible
  derniereVisite: string | null
}

const cle = (s: string | null | undefined) => (s ?? '').trim().toLowerCase()
/** La synchro n'efface pas les membres supprimées de Circle : une ligne en retard sur la dernière synchro = plus membre. */
const DELAI_SYNCHRO = 3 * 3_600_000

export async function chargerPerdus(db: DB, deals: { id: string; client_name: string; client_email?: string | null; is_backend?: boolean | null }[]): Promise<Record<string, SuiviPerdu>> {
  if (!deals.length) return {}
  const noms = [...new Set(deals.flatMap(d => [d.client_name, d.client_name.trim()]))]
  const [{ data: cash, error }, { data: csm }, { data: derniere }] = await Promise.all([
    allRows(db.from('cash_entries').select('client_name, client_email, montant_courant, collected, is_refunded').in('client_name', noms)),
    db.from('csm_clients').select('name, email').in('name', noms).not('email', 'is', null),
    db.from('circle_membres').select('synchro_le').order('synchro_le', { ascending: false }).limit(1).maybeSingle(),
  ])
  if (error) throw new Error('Impossible de lire les paiements des clientes perdues')

  const lignes = (cash ?? []) as { client_name: string; client_email: string | null; montant_courant: number | null; collected: number | null; is_refunded: boolean | null }[]
  const courriels = new Map<string, string[]>()
  for (const d of deals) {
    const k = cle(d.client_name)
    courriels.set(d.id, [...new Set([
      d.client_email, ...lignes.filter(c => cle(c.client_name) === k).map(c => c.client_email),
      ...(csm ?? []).filter(c => cle(c.name) === k).map(c => c.email as string),
    ].filter(Boolean).map(e => e!.trim()))])
  }
  const tous = [...new Set([...courriels.values()].flat().flatMap(e => [e, e.toLowerCase()]))]
  const { data: membres, error: errCircle } = tous.length
    ? await db.from('circle_membres').select('email, actif, derniere_connexion, synchro_le').in('email', tous)
    : { data: [], error: null }
  const synchro = derniere?.synchro_le ? Date.parse(derniere.synchro_le) : null

  return Object.fromEntries(deals.map((d): [string, SuiviPerdu] => {
    const siens = lignes.filter(c => cle(c.client_name) === cle(d.client_name) && !c.is_refunded)
    const prix = siens.reduce((t, c) => t + Number(c.montant_courant ?? 0), 0)
    const paye = siens.reduce((t, c) => t + Number(c.collected ?? 0), 0)
    const connu = prix > 0 && !d.is_backend
    const mails = (courriels.get(d.id) ?? []).map(e => e.toLowerCase())
    const comptes = (membres ?? []).filter(m => mails.includes(cle(m.email)))
    const ouvert = comptes.find(m => m.actif && synchro !== null && synchro - Date.parse(m.synchro_le) < DELAI_SYNCHRO)
    const visites = comptes.map(m => m.derniere_connexion as string | null).filter(Boolean).sort() as string[]
    return [d.id, {
      paye: connu ? paye : null, reste: connu ? Math.max(0, Math.round((prix - paye) * 100) / 100) : null,
      acces: !mails.length || synchro === null || errCircle ? 'inconnu' : ouvert ? 'oui' : 'non',
      derniereVisite: visites.at(-1) ?? null,
    }]
  }))
}
