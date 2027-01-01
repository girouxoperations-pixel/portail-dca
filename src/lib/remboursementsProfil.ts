// Remboursements d'une cliente, pour les afficher sur son profil (montants avant taxes).
import type { createAdminClient } from '@/lib/supabase/admin'
import { nomCategorie } from '@/lib/remboursementsCommun'

type DB = ReturnType<typeof createAdminClient>
const TAXES = 1.14975 // la table garde le remboursement taxes incluses (TPS 5 % + TVQ 9,975 %)
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[-\s]+/g, ' ').trim()
const cents = (n: number) => Math.round(n * 100) / 100

export interface RembProfil {
  id: string; date: string | null; montant: number; paye: number | null
  categorie: string | null; raison: string | null
}

export async function remboursementsDe(db: DB, p: { nom: string; csmClientId?: string | null; cashEntryId?: string | null }): Promise<RembProfil[]> {
  const premier = norm(p.nom).split(' ')[0] ?? ''
  const filtres = [premier && `client_name.ilike.%${premier.replace(/[%,()]/g, '')}%`, p.csmClientId && `csm_client_id.eq.${p.csmClientId}`, p.cashEntryId && `cash_entry_id.eq.${p.cashEntryId}`].filter(Boolean).join(',')
  if (!filtres) return []
  const { data } = await db.from('remboursements').select('id, client_name, csm_client_id, cash_entry_id, date_remboursement, montant_paye, montant_rembourse, categorie, raison').or(filtres)
  return ((data ?? []) as Record<string, any>[])
    .filter(r => (p.csmClientId && r.csm_client_id === p.csmClientId) || (p.cashEntryId && r.cash_entry_id === p.cashEntryId) || norm(r.client_name ?? '') === norm(p.nom))
    .map(r => ({
      id: r.id, date: r.date_remboursement ?? null,
      montant: cents(Number(r.montant_rembourse ?? 0) / TAXES),
      paye: r.montant_paye == null ? null : Number(r.montant_paye),
      categorie: r.categorie ? nomCategorie(r.categorie) : null, raison: r.raison ?? null,
    }))
    .sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')))
}
