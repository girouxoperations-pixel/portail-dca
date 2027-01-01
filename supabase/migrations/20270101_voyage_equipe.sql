-- Voyage d'équipe : objectif par rôle, et objectifs personnels quand ils sont différents.
create table if not exists voyages_equipe (
  id               text primary key,
  nom              text not null,
  quand            text not null,
  recompense       text not null,
  debut            date not null,
  fin              date not null check (fin > debut),
  objectif_closer  numeric not null check (objectif_closer > 0),
  objectif_setter  numeric not null check (objectif_setter > 0),
  objectif_equipe  numeric check (objectif_equipe > 0),   -- null = pas de condition d'équipe
  maj              timestamptz not null default now()
);
alter table voyages_equipe enable row level security;

create table if not exists voyage_objectifs (
  voyage_id  text not null references voyages_equipe(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  objectif   numeric check (objectif > 0),                -- null = objectif à confirmer
  primary key (voyage_id, user_id)
);
alter table voyage_objectifs enable row level security;

insert into voyages_equipe (id, nom, quand, recompense, debut, fin, objectif_closer, objectif_setter)
values ('2027', 'Voyage d''équipe', 'Novembre 2027', 'Billet et villa payés', '2027-01-01', '2027-10-31', 750000, 900000)
on conflict do nothing;

-- Objectifs pas encore confirmés par les fondateurs : nouvelles vendeuses et Team Leader
insert into voyage_objectifs (voyage_id, user_id, objectif)
select '2027', id, null from profiles where full_name in ('Lydia Sadori', 'Gabrielle Sadori', 'Mélika Dubois')
on conflict do nothing;

-- Cash collecté avant la plateforme (janvier à avril 2026), pour que les Clubs comptent toute l'année 2026.
-- Source : fichier « DCA 2026 - Cash Collect », nouvelles ventes et récurrents payés. La plateforme commence le 1er mai 2026.
-- Table à part : n'entre ni dans la paie, ni dans les bonus, ni dans les rapports de cash.
create table if not exists cash_avant_plateforme (
  user_id   uuid not null references profiles(id) on delete cascade,
  role      text not null check (role in ('closer','setter')),
  fin_mois  date not null check (fin_mois < '2026-05-01'),
  cash      numeric not null,
  primary key (user_id, role, fin_mois)
);
alter table cash_avant_plateforme enable row level security;

insert into cash_avant_plateforme (user_id, role, fin_mois, cash)
select p.id, v.role, v.fin_mois, v.cash from (values
  ('Kalianna James', 'setter', date '2026-01-31', 78261.95),
  ('Kalianna James', 'setter', date '2026-02-28', 106653.72),
  ('Kalianna James', 'setter', date '2026-03-31', 86528.83),
  ('Kalianna James', 'setter', date '2026-04-30', 72594.22),
  ('Kim Fontaine', 'setter', date '2026-01-31', 3333.33),
  ('Kim Fontaine', 'setter', date '2026-02-28', 65072.81),
  ('Kim Fontaine', 'setter', date '2026-03-31', 77942.57),
  ('Kim Fontaine', 'setter', date '2026-04-30', 73784.04),
  ('Emma Tardif', 'closer', date '2026-02-28', 51333.32),
  ('Emma Tardif', 'closer', date '2026-03-31', 67775.85),
  ('Emma Tardif', 'closer', date '2026-04-30', 38854.72),
  ('Shanny Leduc', 'closer', date '2026-04-30', 27333.33)
) as v(nom, role, fin_mois, cash) join profiles p on p.full_name = v.nom
on conflict do nothing;
