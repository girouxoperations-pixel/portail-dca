-- Recherche universelle et fiche cliente 360 (fonctions appelées par le portail avec la clé de service).
-- Voir les migrations appliquées « recherche_clientes » et « fiche_cliente » dans Supabase.
create extension if not exists unaccent with schema extensions;

-- 1:1 hebdomadaire
create table if not exists un_a_un (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references profiles(id) on delete cascade,
  semaine      date not null,
  notes        text,
  engagements  jsonb not null default '[]',
  points_forts text,
  a_travailler text,
  maj          timestamptz not null default now(),
  maj_par      uuid references profiles(id),
  unique (user_id, semaine)
);
alter table un_a_un enable row level security;
