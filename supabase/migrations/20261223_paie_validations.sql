-- Validation de la paie personne par personne : la gestion valide chaque relevé,
-- et chaque membre peut confirmer sa propre paie ou signaler un problème.
create table if not exists paie_validations (
  period_label text not null,
  user_id uuid not null references profiles(id) on delete cascade,
  total_valide numeric,                 -- total au moment de la validation (si le total change, il faut revalider)
  valide_par uuid references profiles(id),
  valide_le timestamptz,
  membre_statut text check (membre_statut in ('ok','probleme')),
  membre_commentaire text,
  membre_total numeric,
  membre_le timestamptz,
  primary key (period_label, user_id)
);
alter table paie_validations enable row level security;
