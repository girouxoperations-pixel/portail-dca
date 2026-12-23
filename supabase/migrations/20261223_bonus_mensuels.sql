-- Bonus mensuels automatiques : chaque mois, dès que le cash collecté d'une fille (closer : ses ventes ;
-- setter : les ventes de ses RDV ; récurrents compris, sans les ventes remboursées) franchit un palier,
-- le bonus du palier est ajouté à la paie en cours. Les paliers se cumulent. Si un remboursement la fait
-- redescendre sous un palier déjà payé dans le mois, le bonus est repris (ligne négative).

create table if not exists paliers_bonus (
  seuil    numeric primary key,
  closer   numeric,          -- null = montant pas encore défini (le palier est ignoré pour ce rôle)
  setter   numeric,
  actif    boolean not null default true
);
alter table paliers_bonus enable row level security;
insert into paliers_bonus (seuil, closer, setter) values
  (55000, 400, 250), (85000, 1000, 700), (110000, null, 900), (140000, null, 1000)
on conflict do nothing;

create table if not exists bonus_mensuels (
  user_id        uuid not null references profiles(id) on delete cascade,
  mois           text not null,            -- 'YYYY-MM'
  seuil          numeric not null,
  montant        numeric not null,
  paye_entry_id  uuid,
  cree_le        timestamptz not null default now(),
  primary key (user_id, mois, seuil)
);
alter table bonus_mensuels enable row level security;

create or replace function calculer_bonus_mensuels() returns int language plpgsql security definer as $$
declare
  auj date := (now() at time zone 'America/Toronto')::date;
  m record; pl record; b record;
  cash numeric; v_montant numeric; v_mois text; debut date; fin date; libelle text; n int := 0; id_ligne uuid;
begin
  -- Mois en cours, et le mois précédent pendant les 5 premiers jours (ventes entrées en retard)
  for debut in select generate_series(date_trunc('month', auj - case when extract(day from auj) <= 5 then 6 else 0 end)::date, date_trunc('month', auj)::date, interval '1 month')::date loop
    if debut < date '2026-12-01' then continue; end if;
    fin := (debut + interval '1 month - 1 day')::date;
    v_mois := to_char(debut, 'YYYY-MM');
    for m in select id, role from profiles where active and role in ('closer','setter') and not ('admin' = any(coalesce(roles,'{}'))) loop
      select coalesce(sum(collected), 0) into cash from cash_entries
        where entry_date between debut and fin and not coalesce(is_refunded, false)
          and ((m.role = 'closer' and closed_by = m.id) or (m.role = 'setter' and set_by = m.id));
      libelle := periode_paie(auj);
      -- Paliers franchis pas encore payés
      for pl in select * from paliers_bonus where actif and seuil <= cash order by seuil loop
        v_montant := case when m.role = 'closer' then pl.closer else pl.setter end;
        if v_montant is null or v_montant = 0 then continue; end if;
        if exists (select 1 from bonus_mensuels where user_id = m.id and bonus_mensuels.mois = v_mois and seuil = pl.seuil) then continue; end if;
        insert into paye_entries (period_label, month, year, client_name, closer_id, setter_id, montant, commission, commission_setter, statut, notes)
        values (libelle, extract(month from auj), extract(year from auj),
                '— Bonus ' || (pl.seuil / 1000)::int || 'k (' || v_mois || ') —',
                case when m.role = 'closer' then m.id end, case when m.role = 'setter' then m.id end,
                v_montant, case when m.role = 'closer' then v_montant else 0 end, case when m.role = 'setter' then v_montant else 0 end,
                'En attente', 'Bonus — Bonus ' || (pl.seuil / 1000)::int || 'k')
        returning id into id_ligne;
        insert into bonus_mensuels (user_id, mois, seuil, montant, paye_entry_id) values (m.id, v_mois, pl.seuil, v_montant, id_ligne);
        n := n + 1;
      end loop;
      -- Paliers payés mais redescendus sous le seuil (remboursement) : reprise
      for b in select * from bonus_mensuels where user_id = m.id and bonus_mensuels.mois = v_mois and seuil > cash loop
        insert into paye_entries (period_label, month, year, client_name, closer_id, setter_id, montant, commission, commission_setter, statut, notes)
        values (libelle, extract(month from auj), extract(year from auj),
                '— Reprise bonus ' || (b.seuil / 1000)::int || 'k (' || v_mois || ') —',
                case when m.role = 'closer' then m.id end, case when m.role = 'setter' then m.id end,
                -b.montant, case when m.role = 'closer' then -b.montant else 0 end, case when m.role = 'setter' then -b.montant else 0 end,
                'En attente', 'Bonus — Chargeback Bonus ' || (b.seuil / 1000)::int || 'k');
        delete from bonus_mensuels where user_id = b.user_id and bonus_mensuels.mois = b.mois and seuil = b.seuil;
        n := n + 1;
      end loop;
    end loop;
  end loop;
  return n;
end $$;
revoke execute on function calculer_bonus_mensuels() from public, anon, authenticated;

-- Bonus de décembre déjà entrés à la main (19 décembre) : comptés comme déjà payés
insert into bonus_mensuels (user_id, mois, seuil, montant, paye_entry_id)
select coalesce(closer_id, setter_id), '2026-12',
       (substring(notes from 'Bonus ([0-9]+)k')::int) * 1000, commission + commission_setter, id
from paye_entries
where notes ~ '^Bonus — Bonus [0-9]+k$' and created_at >= '2026-12-05'
on conflict do nothing;

select cron.schedule('bonus-mensuels', '7,37 * * * *', $$select calculer_bonus_mensuels()$$);
