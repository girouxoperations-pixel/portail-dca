-- Remplissage automatique de Mon suivi (fonction stats-auto, toutes les 15 min via pg_cron).
-- « auto » garde la dernière valeur automatique de chaque champ : un champ différent = corrigé à la main.
alter table setter_entries add column if not exists auto jsonb;
alter table closer_entries add column if not exists auto jsonb;
