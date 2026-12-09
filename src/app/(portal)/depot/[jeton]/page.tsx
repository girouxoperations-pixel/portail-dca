import { redirect }          from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { profilDepot }       from '@/lib/depot'
import DepotUn from '@/components/depot/DepotUn'

interface Props { params: Promise<{ jeton: string }> }

// Lien « ✅ Confirmer reçu » du message Slack : une page avec un seul bouton.
// (Le lien n'agit pas tout seul : un aperçu de lien par Slack ne peut rien confirmer.)
export default async function DepotJetonPage({ params }: Props) {
  const { jeton } = await params
  const moi = await profilDepot()
  if (!moi) redirect('/dashboard')

  const db = createAdminClient()
  const { data: v } = await db.from('paiements_recus')
    .select('id, payeur, montant_ttc, date_recue, depot_statut, depot_facture, depot_confirme_le, depot_confirme_par')
    .eq('depot_jeton', jeton).maybeSingle()
  if (!v) redirect('/depot')

  let par: string | null = null
  if (v.depot_confirme_par) {
    const { data: p } = await db.from('profiles').select('full_name').eq('id', v.depot_confirme_par).single()
    par = p?.full_name ?? null
  }

  return <DepotUn v={{
    id: v.id, payeur: v.payeur, montant_ttc: Number(v.montant_ttc), date_recue: v.date_recue,
    statut: v.depot_statut, facture: v.depot_facture, confirme_le: v.depot_confirme_le, confirme_par: par,
  }} />
}
