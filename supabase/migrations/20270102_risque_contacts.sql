-- La CSM note qu'elle a relancé une cliente à risque (la cliente passe en bas de la liste pendant 3 jours).
create table if not exists public.risque_contacts (
  id            uuid primary key default gen_random_uuid(),
  csm_client_id uuid not null references public.csm_clients(id) on delete cascade,
  le            timestamptz not null default now(),
  par           uuid references public.profiles(id),
  note          text
);
create index if not exists risque_contacts_client on public.risque_contacts (csm_client_id, le desc);
alter table public.risque_contacts enable row level security;
grant select on public.risque_contacts to lecture_ia, lecture_ia_admin;
