-- Rapport quotidien : la head CSM marque chaque journée comme vérifiée, avec une note.
create table if not exists public.rapports_vus (
  jour    date primary key,
  vu_par  uuid references public.profiles(id),
  vu_le   timestamptz not null default now(),
  note    text
);
alter table public.rapports_vus enable row level security;
