-- P&L mensuel du backend (AI She Closes), même format que pl_months (front end)
create table if not exists public.pl_months_backend (
  id         text primary key,          -- 'YYYY-MM'
  year       integer not null,
  month      integer not null,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.pl_months_backend enable row level security;
