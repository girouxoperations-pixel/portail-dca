-- Agenda des closers pour les 7 prochains jours (rempli par stats-auto) : prévision et capacité sur le Dashboard.
create table if not exists agenda_closers (
  jour    date not null,
  user_id uuid not null references profiles(id) on delete cascade,
  rdv     int  not null default 0,
  maj     timestamptz not null default now(),
  primary key (jour, user_id)
);
alter table agenda_closers enable row level security;
create policy "agenda_closers_admin_read" on agenda_closers for select using (exists (select 1 from profiles where id = auth.uid() and (role in ('admin','csm','head_csm') or 'admin' = any(roles))));
