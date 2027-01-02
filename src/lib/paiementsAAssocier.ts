// Virements reçus pas encore rattachés à une vente ou à un récurrent (Dashboard et alertes).
import type { createAdminClient } from '@/lib/supabase/admin'

/** Compteur remis à 0 pour 2027 : les virements d'avant gardent leur statut (rapport, fiche cliente), mais ne sont plus comptés. */
const DEPUIS = '2027-01-01'

export const compterAAssocier = (db: ReturnType<typeof createAdminClient>) =>
  db.from('paiements_recus').select('id', { count: 'exact', head: true }).in('statut', ['a_associer', 'backend_a_confirmer', 'ghl_ambigu']).gte('date_recue', DEPUIS)
