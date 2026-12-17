import { redirect }          from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { profilDepot }       from '@/lib/depot'
import { todayQC }           from '@/lib/dates'
import DepotListe, { type Virement } from '@/components/depot/DepotListe'
import { allRows } from '@/lib/supabase/fetchAll'

// Virements Interac reçus mais pas encore déposés : la facture part quand le dépôt est confirmé.
export default async function DepotPage() {
  const moi = await profilDepot()
  if (!moi) redirect('/dashboard')

  const db = createAdminClient()
  const depuis = new Date(new Date(todayQC() + 'T00:00:00Z').getTime() - 7 * 86400000).toISOString()
  const [{ data: attente }, { data: recents }, { data: gens }] = await Promise.all([
    allRows(db.from('paiements_recus').select('id, payeur, montant_ttc, date_recue, depot_statut, depot_facture, depot_confirme_le, depot_confirme_par')
      .in('depot_statut', ['a_deposer', 'en_cours']).order('date_recue', { ascending: true })),
    db.from('paiements_recus').select('id, payeur, montant_ttc, date_recue, depot_statut, depot_facture, depot_confirme_le, depot_confirme_par')
      .eq('depot_statut', 'confirme').gte('depot_confirme_le', depuis).order('depot_confirme_le', { ascending: false }).limit(50),
    db.from('profiles').select('id, full_name'),
  ])
  const noms = new Map((gens ?? []).map(p => [p.id as string, p.full_name as string]))
  const vers = (l: typeof attente): Virement[] => (l ?? []).map(v => ({
    id: v.id, payeur: v.payeur, montant_ttc: Number(v.montant_ttc), date_recue: v.date_recue,
    statut: v.depot_statut, facture: v.depot_facture,
    confirme_le: v.depot_confirme_le, confirme_par: v.depot_confirme_par ? noms.get(v.depot_confirme_par) ?? null : null,
  }))

  return <DepotListe attente={vers(attente)} recents={vers(recents)} />
}
