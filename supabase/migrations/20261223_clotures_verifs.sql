-- Clôture du mois (cash du portail comparé aux Interac reçus et aux dépôts selon QuickBooks)
create table if not exists clotures_mois (
  mois text primary key,               -- 'YYYY-MM'
  cash_portail numeric not null,       -- cash collecté du portail au moment de la clôture
  interac_portail numeric,
  interac_recus numeric,               -- virements Interac reçus (paiements_recus, hors taxes)
  depots_banque numeric,               -- dépôts du mois selon QuickBooks (entré à la clôture, facultatif)
  note text,
  cloture_le timestamptz not null default now(),
  cloture_par uuid references profiles(id)
);
alter table clotures_mois enable row level security;

-- Points « À vérifier » marqués comme normaux
create table if not exists cash_verifs_ignorees (
  cash_entry_id uuid not null references cash_entries(id) on delete cascade,
  type text not null,
  par uuid references profiles(id),
  le timestamptz not null default now(),
  primary key (cash_entry_id, type)
);
alter table cash_verifs_ignorees enable row level security;
