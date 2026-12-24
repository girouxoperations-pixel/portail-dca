-- Calculateur d'investissement : rendement choisi, hausse annuelle du versement, âge et objectif
alter table plans_investissement add column if not exists taux numeric not null default 0.10;
alter table plans_investissement add column if not exists hausse numeric not null default 0;
alter table plans_investissement add column if not exists age int;
alter table plans_investissement add column if not exists objectif numeric;
