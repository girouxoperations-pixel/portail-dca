'use server'

import { revalidatePath }    from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { todayQC }           from '@/lib/dates'
import { profilDepot }       from '@/lib/depot'

// Scénario Make « Dépôt confirmé — facturer » : crée la facture QuickBooks, le paiement,
// envoie la facture et confirme dans #facturations.
const MAKE_DEPOT = 'https://hook.us2.make.com/9cq9n4gykgxncyfligsk763vf70fmp13'

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z]+/).filter(w => w.length >= 2)
const memeNom = (a: string, b: string) => { const x = norm(a), y = new Set(norm(b)); return x.length > 0 && x.every(w => y.has(w)) }

type Facture = {
  cle: string; nom_facture: string; email_facture: string; montant_ht: string; montant_ttc: string; date: string
  compte: string; compte_qb: string; compte_qb_id: string; item_id: string; item_description: string
  envoyer: boolean; raison_attente: string
}

// Confirme le dépôt d'un ou plusieurs virements : chaque facture préparée part au scénario Make.
export async function confirmerDepots(ids: string[]): Promise<{ ok: number; erreurs: string[] }> {
  const moi = await profilDepot()
  if (!moi) throw new Error('Non autorisé')
  const db = createAdminClient()
  const erreurs: string[] = []
  let ok = 0

  for (const id of ids) {
    // Réservation atomique : seul un virement encore « à déposer » passe (pas de double facture si deux personnes cliquent)
    const { data: ligne } = await db.from('paiements_recus')
      .update({ depot_statut: 'en_cours', depot_confirme_par: moi.id, depot_confirme_le: new Date().toISOString() })
      .eq('id', id).eq('depot_statut', 'a_deposer')
      .select('id, payeur, depot_facture').maybeSingle()
    if (!ligne) { erreurs.push('Déjà confirmé ou introuvable'); continue }

    const f = ligne.depot_facture as Facture
    const facture = { ...f }

    // Facture backend en attente du SOLD : si la vente backend est entrée depuis le virement, on peut l'envoyer.
    if (!facture.envoyer && facture.item_id === '48') {
      const { data: deals } = await db.from('recurring_deals')
        .select('client_name, client_email').eq('is_backend', true).is('annule_le', null)
        .order('date_debut', { ascending: false }).limit(200)
      const vente = (deals ?? []).find(d => d.client_email && (memeNom(d.client_name, facture.nom_facture) || memeNom(facture.nom_facture, d.client_name)))
      if (vente) { facture.envoyer = true; facture.email_facture = vente.client_email!.trim(); facture.raison_attente = '' }
    }

    try {
      const r = await fetch(MAKE_DEPOT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...facture, date_depot: todayQC(), confirme_par: moi.nom }),
      })
      if (!r.ok) throw new Error(`Make a répondu ${r.status}`)
      await db.from('paiements_recus').update({ depot_statut: 'confirme' }).eq('id', id)
      ok++
    } catch (e) {
      await db.from('paiements_recus').update({ depot_statut: 'a_deposer', depot_confirme_par: null, depot_confirme_le: null }).eq('id', id)
      erreurs.push(`${f.nom_facture} : ${e instanceof Error ? e.message : 'erreur'}`)
    }
  }

  revalidatePath('/depot')
  return { ok, erreurs }
}
