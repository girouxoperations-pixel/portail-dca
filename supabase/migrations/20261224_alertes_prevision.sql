-- Alertes masquées par personne, et objectif de cash de l'entreprise par année
create table if not exists alertes_masquees (
  user_id uuid not null references profiles(id) on delete cascade,
  cle text not null,
  le timestamptz not null default now(),
  primary key (user_id, cle)
);
alter table alertes_masquees enable row level security;
create table if not exists objectifs_entreprise (
  annee int primary key,
  cash numeric not null,
  maj timestamptz not null default now()
);
alter table objectifs_entreprise enable row level security;
insert into objectifs_entreprise (annee, cash) values (2027, 5000000) on conflict do nothing;
