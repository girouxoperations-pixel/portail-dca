-- Heure de chaque RDV booké : sert à comparer la journée avec une journée normale à la même heure (Dashboard, « Aujourd'hui »).
-- stats-auto met à jour setter_entries toutes les 15 minutes ; le déclencheur note chaque changement de la journée en cours.
create table if not exists rdv_bookes_heures (
  id       bigint generated always as identity primary key,
  jour     date not null,
  user_id  uuid references profiles(id) on delete set null,
  booke_le timestamptz not null default now(),
  n        smallint not null            -- négatif : RDV annulé ou corrigé le jour même
);
create index if not exists rdv_bookes_heures_jour on rdv_bookes_heures(jour);
alter table rdv_bookes_heures enable row level security;   -- lecture par le serveur seulement

create or replace function noter_heure_rdv() returns trigger language plpgsql security definer set search_path = public as $$
declare ecart integer;
begin
  ecart := coalesce(new.rdv_booked, 0) - case when tg_op = 'UPDATE' then coalesce(old.rdv_booked, 0) else 0 end;
  if ecart <> 0 and new.entry_date = (now() at time zone 'America/Toronto')::date then
    insert into rdv_bookes_heures (jour, user_id, n) values (new.entry_date, new.user_id, ecart);
  end if;
  return null;
exception when others then
  raise warning 'noter_heure_rdv : %', sqlerrm;          -- ne bloque jamais la saisie des stats
  return null;
end $$;
revoke execute on function noter_heure_rdv() from public, anon, authenticated;
drop trigger if exists noter_heure_rdv on setter_entries;
create trigger noter_heure_rdv after insert or update of rdv_booked on setter_entries for each row execute function noter_heure_rdv();

-- Historique de départ, compté dans #rdv-setters (12 journées du 30 nov. au 12 déc., 3 samedis de novembre et le matin du 2 janvier).
insert into rdv_bookes_heures (jour, booke_le, n)
select j::date, ((j || ' ' || h || ':30')::timestamp at time zone 'America/Toronto'), n
from (values
  ('2026-11-14', 9, 1), ('2026-11-14', 10, 2), ('2026-11-14', 11, 5), ('2026-11-14', 12, 6), ('2026-11-14', 13, 3),
  ('2026-11-14', 16, 2), ('2026-11-14', 17, 1), ('2026-11-21', 9, 1), ('2026-11-21', 10, 4), ('2026-11-21', 11, 2),
  ('2026-11-21', 12, 2), ('2026-11-21', 13, 2), ('2026-11-21', 14, 1), ('2026-11-21', 17, 2), ('2026-11-28', 9, 2),
  ('2026-11-28', 10, 3), ('2026-11-28', 11, 2), ('2026-11-28', 12, 2), ('2026-11-28', 13, 6), ('2026-11-28', 14, 3),
  ('2026-11-28', 20, 1), ('2026-11-30', 11, 2), ('2026-11-30', 12, 3), ('2026-11-30', 13, 3), ('2026-11-30', 15, 2),
  ('2026-11-30', 16, 2), ('2026-11-30', 17, 4), ('2026-11-30', 18, 3), ('2026-11-30', 19, 3), ('2026-11-30', 21, 1),
  ('2026-12-01', 9, 1), ('2026-12-01', 11, 2), ('2026-12-01', 12, 2), ('2026-12-01', 13, 2), ('2026-12-01', 14, 4),
  ('2026-12-01', 15, 1), ('2026-12-01', 16, 3), ('2026-12-01', 17, 1), ('2026-12-01', 18, 1), ('2026-12-02', 11, 1),
  ('2026-12-02', 12, 3), ('2026-12-02', 14, 1), ('2026-12-02', 15, 3), ('2026-12-02', 17, 3), ('2026-12-02', 18, 3),
  ('2026-12-03', 10, 1), ('2026-12-03', 11, 2), ('2026-12-03', 12, 1), ('2026-12-03', 14, 2), ('2026-12-03', 16, 1),
  ('2026-12-03', 17, 1), ('2026-12-03', 18, 3), ('2026-12-03', 19, 2), ('2026-12-04', 10, 6), ('2026-12-04', 11, 7),
  ('2026-12-04', 12, 5), ('2026-12-04', 13, 4), ('2026-12-04', 14, 4), ('2026-12-04', 15, 2), ('2026-12-04', 16, 3),
  ('2026-12-04', 17, 2), ('2026-12-04', 18, 1), ('2026-12-04', 19, 2), ('2026-12-05', 1, 1), ('2026-12-05', 9, 3),
  ('2026-12-05', 10, 1), ('2026-12-05', 11, 5), ('2026-12-05', 12, 3), ('2026-12-05', 13, 1), ('2026-12-05', 14, 1),
  ('2026-12-05', 15, 1), ('2026-12-07', 9, 1), ('2026-12-07', 11, 2), ('2026-12-07', 12, 9), ('2026-12-07', 13, 2),
  ('2026-12-07', 14, 1), ('2026-12-07', 15, 2), ('2026-12-07', 16, 6), ('2026-12-07', 17, 3), ('2026-12-07', 18, 3),
  ('2026-12-07', 19, 1), ('2026-12-07', 20, 1), ('2026-12-07', 21, 1), ('2026-12-08', 9, 2), ('2026-12-08', 12, 3),
  ('2026-12-08', 13, 1), ('2026-12-08', 15, 3), ('2026-12-08', 16, 5), ('2026-12-08', 17, 3), ('2026-12-08', 18, 2),
  ('2026-12-08', 19, 3), ('2026-12-08', 20, 1), ('2026-12-09', 9, 1), ('2026-12-09', 12, 1), ('2026-12-09', 13, 2),
  ('2026-12-09', 14, 1), ('2026-12-09', 15, 1), ('2026-12-09', 16, 1), ('2026-12-09', 18, 6), ('2026-12-09', 19, 1),
  ('2026-12-10', 9, 1), ('2026-12-10', 11, 1), ('2026-12-10', 12, 2), ('2026-12-10', 13, 1), ('2026-12-10', 14, 1),
  ('2026-12-10', 15, 2), ('2026-12-10', 16, 1), ('2026-12-10', 17, 2), ('2026-12-10', 18, 2), ('2026-12-10', 20, 1),
  ('2026-12-11', 10, 1), ('2026-12-11', 11, 6), ('2026-12-11', 12, 4), ('2026-12-11', 13, 3), ('2026-12-11', 14, 3),
  ('2026-12-11', 15, 3), ('2026-12-11', 16, 3), ('2026-12-11', 17, 3), ('2026-12-11', 19, 1), ('2026-12-11', 20, 1),
  ('2026-12-12', 8, 1), ('2026-12-12', 9, 3), ('2026-12-12', 10, 4), ('2026-12-12', 11, 3), ('2026-12-12', 12, 4),
  ('2026-12-12', 13, 4), ('2026-12-12', 14, 3), ('2027-01-02', 7, 3), ('2027-01-02', 9, 3), ('2027-01-02', 10, 9),
  ('2027-01-02', 11, 6), ('2027-01-02', 12, 7), ('2027-01-02', 13, 1)
) as x(j, h, n)
where not exists (select 1 from rdv_bookes_heures);
