// Note chaque remboursement dans la table « remboursements », source de la page Remboursements.
import type { createAdminClient } from '@/lib/supabase/admin'

type DB = ReturnType<typeof createAdminClient>
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * À appeler AVANT de mettre la vente à 0 : on garde le montant payé par la cliente
 * (la vente et ses versements reçus) et le montant remboursé, taxes incluses.
 */
export async function noterRemboursement(db: DB, p: {
  cashEntryId: string | null; csmClientId?: string | null; clientName: string; montantAvantTaxe: number
  dateRemboursement: string; categorie?: string | null; raison?: string | null; parId: string | null
}) {
  let vente: Record<string, unknown> | null = null
  if (p.cashEntryId) {
    const { data } = await db.from('cash_entries').select('entry_date, montant_courant, collected, closed_by, set_by, source_type, methode').eq('id', p.cashEntryId).maybeSingle()
    vente = data
  }
  // Montant payé : la vente + les versements récurrents déjà reçus de la même cliente
  let paye: number | null = vente ? Number(vente.collected ?? 0) : null
  if (p.clientName) {
    const { data: autres } = await db.from('cash_entries').select('id, client_name, collected, close_type, notes')
      .ilike('client_name', `%${p.clientName.trim().split(' ')[0]}%`).neq('close_type', 'refund')
    const versements = (autres ?? []).filter(e => e.id !== p.cashEntryId && norm(e.client_name ?? '') === norm(p.clientName)
      && (e.close_type === 'recurring' || (e.notes ?? '').startsWith('Récurrent') || (e.notes ?? '').startsWith('Versement')))
    if (versements.length) paye = (paye ?? 0) + versements.reduce((s, e) => s + Number(e.collected ?? 0), 0)
  }
  let csmId = p.csmClientId ?? null
  if (!csmId && p.cashEntryId) {
    const { data } = await db.from('csm_clients').select('id').eq('cash_entry_id', p.cashEntryId).limit(1).maybeSingle()
    csmId = data?.id ?? null
  }
  const ligne = {
    cash_entry_id: p.cashEntryId, csm_client_id: csmId, client_name: p.clientName,
    date_vente: (vente?.entry_date as string | undefined) ?? null, date_remboursement: p.dateRemboursement,
    montant_vente: vente ? Number(vente.montant_courant ?? 0) || null : null, montant_paye: paye,
    montant_rembourse: Math.round(p.montantAvantTaxe * 1.14975 * 100) / 100,
    categorie: p.categorie || null, raison: p.raison?.trim() || null,
    closer_id: (vente?.closed_by as string | undefined) ?? null, setter_id: (vente?.set_by as string | undefined) ?? null,
    source_type: (vente?.source_type as string | undefined) ?? null, methode: (vente?.methode as string | undefined) ?? null, cree_par: p.parId,
  }
  if (p.cashEntryId) await db.from('remboursements').upsert(ligne, { onConflict: 'cash_entry_id' })
  else await db.from('remboursements').insert(ligne)
}
