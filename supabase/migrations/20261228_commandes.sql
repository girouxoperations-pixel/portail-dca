-- Commandes données à la plateforme (onglet « Faire » de la recherche) : texte, actions faites et preuve.
create table if not exists public.commandes (
  id        uuid primary key default gen_random_uuid(),
  le        timestamptz not null default now(),
  user_id   uuid references public.profiles(id) on delete set null,
  texte     text not null,
  actions   jsonb,
  resultat  jsonb
);
create index if not exists commandes_le_idx on public.commandes (le desc);
alter table public.commandes enable row level security;

-- Le journal des activités suit aussi les fiches CSM et leurs tâches
do $$
declare t text;
begin
  foreach t in array array['csm_clients', 'csm_tasks'] loop
    execute format('drop trigger if exists journal_activite_trg on public.%I', t);
    execute format('create trigger journal_activite_trg after insert or update or delete on public.%I
                    for each row execute function public.journaliser_activite()', t);
  end loop;
end $$;

-- Noms de clientes qui ressemblent (fautes de frappe, accents), pour l'onglet Demander
create extension if not exists pg_trgm with schema extensions;
create or replace function public.recherche_clientes_floue(q text, nb integer default 6)
returns table(nom text, score real)
language sql stable security definer set search_path to 'public', 'extensions' as $$
  with noms as (
    select distinct client_name as nom from cash_entries where client_name is not null
    union select name from csm_clients where name is not null
    union select client_name from recurring_deals where client_name is not null
  )
  select nom, greatest(similarity(norm_nom(nom), norm_nom(q)), word_similarity(norm_nom(q), norm_nom(nom))) as score
  from noms
  where norm_nom(nom) % norm_nom(q) or norm_nom(q) <% norm_nom(nom)
  order by score desc
  limit nb
$$;
revoke all on function public.recherche_clientes_floue(text, integer) from anon, authenticated;
