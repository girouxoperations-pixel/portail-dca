-- Objectifs 2027 de l'équipe de vente : par semaine, mois ou année.
-- Fixés par les admins seulement ; chaque fille ne lit que les siens.
create table if not exists objectifs_vente (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles(id) on delete cascade,
  periode     text not null check (periode in ('semaine', 'mois', 'annee')),
  debut       date not null,            -- lundi de la semaine, 1er du mois ou 1er janvier
  cash        numeric not null default 0,  -- cash collecté visé ($ HT)
  ventes      int     not null default 0,  -- ventes fermées (closers) ou settées (setters)
  rdv         int     not null default 0,  -- rendez-vous bookés (setters)
  paie        numeric not null default 0,  -- paie visée : commissions + bonus + salaire ($)
  updated_at  timestamptz not null default now(),
  updated_by  uuid references profiles(id),
  unique (user_id, periode, debut)
);

alter table objectifs_vente enable row level security;

create policy "objectifs_vente_select" on objectifs_vente
  for select using (
    user_id = auth.uid()
    or exists (select 1 from profiles where id = auth.uid() and ('admin' = role or 'admin' = any(roles)))
  );

create policy "objectifs_vente_write" on objectifs_vente
  for all using (
    exists (select 1 from profiles where id = auth.uid() and ('admin' = role or 'admin' = any(roles)))
  ) with check (
    exists (select 1 from profiles where id = auth.uid() and ('admin' = role or 'admin' = any(roles)))
  );

-- Objectifs par jour + confirmations au webinaire (entrées par les setters dans Mon suivi)
alter table setter_entries add column if not exists confirmations int not null default 0;
alter table objectifs_vente add column if not exists confirmations int not null default 0;
alter table objectifs_vente drop constraint if exists objectifs_vente_periode_check;
alter table objectifs_vente add constraint objectifs_vente_periode_check check (periode in ('jour', 'semaine', 'mois', 'annee'));
