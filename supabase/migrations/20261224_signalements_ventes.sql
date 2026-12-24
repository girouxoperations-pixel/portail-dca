-- Une fille signale une erreur sur une de ses ventes (ou une vente qui n'est pas arrivée de GHL).
-- Le signalement apparaît dans « À vérifier » de Cash / Stats jusqu'à ce que la gestion le règle.
create table if not exists signalements_ventes (
  id uuid primary key default gen_random_uuid(),
  cash_entry_id uuid references cash_entries(id) on delete cascade,
  user_id uuid not null references profiles(id),
  entry_date date not null,
  message text not null,
  created_at timestamptz not null default now(),
  regle_le timestamptz,
  regle_par uuid references profiles(id)
);
create index if not exists signalements_ventes_ouverts on signalements_ventes (created_at) where regle_le is null;
alter table signalements_ventes enable row level security;
