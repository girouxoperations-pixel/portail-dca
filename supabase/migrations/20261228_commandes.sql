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
