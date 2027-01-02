-- Connexions Circle des élèves (copie synchronisée par la fonction circle-sync) et calcul des clientes à risque.
create table if not exists public.circle_membres (
  id                  bigint primary key,
  email               text,
  nom                 text,
  derniere_connexion  timestamptz,
  membre_depuis       timestamptz,
  profil_confirme     boolean not null default false,
  actif               boolean not null default true,
  publications        integer not null default 0,
  commentaires        integer not null default 0,
  synchro_le          timestamptz not null default now()
);
create index if not exists circle_membres_email on public.circle_membres (lower(email));
alter table public.circle_membres enable row level security;
grant select on public.circle_membres to lecture_ia, lecture_ia_admin;

-- Une ligne par cliente active dans ses 92 jours, avec ses signaux d'alerte.
-- niveau : rouge (à appeler aujourd'hui) · orange (à surveiller) · jaune (léger) · ok
drop function if exists public.clientes_a_risque();
create or replace function public.clientes_a_risque(p_noms text[] default null)
returns table (id uuid, nom text, csm_id uuid, csm_nom text, jour integer, email text,
               derniere_connexion timestamptz, jours_sans_connexion integer, participation integer,
               niveau text, score integer, raisons jsonb)
language sql stable security definer set search_path to 'public', 'extensions'
as $$
  with auj as (select (now() at time zone 'America/Toronto')::date ajd),
  cl as (
    select c.*, (select ajd from auj) - c.enrollment_date as j,
      lower(coalesce(nullif(c.email, ''),
        (select g.email from csm_rdv_ghl r join ghl_contacts_csm g on g.contact_id = r.contact_id where r.client_id = c.id and coalesce(g.email, '') <> '' limit 1),
        (select nullif(e.client_email, '') from cash_entries e where e.id = c.cash_entry_id))) as courriel
    from csm_clients c
    where c.status = 'active' and c.enrollment_date is not null
      and c.enrollment_date between (select ajd from auj) - 92 and (select ajd from auj)
      and (p_noms is null or norm_nom(c.name) in (select norm_nom(x) from unnest(p_noms) x))
  ),
  cm as (
    select m.*, lower(m.email) as courriel, norm_nom(m.nom) as k, count(*) over (partition by norm_nom(m.nom)) as homonymes
    from circle_membres m
  ),
  avec as (
    select cl.*, coalesce(pe.derniere_connexion, pn.derniere_connexion) as vu,
      coalesce(pe.profil_confirme, pn.profil_confirme) as profil_confirme,
      coalesce(pe.publications, pn.publications, 0) + coalesce(pe.commentaires, pn.commentaires, 0) as part,
      coalesce(pe.id, pn.id) as membre
    from cl
    left join lateral (select * from cm where cm.courriel = cl.courriel order by cm.derniere_connexion desc nulls last limit 1) pe on cl.courriel is not null
    left join lateral (select * from cm where cm.k = norm_nom(cl.name) and cm.homonymes = 1 limit 1) pn on true
  ),
  retards as (
    select norm_nom(d.client_name) k, sum(o.montant_attendu) montant, max((select ajd from auj) - o.date_attendue) jours
    from recurring_occurrences o join recurring_deals d on d.id = o.recurring_deal_id
    where d.actif and not d.is_backend and not o.recu and o.date_attendue < (select ajd from auj) - 3
    group by 1
  ),
  signaux as (
    select a.id, s.niveau, s.texte
    from avec a
    left join retards r on r.k = norm_nom(a.name)
    cross join lateral (values
      -- Circle jamais activé
      (case when a.j >= 2 and (a.membre is null or not a.profil_confirme) then 'rouge' end,
       case when a.membre is null then 'Introuvable dans Circle : accès pas activé (ou courriel différent)' else 'N''a pas encore activé son accès Circle' end),
      -- Connexion
      (case when a.vu is null or not a.profil_confirme then null
            when a.j <= 30 and (select ajd from auj) - (a.vu at time zone 'America/Toronto')::date >= 3 then 'rouge'
            when (select ajd from auj) - (a.vu at time zone 'America/Toronto')::date >= 7 then 'rouge'
            when (select ajd from auj) - (a.vu at time zone 'America/Toronto')::date >= 3 then 'orange' end,
       'Pas connectée à Circle depuis ' || ((select ajd from auj) - (a.vu at time zone 'America/Toronto')::date) || ' jours'),
      -- Onboarding
      (case when a.j >= 7 and not coalesce(a.onboarding_done, false) and not (a.onboarding_date is not null and a.onboarding_date <= (select ajd from auj)) then 'orange' end,
       'Onboarding pas encore fait (jour ' || a.j || ')'),
      -- Rencontres manquées
      (case when (coalesce(a.m1_missed, false) and not coalesce(a.onboarding_done, false))
              or (coalesce(a.m2_missed, false) and not coalesce(a.m2_done, false))
              or (coalesce(a.m3_missed, false) and not coalesce(a.m3_done, false))
              or (coalesce(a.m4_missed, false) and not coalesce(a.m4_done, false)) then 'orange' end,
       'A manqué une rencontre (' || concat_ws(', ',
          case when coalesce(a.m1_missed, false) and not coalesce(a.onboarding_done, false) then 'onboarding' end,
          case when coalesce(a.m2_missed, false) and not coalesce(a.m2_done, false) then 'M2' end,
          case when coalesce(a.m3_missed, false) and not coalesce(a.m3_done, false) then 'M3' end,
          case when coalesce(a.m4_missed, false) and not coalesce(a.m4_done, false) then 'M4' end) || ') sans la reprendre'),
      -- Paiement en retard
      (case when r.k is not null then 'rouge' end,
       'Versement en retard : ' || replace(to_char(coalesce(r.montant, 0), 'FM999999990.00'), '.', ',') || ' $ depuis ' || coalesce(r.jours, 0) || ' jours'),
      -- Participation
      (case when a.j >= 14 and a.profil_confirme and a.part = 0 then 'jaune' end,
       'N''a rien publié ni commenté dans Circle'),
      -- Certification setter
      (case when a.j >= 60 and not coalesce(a.cert_setter_done, false) then 'orange' end,
       'Pas encore certifiée setter au jour ' || a.j)
    ) s(niveau, texte)
    where s.niveau is not null
  )
  select a.id, a.name, a.csm_id, (select full_name from profiles p where p.id = a.csm_id), a.j, a.courriel,
    a.vu, case when a.vu is null then null else (select ajd from auj) - (a.vu at time zone 'America/Toronto')::date end, a.part,
    coalesce((select case max(case s.niveau when 'rouge' then 3 when 'orange' then 2 else 1 end) when 3 then 'rouge' when 2 then 'orange' when 1 then 'jaune' end
              from signaux s where s.id = a.id), 'ok'),
    coalesce((select sum(case s.niveau when 'rouge' then 3 when 'orange' then 2 else 1 end) from signaux s where s.id = a.id), 0)::int,
    coalesce((select jsonb_agg(jsonb_build_object('niveau', s.niveau, 'texte', s.texte) order by case s.niveau when 'rouge' then 1 when 'orange' then 2 else 3 end)
              from signaux s where s.id = a.id), '[]'::jsonb)
  from avec a
$$;
revoke all on function public.clientes_a_risque(text[]) from public, anon, authenticated;

-- Synchro Circle toutes les heures (la fonction ne fait rien tant que le secret CIRCLE_API_TOKEN n'est pas ajouté).
select cron.schedule('circle-sync', '12 * * * *',
  $c$select net.http_get('https://regpcbvbptmynandccnj.supabase.co/functions/v1/circle-sync?key=Cs5c9634dab39ebc9bc80eb7f65385', timeout_milliseconds := 150000)$c$);
