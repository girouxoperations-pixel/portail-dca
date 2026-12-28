-- Journal des activités cash et paie : chaque ajout, modification ou suppression dans les tables
-- d'argent est noté avec l'heure, la personne (si connue) et les champs changés.
-- Sert au Rapport quotidien de la head CSM.

create table if not exists public.journal_activite (
  id         bigserial primary key,
  le         timestamptz not null default now(),
  table_nom  text not null,
  operation  text not null,           -- INSERT, UPDATE, DELETE
  ligne_id   text,
  acteur     uuid,                    -- null = automatisation (GHL, Make, cron)
  avant      jsonb,                   -- UPDATE : seulement les champs changés ; DELETE : la ligne
  apres      jsonb,                   -- UPDATE : seulement les champs changés ; INSERT : la ligne
  champs     text[]
);
create index if not exists journal_activite_le_idx on public.journal_activite (le desc);
create index if not exists journal_activite_ligne_idx on public.journal_activite (table_nom, ligne_id);
alter table public.journal_activite enable row level security;

create or replace function public.journaliser_activite() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_avant jsonb; v_apres jsonb; v_champs text[] := '{}'; k text;
  v_acteur uuid; v_hdr text; v_id text;
begin
  begin
    v_hdr := nullif(current_setting('request.headers', true), '')::json ->> 'x-acteur';
    v_acteur := coalesce(nullif(v_hdr, '')::uuid, auth.uid());
  exception when others then
    v_acteur := null;
  end;

  if tg_op = 'INSERT' then
    v_apres := to_jsonb(new);
  elsif tg_op = 'DELETE' then
    v_avant := to_jsonb(old);
  else
    v_avant := '{}'; v_apres := '{}';
    for k in select jsonb_object_keys(to_jsonb(new)) loop
      if k in ('updated_at') then continue; end if;
      if (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
        v_champs := v_champs || k;
        v_avant := v_avant || jsonb_build_object(k, to_jsonb(old) -> k);
        v_apres := v_apres || jsonb_build_object(k, to_jsonb(new) -> k);
      end if;
    end loop;
    if array_length(v_champs, 1) is null then return new; end if;
  end if;

  v_id := coalesce(to_jsonb(coalesce(new, old)) ->> 'id',
                   to_jsonb(coalesce(new, old)) ->> 'period_label',
                   to_jsonb(coalesce(new, old)) ->> 'mois');

  insert into public.journal_activite (table_nom, operation, ligne_id, acteur, avant, apres, champs)
  values (tg_table_name, tg_op, v_id, v_acteur, v_avant, v_apres, nullif(v_champs, '{}'));
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'cash_entries', 'paye_entries', 'recurring_deals', 'recurring_occurrences', 'paies',
    'paie_validations', 'alveo_deals', 'alveo_payments', 'alveo_creances', 'csm_commissions',
    'paiements_recus', 'bonus_mensuels', 'clotures_mois', 'signalements_ventes'
  ] loop
    execute format('drop trigger if exists journal_activite_trg on public.%I', t);
    execute format('create trigger journal_activite_trg after insert or update or delete on public.%I
                    for each row execute function public.journaliser_activite()', t);
  end loop;
end $$;
