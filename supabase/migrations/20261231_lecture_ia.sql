-- Onglet Demander : lecture seule de toutes les tables utiles, avec deux rôles sans droit d'écriture.
-- lecture_ia : gestion (admins, head CSM, CSM). lecture_ia_admin : + paie, commissions, 1:1.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'lecture_ia') then create role lecture_ia nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'lecture_ia_admin') then create role lecture_ia_admin nologin; end if;
end $$;
grant lecture_ia to lecture_ia_admin;
-- Les politiques RLS sont pensées pour les membres connectés : ces rôles de lecture les contournent (droits SELECT seulement)
alter role lecture_ia bypassrls;
alter role lecture_ia_admin bypassrls;
grant lecture_ia, lecture_ia_admin to postgres;
grant usage on schema public to lecture_ia, lecture_ia_admin;

create or replace view public.v_equipe as select id, full_name, role, roles, active from public.profiles;

do $$
declare t text;
begin
  foreach t in array array[
    'actions_rosalie','agenda_closers','alveo_creances','alveo_deals','alveo_payments','appels_setting','appels_setting_clientes',
    'appels_setting_collecte','backend_entries','backend_notes','backend_suivis','call_analyses','call_daily_reports','cash_entries',
    'cash_monthly_snapshots','chasse_duels','chasse_monthly_results','chasse_players','chasse_setter_results','chasse_weeks',
    'client_followups','clients_registry','closer_entries','clotures_mois','cm_followups','csm_clients','csm_rdv_ghl','csm_tasks',
    'examen_demandes','examen_lots','examen_resultats','ghl_contacts_csm','journal_activite','management_tasks','monthly_stats',
    'niveaux_membres','niveaux_vente','objectifs_csm_semaine','objectifs_entreprise','objectifs_vente','paiements_recus','pl_months',
    'prospect_followups','rapport_regles','rdv_closers','recurring_deals','recurring_occurrences','relances_recurrents','remboursements',
    'revues_hebdo','setter_entries','signalements_ventes','taches_csm','user_goals','weekly_perf','v_equipe','commandes'
  ] loop
    execute format('grant select on public.%I to lecture_ia', t);
  end loop;
  foreach t in array array['paye_entries','paies','paie_validations','bonus_mensuels','paliers_bonus','plans_remuneration','csm_commissions','un_a_un'] loop
    execute format('grant select on public.%I to lecture_ia_admin', t);
  end loop;
end $$;

-- Une fonction par rôle, qui lui appartient : elle s'exécute avec ses seuls droits (SELECT), en lecture seule.
create or replace function public.requete_lecture_gestion(q text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; propre text := regexp_replace(q, ';\s*$', '');
begin
  if propre !~* '^\s*(select|with)\s' then raise exception 'Seules les requêtes SELECT sont permises'; end if;
  if position(';' in propre) > 0 then raise exception 'Une seule requête à la fois'; end if;
  if propre ~* '(pg_|auth\.|storage\.|information_schema|vault\.|dblink|lo_|copy\s|set_config|current_setting)' then raise exception 'Table ou fonction non permise'; end if;
  set local transaction_read_only = on;
  set local statement_timeout = '5s';
  execute format('select coalesce(jsonb_agg(t), ''[]''::jsonb) from (select * from (%s) s limit 300) t', propre) into r;
  return r;
end $$;
create or replace function public.requete_lecture_admin(q text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; propre text := regexp_replace(q, ';\s*$', '');
begin
  if propre !~* '^\s*(select|with)\s' then raise exception 'Seules les requêtes SELECT sont permises'; end if;
  if position(';' in propre) > 0 then raise exception 'Une seule requête à la fois'; end if;
  if propre ~* '(pg_|auth\.|storage\.|information_schema|vault\.|dblink|lo_|copy\s|set_config|current_setting)' then raise exception 'Table ou fonction non permise'; end if;
  set local transaction_read_only = on;
  set local statement_timeout = '5s';
  execute format('select coalesce(jsonb_agg(t), ''[]''::jsonb) from (select * from (%s) s limit 300) t', propre) into r;
  return r;
end $$;
grant create on schema public to lecture_ia, lecture_ia_admin;
alter function public.requete_lecture_gestion(text) owner to lecture_ia;
alter function public.requete_lecture_admin(text) owner to lecture_ia_admin;
revoke create on schema public from lecture_ia, lecture_ia_admin;
revoke all on function public.requete_lecture_gestion(text) from public, anon, authenticated;
revoke all on function public.requete_lecture_admin(text) from public, anon, authenticated;
grant execute on function public.requete_lecture_gestion(text) to service_role;
grant execute on function public.requete_lecture_admin(text) to service_role;
