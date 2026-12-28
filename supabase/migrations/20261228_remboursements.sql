-- Remboursements : une ligne par remboursement (montant payé, montant remboursé, raison, closer, setter…).
-- Remplie automatiquement par les fenêtres de remboursement (Cash et Clientes CSM).
-- Historique repris le 28 décembre 2026 depuis les ventes remboursées, les clientes CSM et les reçus de remboursement QuickBooks.
create table if not exists public.remboursements (
  id                 uuid primary key default gen_random_uuid(),
  cash_entry_id      uuid references public.cash_entries(id) on delete set null,
  csm_client_id      uuid references public.csm_clients(id) on delete set null,
  qbo_refund_id      text unique,
  client_name        text not null,
  date_vente         date,
  date_remboursement date,
  montant_vente      numeric,
  montant_paye       numeric,
  montant_rembourse  numeric,
  categorie          text,
  raison             text,
  closer_id          uuid,
  setter_id          uuid,
  source_type        text,
  methode            text,
  cree_par           uuid,
  created_at         timestamptz not null default now()
);
create unique index if not exists remboursements_cash_entry_uidx on public.remboursements (cash_entry_id) where cash_entry_id is not null;
create index if not exists remboursements_date_idx on public.remboursements (date_remboursement);
alter table public.remboursements enable row level security;

drop trigger if exists journal_activite_trg on public.remboursements;
create trigger journal_activite_trg after insert or update or delete on public.remboursements
  for each row execute function public.journaliser_activite();

create or replace function public.nom_normalise(t text) returns text language sql immutable as $$
  select regexp_replace(lower(translate(coalesce(t,''), 'ÀÂÄÁÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÇÑàâäáãéèêëíìîïóòôöõúùûüçñ-', 'AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn ')), '\s+', ' ', 'g')
$$;
