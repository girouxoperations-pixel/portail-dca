-- Suivi des investissements réellement faits par chaque fille, comparés à son plan (calculateur à 10 %).
alter table plans_investissement add column if not exists debut date not null default current_date;
create table if not exists investissements_reels (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references profiles(id) on delete cascade,
  date       date not null,
  montant    numeric not null check (montant > 0),
  note       text,
  created_at timestamptz not null default now()
);
create index if not exists investissements_reels_user on investissements_reels(user_id, date);
alter table investissements_reels enable row level security;
create policy "investissements_reels_own" on investissements_reels
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "investissements_reels_admin_read" on investissements_reels
  for select using (exists (select 1 from profiles where id = auth.uid() and ('admin' = role or 'admin' = any(roles))));
