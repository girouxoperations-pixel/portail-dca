-- Suivi des paiements Alveo sautés : un dossier par élève, un événement par étape.
-- Make (scénario « Paiements-Principal », branche « Prélèvement refusé ») appelle
-- l'edge function alveo-defaut, qui appelle enregistrer_defaut_alveo().

create table if not exists public.alveo_dossiers (
  id              uuid primary key default gen_random_uuid(),
  client_name     text not null,
  alveo_deal_id   uuid references public.alveo_deals(id) on delete set null,
  courriel        text,
  etape           text not null default 'avisee'
                  check (etape in ('avisee','relancee','entente','regle','suspendu','collection','ferme')),
  montant_du      numeric not null default 0,   -- somme des prélèvements refusés non réglés
  nb_defauts      int     not null default 0,
  solde_alveo     numeric,                       -- solde restant chez Alveo (dernier avis)
  entente_le      date,                          -- date promise par l'élève
  ouvert_le       timestamptz not null default now(),
  derniere_action timestamptz not null default now(),
  ferme_le        timestamptz,
  note            text
);
create index if not exists alveo_dossiers_ouverts on public.alveo_dossiers (etape) where etape not in ('regle','ferme');

create table if not exists public.alveo_dossier_evenements (
  id          uuid primary key default gen_random_uuid(),
  dossier_id  uuid not null references public.alveo_dossiers(id) on delete cascade,
  type        text not null check (type in ('defaut','courriel','relance','entente','regle','suspendu','collection','ferme','reouvert','note')),
  montant     numeric,
  detail      text,
  source      text not null default 'portail',   -- 'make' ou 'portail'
  par         uuid,
  cle         text unique,                        -- déduplication des appels Make
  cree_le     timestamptz not null default now()
);
create index if not exists alveo_evt_dossier on public.alveo_dossier_evenements (dossier_id, cree_le);

alter table public.alveo_dossiers enable row level security;
alter table public.alveo_dossier_evenements enable row level security;

-- Enregistre un prélèvement refusé. Idempotent grâce à la clé.
create or replace function public.enregistrer_defaut_alveo(
  p_payeur text, p_montant numeric, p_reference text, p_courriel_envoye boolean, p_courriel text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cle   text := 'make:' || norm_nom(p_payeur) || ':' || coalesce(p_montant::text,'') || ':' || coalesce(norm_nom(p_reference),'');
  v_deal  uuid;
  v_dos   alveo_dossiers%rowtype;
  v_solde numeric;
  v_nouveau boolean := false;
begin
  if exists (select 1 from alveo_dossier_evenements where cle = v_cle) then
    return jsonb_build_object('ok', true, 'doublon', true);
  end if;

  select id into v_deal from alveo_deals
   where norm_nom(client_name) = norm_nom(p_payeur) and statut <> 'annulé'
   order by deal_date desc limit 1;

  v_solde := nullif(replace(replace(substring(p_reference from 'solde\s*([0-9][0-9 ]*[.,]?[0-9]*)'), ' ', ''), ',', '.'), '')::numeric;

  select * into v_dos from alveo_dossiers
   where etape not in ('ferme')
     and (alveo_deal_id = v_deal or norm_nom(client_name) = norm_nom(p_payeur))
   order by ouvert_le desc limit 1;

  if v_dos.id is null then
    insert into alveo_dossiers (client_name, alveo_deal_id, courriel, solde_alveo)
    values (trim(p_payeur), v_deal, p_courriel, v_solde) returning * into v_dos;
    v_nouveau := true;
  elsif v_dos.etape = 'regle' then
    update alveo_dossiers set etape = 'avisee', ferme_le = null, entente_le = null where id = v_dos.id;
    insert into alveo_dossier_evenements (dossier_id, type, detail, source) values (v_dos.id, 'reouvert', 'Nouveau prélèvement refusé', 'make');
  end if;

  insert into alveo_dossier_evenements (dossier_id, type, montant, detail, source, cle)
  values (v_dos.id, 'defaut', p_montant, p_reference, 'make', v_cle);

  if p_courriel_envoye then
    insert into alveo_dossier_evenements (dossier_id, type, detail, source)
    values (v_dos.id, 'courriel', 'Avis « Défaut de paiement » envoyé automatiquement', 'make');
  end if;

  update alveo_dossiers set
    montant_du      = montant_du + coalesce(p_montant, 0),
    nb_defauts      = nb_defauts + 1,
    solde_alveo     = coalesce(v_solde, solde_alveo),
    courriel        = coalesce(courriel, p_courriel),
    derniere_action = now()
  where id = v_dos.id;

  return jsonb_build_object('ok', true, 'dossier', v_dos.id, 'nouveau', v_nouveau, 'deal_trouve', v_deal is not null);
end $$;
revoke all on function public.enregistrer_defaut_alveo(text, numeric, text, boolean, text) from public, anon, authenticated;

-- ── Ajout : étape « En discussion » (l'élève a répondu) ─────────────
alter table public.alveo_dossiers drop constraint if exists alveo_dossiers_etape_check;
alter table public.alveo_dossiers add constraint alveo_dossiers_etape_check
  check (etape in ('avisee','relancee','discussion','entente','regle','suspendu','collection','ferme'));
alter table public.alveo_dossiers add column if not exists repondu_le timestamptz;
alter table public.alveo_dossier_evenements drop constraint if exists alveo_dossier_evenements_type_check;
alter table public.alveo_dossier_evenements add constraint alveo_dossier_evenements_type_check
  check (type in ('defaut','courriel','relance','repondu','entente','regle','suspendu','collection','ferme','reouvert','note'));

create or replace function public.marquer_reponse_alveo(p_courriel text, p_sujet text, p_recu timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_dos alveo_dossiers%rowtype; v_cle text;
begin
  select * into v_dos from alveo_dossiers
   where lower(trim(courriel)) = lower(trim(p_courriel))
     and etape in ('avisee','relancee','suspendu')
     and ouvert_le <= p_recu
   order by ouvert_le desc limit 1;
  if v_dos.id is null then return jsonb_build_object('ok', true, 'dossier', null); end if;
  v_cle := 'courriel:' || v_dos.id || ':' || to_char(p_recu, 'YYYYMMDDHH24MISS');
  insert into alveo_dossier_evenements (dossier_id, type, detail, source, cle)
  values (v_dos.id, 'repondu', 'Réponse reçue par courriel : ' || coalesce(left(p_sujet, 150), ''), 'make', v_cle)
  on conflict (cle) do nothing;
  update alveo_dossiers set etape = 'discussion', repondu_le = p_recu, derniere_action = now() where id = v_dos.id;
  return jsonb_build_object('ok', true, 'dossier', v_dos.id, 'nom', v_dos.client_name);
end $$;
revoke all on function public.marquer_reponse_alveo(text, text, timestamptz) from public, anon, authenticated;

-- ── Ajout : séquence de courriels (migrations alveo_sequence_courriels, calcul_alveo_inscription,
--    alveo_dossiers_envois_manuels, appliquées en production le 2 janvier 2027) ──────────────────
-- Colonnes : csm_client_id, prenom, date_prevue, montant_refuse, c1_le … c6_pret_le, fiche_demandee_le,
--   fiche_total, fiche_solde_avant, capital_alveo, capital_source, capital_confirme_le, pct_formation,
--   pct_source, pct_le, acces_retire_le, alerte_c4_le, calcul (jsonb), md_envoyee_le, c6_envoye_le.
-- Étapes ajoutées : recouvrement, mise_en_demeure. Types d'événements ajoutés : fiche, capital, pourcentage,
--   acces_retire, recouvrement, mise_en_demeure, resiliation, brouillon, alerte.
-- Fonctions : lier_dossier_alveo_csm(uuid), calcul_alveo(uuid, date) (méthode des remboursements, six services,
--   grille 4 000 $ ou 5 000 $, TPS 5 %, TVQ 9,975 %), enregistrer_defaut_alveo(... p_prenom) et
--   marquer_reponse_alveo (arrête aussi la séquence en recouvrement).
-- Tâche pg_cron « alveo-sequence » : '17 * * * *' → edge function alveo-sequence.
-- Définitions complètes : voir l'historique des migrations Supabase (list_migrations).
