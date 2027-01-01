-- À chaque remboursement (total ou partiel), garder ce que la cliente avait payé avant qu'on baisse la vente.
create or replace function public.garder_encaisse_origine() returns trigger language plpgsql as $$
begin
  if new.encaisse_origine is null and coalesce(old.collected, 0) > coalesce(new.collected, 0)
     and (new.is_refunded or new.close_type = 'refund' or coalesce(new.notes, '') like '%REMB%') then
    new.encaisse_origine := old.collected;
  end if;
  return new;
end $$;
drop trigger if exists garder_encaisse_origine on public.cash_entries;
create trigger garder_encaisse_origine before update on public.cash_entries
  for each row execute function public.garder_encaisse_origine();
