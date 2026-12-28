-- Synchro des rendez-vous CSM de GHL (appliquée en production le 28 déc. 2026 via MCP Supabase :
-- migrations csm_rdv_ghl_synchro + csm_rdv_ghl_liaison_rapide).
-- Tables : csm_rdv_ghl (rendez-vous), ghl_contacts_csm (contacts GHL).
-- Fonctions : lier_rdv_ghl_clients() (associe chaque rendez-vous à sa fiche : courriel, téléphone, nom),
--             appliquer_rdv_ghl() (showed -> rencontre faite, noshow -> no show, nouvelle date -> date de l'étape).
-- Vue : csm_rdv_annules (étape annulée sans nouveau rendez-vous ; alerte après 7 jours).
-- Fonction Edge : ghl-csm-rdv, appelée par pg_cron (tâche « ghl-csm-rdv », aux 30 minutes : 3 et 33).
-- Voir la définition complète dans supabase_migrations.schema_migrations (versions csm_rdv_ghl_synchro et csm_rdv_ghl_liaison_rapide).

-- ===== csm_rdv_ghl_synchro =====
-- Rendez-vous CSM synchronisés depuis GHL (Onboarding, Meeting #2, #3, #4, meeting avec Jacinthe)
create table if not exists public.csm_rdv_ghl (
  id               text primary key,             -- id de l'événement GHL
  calendar_id      text not null,
  etape            text not null check (etape in ('onboarding','m2','m3','m4','autre')),
  contact_id       text,
  client_id        uuid references public.csm_clients(id) on delete set null,
  titre            text,
  debut            timestamptz not null,
  statut           text,                          -- confirmed, new, showed, noshow, cancelled, invalid, supprime
  assigned_user_id text,
  ajoute_le        timestamptz,
  maj_ghl          timestamptz,
  statut_applique  text,                          -- dernier statut déjà appliqué à la fiche CSM
  debut_applique   timestamptz,                   -- dernière date déjà appliquée à la fiche CSM
  applique_le      timestamptz,
  synchro_le       timestamptz not null default now()
);
create index if not exists csm_rdv_ghl_client_idx  on public.csm_rdv_ghl(client_id);
create index if not exists csm_rdv_ghl_contact_idx on public.csm_rdv_ghl(contact_id);
create index if not exists csm_rdv_ghl_debut_idx   on public.csm_rdv_ghl(debut);

create table if not exists public.ghl_contacts_csm (
  contact_id text primary key,
  nom        text,
  email      text,
  telephone  text,
  cherche_le timestamptz not null default now()
);

alter table public.csm_rdv_ghl      enable row level security;
alter table public.ghl_contacts_csm enable row level security;

-- Associe chaque rendez-vous à la fiche CSM : courriel, puis téléphone, puis nom.
-- Si une cliente a plusieurs fiches (réinscription), on prend la fiche inscrite avant le rendez-vous.
create or replace function public.lier_rdv_ghl_clients() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with fiches as (
    select c.id, c.enrollment_date, lower(trim(c.name)) nom,
           lower(trim(coalesce(c.email, e.client_email))) email,
           right(regexp_replace(coalesce(c.phone, e.client_phone, ''), '\D', '', 'g'), 10) tel
    from csm_clients c left join cash_entries e on e.id = c.cash_entry_id
  ), choix as (
    select r.id rdv_id, (
      select f.id from fiches f
      where (g.email is not null and f.email = lower(trim(g.email)))
         or (length(right(regexp_replace(coalesce(g.telephone,''), '\D', '', 'g'), 10)) = 10
             and f.tel = right(regexp_replace(coalesce(g.telephone,''), '\D', '', 'g'), 10))
         or (g.nom is not null and f.nom = lower(trim(g.nom)))
      order by (g.email is not null and f.email = lower(trim(g.email))) desc,
               (f.enrollment_date <= (r.debut at time zone 'America/Toronto')::date + 1) desc,
               f.enrollment_date desc
      limit 1) client_id
    from csm_rdv_ghl r join ghl_contacts_csm g on g.contact_id = r.contact_id
  )
  update csm_rdv_ghl r set client_id = choix.client_id
  from choix where choix.rdv_id = r.id and r.client_id is distinct from choix.client_id;
  get diagnostics n = row_count;
  return n;
end $$;

-- Applique à la fiche CSM ce que GHL dit, une seule fois par changement (la CSM peut corriger ensuite) :
--   showed  -> rencontre faite, plus « no show », date = date du rendez-vous
--   noshow  -> no show, pas faite, date = date du rendez-vous
--   confirmed / new -> date = date du rendez-vous (pour M4 : seulement si une date M4 existait déjà,
--                      pour ne pas contourner la certification setter qui se fait à la réservation du M4)
-- Seul le dernier rendez-vous non annulé de chaque étape compte.
create or replace function public.appliquer_rdv_ghl() returns integer
language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0; d date;
begin
  for r in
    select x.* from (
      select rv.*, row_number() over (partition by rv.client_id, rv.etape order by rv.debut desc) rang
      from csm_rdv_ghl rv
      where rv.client_id is not null and rv.etape <> 'autre'
        and coalesce(rv.statut,'') not in ('cancelled','invalid','supprime')
    ) x
    where x.rang = 1
      and (x.statut is distinct from x.statut_applique or x.debut is distinct from x.debut_applique)
  loop
    d := (r.debut at time zone 'America/Toronto')::date;
    if r.etape = 'onboarding' then
      if r.statut = 'showed' then
        update csm_clients set onboarding_date = d, onboarding_done = true, m1_missed = false where id = r.client_id;
      elsif r.statut = 'noshow' then
        update csm_clients set onboarding_date = d, onboarding_done = false, m1_missed = true where id = r.client_id;
      else
        update csm_clients set onboarding_date = d where id = r.client_id;
      end if;
    elsif r.etape = 'm2' then
      if r.statut = 'showed' then update csm_clients set m2_date = d, m2_done = true, m2_missed = false where id = r.client_id;
      elsif r.statut = 'noshow' then update csm_clients set m2_date = d, m2_done = false, m2_missed = true where id = r.client_id;
      else update csm_clients set m2_date = d where id = r.client_id; end if;
    elsif r.etape = 'm3' then
      if r.statut = 'showed' then update csm_clients set m3_date = d, m3_done = true, m3_missed = false where id = r.client_id;
      elsif r.statut = 'noshow' then update csm_clients set m3_date = d, m3_done = false, m3_missed = true where id = r.client_id;
      else update csm_clients set m3_date = d where id = r.client_id; end if;
    elsif r.etape = 'm4' then
      if r.statut = 'showed' then update csm_clients set m4_date = d, m4_done = true, m4_missed = false where id = r.client_id and m4_date is not null;
      elsif r.statut = 'noshow' then update csm_clients set m4_date = d, m4_done = false, m4_missed = true where id = r.client_id and m4_date is not null;
      else update csm_clients set m4_date = d where id = r.client_id and m4_date is not null; end if;
    end if;
    n := n + 1;
  end loop;
  -- Tout ce qui a été vu est maintenant « appliqué » (y compris les annulations et les anciens rendez-vous)
  update csm_rdv_ghl set statut_applique = statut, debut_applique = debut, applique_le = now()
  where statut is distinct from statut_applique or debut is distinct from debut_applique;
  return n;
end $$;

-- Étapes annulées sans nouveau rendez-vous, pour les clientes actives.
-- Pas d'alerte si l'étape est déjà faite, ou si un rendez-vous existe pour cette étape ou une étape suivante.
create or replace view public.csm_rdv_annules as
with etapes(etape, ordre) as (values ('onboarding',1),('m2',2),('m3',3),('m4',4)),
dernier_annule as (
  select distinct on (rv.client_id, rv.etape) rv.*, coalesce(least(rv.maj_ghl, rv.debut), rv.debut) annule_le
  from csm_rdv_ghl rv
  where rv.client_id is not null and rv.statut = 'cancelled' and rv.etape <> 'autre'
  order by rv.client_id, rv.etape, rv.debut desc
)
select a.client_id, a.etape, a.id rdv_id, a.debut date_annulee, a.annule_le,
       greatest(0, (current_date - (a.annule_le at time zone 'America/Toronto')::date))::int jours,
       (current_date - (a.annule_le at time zone 'America/Toronto')::date) >= 7 alerte
from dernier_annule a
join etapes ea on ea.etape = a.etape
join csm_clients c on c.id = a.client_id
where c.status = 'active'
  and not (case a.etape when 'onboarding' then coalesce(c.onboarding_done,false)
                        when 'm2' then coalesce(c.m2_done,false)
                        when 'm3' then coalesce(c.m3_done,false)
                        else coalesce(c.m4_done,false) end)
  and not exists (
    select 1 from csm_rdv_ghl b join etapes eb on eb.etape = b.etape
    where b.client_id = a.client_id
      and coalesce(b.statut,'') not in ('cancelled','invalid','supprime')
      and ((b.etape = a.etape and (b.debut > a.debut or b.ajoute_le > a.annule_le)) or eb.ordre > ea.ordre)
  )
  and not (case a.etape when 'onboarding' then coalesce(c.m2_done,false) or coalesce(c.m3_done,false) or coalesce(c.m4_done,false)
                        when 'm2' then coalesce(c.m3_done,false) or coalesce(c.m4_done,false)
                        when 'm3' then coalesce(c.m4_done,false)
                        else false end);

revoke all on public.csm_rdv_annules from anon, authenticated;
revoke execute on function public.lier_rdv_ghl_clients() from anon, authenticated, public;
revoke execute on function public.appliquer_rdv_ghl() from anon, authenticated, public;;

-- ===== csm_rdv_ghl_liaison_rapide =====
create or replace function public.lier_rdv_ghl_clients() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  with fiches as materialized (
    select c.id, c.enrollment_date, nullif(lower(trim(c.name)),'') nom,
           nullif(lower(trim(coalesce(c.email, e.client_email))),'') email,
           nullif(right(regexp_replace(coalesce(c.phone, e.client_phone, ''), '\D', '', 'g'), 10),'') tel
    from csm_clients c left join cash_entries e on e.id = c.cash_entry_id
  ), g as materialized (
    select contact_id, nullif(lower(trim(email)),'') email, nullif(lower(trim(nom)),'') nom,
           nullif(right(regexp_replace(coalesce(telephone,''), '\D', '', 'g'), 10),'') tel
    from ghl_contacts_csm
  ), cand as (
    select r.id rdv_id, f.id client_id, 3 force, f.enrollment_date, r.debut
      from csm_rdv_ghl r join g on g.contact_id = r.contact_id join fiches f on f.email = g.email
    union all
    select r.id, f.id, 2, f.enrollment_date, r.debut
      from csm_rdv_ghl r join g on g.contact_id = r.contact_id join fiches f on length(g.tel) = 10 and f.tel = g.tel
    union all
    select r.id, f.id, 1, f.enrollment_date, r.debut
      from csm_rdv_ghl r join g on g.contact_id = r.contact_id join fiches f on f.nom = g.nom
  ), meilleur as (
    select distinct on (rdv_id) rdv_id, client_id from cand
    order by rdv_id, force desc,
             (enrollment_date <= (debut at time zone 'America/Toronto')::date + 1) desc,
             enrollment_date desc
  )
  update csm_rdv_ghl r set client_id = m.client_id
  from meilleur m where m.rdv_id = r.id and r.client_id is distinct from m.client_id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.lier_rdv_ghl_clients() from anon, authenticated, public;;
