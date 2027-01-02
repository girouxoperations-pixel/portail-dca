-- Photo quotidienne du niveau de risque, pour repérer les clientes qui deviennent « À appeler » d'un jour à l'autre.
create table if not exists public.risque_historique (
  jour          date not null,
  csm_client_id uuid not null references public.csm_clients(id) on delete cascade,
  niveau        text not null,
  primary key (jour, csm_client_id)
);
alter table public.risque_historique enable row level security;
grant select on public.risque_historique to lecture_ia, lecture_ia_admin;

-- Résumé du matin dans Slack (#clientes-a-risques) : la fonction vérifie chaque heure et n'envoie qu'une fois, vers 8 h 30 (heure du Québec).
select cron.schedule('risque-resume', '31 * * * *',
  $c$select net.http_get('https://regpcbvbptmynandccnj.supabase.co/functions/v1/risque-resume?key=Rrc4bd744c1259d8dea744b898bc63', timeout_milliseconds := 60000)$c$);
