-- Rapport du jour : chaque élément « à régler » que la head CSM a regardé et accepté.
-- Une journée est vérifiée quand tous ses éléments sont réglés.
drop table if exists public.rapports_vus;
create table if not exists public.rapport_regles (
  cle        text primary key,
  jour       date not null,
  regle_par  uuid references public.profiles(id),
  regle_le   timestamptz not null default now()
);
create index if not exists rapport_regles_jour_idx on public.rapport_regles (jour);
alter table public.rapport_regles enable row level security;
