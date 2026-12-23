-- Revue hebdomadaire de l'entreprise : notes et décisions par semaine
create table if not exists revues_hebdo (
  semaine    date primary key,            -- lundi de la semaine revue
  notes      text,
  decisions  text,
  maj        timestamptz not null default now(),
  maj_par    uuid references profiles(id)
);
alter table revues_hebdo enable row level security;

-- Paliers de carrière : critères de chaque niveau, par rôle (modifiables par les admins)
create table if not exists niveaux_vente (
  role             text not null check (role in ('closer','setter')),
  niveau           smallint not null check (niveau between 1 and 4),
  nom              text not null,
  anciennete_mois  int not null default 0,
  cash_cumule      numeric not null default 0,
  cash_moyen_3m    numeric not null default 0,
  mois_atteints    int not null default 0,   -- objectif du mois atteint au moins N fois sur les 3 derniers mois
  nomination       boolean not null default false,  -- accordé par les fondatrices
  primary key (role, niveau)
);
alter table niveaux_vente enable row level security;

insert into niveaux_vente (role, niveau, nom, anciennete_mois, cash_cumule, cash_moyen_3m, mois_atteints, nomination) values
  ('closer', 1, 'Recrue',    0,      0,      0, 0, false),
  ('closer', 2, 'Confirmée', 3, 150000,  45000, 1, false),
  ('closer', 3, 'Senior',    6, 400000,  65000, 2, false),
  ('closer', 4, 'Leader',    9, 600000,  65000, 2, true),
  ('setter', 1, 'Recrue',    0,      0,      0, 0, false),
  ('setter', 2, 'Confirmée', 3, 200000,  60000, 1, false),
  ('setter', 3, 'Senior',    6, 500000,  90000, 2, false),
  ('setter', 4, 'Leader',    9, 700000,  90000, 2, true)
on conflict do nothing;

-- Nominations (Leader) et trophées du Club remis
create table if not exists niveaux_membres (
  user_id    uuid primary key references profiles(id) on delete cascade,
  nomme_leader boolean not null default false,
  note       text,
  maj        timestamptz not null default now()
);
alter table niveaux_membres enable row level security;

create table if not exists club_remises (
  user_id    uuid not null references profiles(id) on delete cascade,
  palier     bigint not null,
  remis_le   date not null default current_date,
  cadeau     text,
  primary key (user_id, palier)
);
alter table club_remises enable row level security;
