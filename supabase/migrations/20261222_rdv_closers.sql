-- Détail des RDV des closers (3 jours passés → 7 jours à venir), rempli par stats-auto : Mon plan des closers et des setters.
create table if not exists rdv_closers (
  id         text primary key,
  closer_id  uuid references profiles(id) on delete set null,
  setter_id  uuid references profiles(id) on delete set null,
  debut      timestamptz not null,
  prospect   text,
  statut     text,
  maj        timestamptz not null default now()
);
create index if not exists rdv_closers_debut on rdv_closers(debut);
alter table rdv_closers enable row level security;
create policy "rdv_closers_lecture" on rdv_closers for select using (
  closer_id = auth.uid() or setter_id = auth.uid()
  or exists (select 1 from profiles where id = auth.uid() and (role in ('admin','csm','head_csm') or 'admin' = any(roles))));
