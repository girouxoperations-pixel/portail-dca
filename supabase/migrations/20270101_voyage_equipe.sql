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
