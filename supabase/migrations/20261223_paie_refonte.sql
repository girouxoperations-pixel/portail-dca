-- Refonte de la paie : plans de rémunération par personne, paies validées par période,
-- et règles appliquées à toutes les lignes de commission au même endroit (trigger).

-- Plan de rémunération : une ligne par changement (date d'effet). Le plan en vigueur à une date
-- est la dernière ligne dont « debut » est avant ou égal à cette date.
create table if not exists plans_remuneration (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references profiles(id) on delete cascade,
  debut        date not null,
  salaire      numeric not null default 0,      -- salaire fixe par paie (2 semaines)
  payroll      boolean not null default false,  -- salariée (payroll) ou travailleuse autonome
  taux_closer  numeric not null default 0.10,
  taux_setter  numeric not null default 0.05,
  override_pct numeric not null default 0,      -- % du cash collecté total de la période (ex. Team Leader)
  note         text,
  maj          timestamptz not null default now(),
  unique (user_id, debut)
);
alter table plans_remuneration enable row level security;

-- Une paie par période de 2 semaines : en préparation tant qu'elle n'est pas confirmée.
create table if not exists paies (
  period_label  text primary key,
  debut         date not null,
  fin           date not null,
  statut        text not null default 'preparation' check (statut in ('preparation','payee')),
  total         numeric,
  confirme_le   timestamptz,
  confirme_par  uuid references profiles(id)
);
alter table paies enable row level security;

-- Libellé de la période de paie d'une date (même calcul que src/lib/payroll.ts : ancre 2026-06-06, 14 jours)
create or replace function periode_paie(d date) returns text language plpgsql immutable as $$
declare
  mois text[] := array['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  debut date := date '2026-06-06' + (floor((d - date '2026-06-06')::numeric / 14) * 14)::int;
  fin date := debut + 13;
begin
  if extract(year from debut) = extract(year from fin) and extract(month from debut) = extract(month from fin) then
    return extract(day from debut)::int || '-' || extract(day from fin)::int || ' ' || mois[extract(month from debut)::int] || ' ' || extract(year from debut)::int;
  elsif extract(year from debut) = extract(year from fin) then
    return extract(day from debut)::int || ' ' || mois[extract(month from debut)::int] || ' – ' || extract(day from fin)::int || ' ' || mois[extract(month from fin)::int] || ' ' || extract(year from fin)::int;
  end if;
  return extract(day from debut)::int || ' ' || mois[extract(month from debut)::int] || ' ' || extract(year from debut)::int || ' – ' || extract(day from fin)::int || ' ' || mois[extract(month from fin)::int] || ' ' || extract(year from fin)::int;
end $$;

-- Règles communes à toute nouvelle ligne de paie, d'où qu'elle vienne (ventes, récurrents, Alveo, CSM…)
create or replace function regles_ligne_paie() returns trigger language plpgsql as $$
declare
  p record;
  bonus boolean := coalesce(new.notes, '') like 'Bonus%';
begin
  -- 1. Pas de personne, pas de commission
  if new.closer_id is null then new.commission := 0; end if;
  if new.setter_id is null then new.commission_setter := 0; end if;
  if new.closer_id is null and new.setter_id is null and new.csm_id is null then return null; end if;

  -- 2. Taux de chaque personne selon son plan (10 % et 5 % par défaut)
  if not bonus then
    if new.closer_id is not null then
      select taux_closer into p from plans_remuneration where user_id = new.closer_id and debut <= current_date order by debut desc limit 1;
      if found and p.taux_closer <> 0.10 then new.commission := round(coalesce(new.commission, 0) * p.taux_closer / 0.10, 2); end if;
    end if;
    if new.setter_id is not null then
      select taux_setter into p from plans_remuneration where user_id = new.setter_id and debut <= current_date order by debut desc limit 1;
      if found and p.taux_setter <> 0.05 then new.commission_setter := round(coalesce(new.commission_setter, 0) * p.taux_setter / 0.05, 2); end if;
    end if;
  end if;

  -- 3. Une paie déjà confirmée ne bouge plus : la ligne va dans la paie en cours
  if exists (select 1 from paies where period_label = new.period_label and statut = 'payee') then
    new.period_label := periode_paie((now() at time zone 'America/Toronto')::date);
    new.statut := 'En attente';
  end if;
  return new;
end $$;

drop trigger if exists trg_regles_ligne_paie on paye_entries;
create trigger trg_regles_ligne_paie before insert on paye_entries for each row execute function regles_ligne_paie();

-- Plans de départ (repris des salaires qui étaient écrits dans le code)
insert into plans_remuneration (user_id, debut, salaire, payroll, note) values
  ('a8219743-0e97-460c-b3d8-0b8647c1165d', '2026-06-06', 750, true, 'Emma'),
  ('a8219743-0e97-460c-b3d8-0b8647c1165d', '2026-12-19', 0, true, 'Pause des Fêtes'),
  ('a8219743-0e97-460c-b3d8-0b8647c1165d', '2027-01-02', 750, true, null),
  ('160c357e-2853-4110-87d2-a40122078ba1', '2026-06-06', 500, true, 'Kalianna'),
  ('37a0f25a-bf8e-49ef-a3f1-6419f4cc999e', '2026-06-06', 2000, true, 'Jacinthe'),
  ('37a0f25a-bf8e-49ef-a3f1-6419f4cc999e', '2026-12-19', 1250, true, 'Période des Fêtes'),
  ('37a0f25a-bf8e-49ef-a3f1-6419f4cc999e', '2027-01-02', 2000, true, null),
  ('96c39c42-bdc5-41c4-9449-f40b80e5fd8c', '2026-06-06', 1375, false, 'Charlie')
on conflict do nothing;

-- Les périodes déjà versées sont confirmées
insert into paies (period_label, debut, fin, statut, confirme_le)
select distinct period_label, min(created_at)::date, max(created_at)::date, 'payee', now()
from paye_entries where period_label <> periode_paie((now() at time zone 'America/Toronto')::date) group by period_label
on conflict do nothing;
