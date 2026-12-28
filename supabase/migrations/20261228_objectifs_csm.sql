-- Objectifs de la CSM : objectif standard par semaine (le mois reste dans user_goals)
-- et tâches de chaque jour de la semaine (onboarding, M2, M3, M4).
create table if not exists public.objectifs_csm_semaine (
  user_id     uuid primary key references public.profiles(id) on delete cascade,
  cert_setter integer not null default 0,
  cert_closer integer not null default 0,
  placements  integer not null default 0,
  maj_le      timestamptz not null default now()
);
create table if not exists public.taches_csm (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  jour       smallint not null check (jour between 1 and 7),   -- 1 = lundi … 7 = dimanche
  onboarding boolean not null default false,
  m2         boolean not null default false,
  m3         boolean not null default false,
  m4         boolean not null default false,
  primary key (user_id, jour)
);
alter table public.objectifs_csm_semaine enable row level security;
alter table public.taches_csm enable row level security;
