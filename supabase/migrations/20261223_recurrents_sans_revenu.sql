-- Un versement récurrent est du cash encaissé sur une vente déjà comptée : il n'ajoute aucun revenu.
create or replace function recurrent_sans_revenu() returns trigger language plpgsql as $$
begin
  if new.close_type = 'recurring' or coalesce(new.notes, '') like 'Récurrent%' or coalesce(new.notes, '') like 'Versement%' then
    new.montant_courant := 0;
  end if;
  return new;
end $$;
drop trigger if exists trg_recurrent_sans_revenu on cash_entries;
create trigger trg_recurrent_sans_revenu before insert or update on cash_entries for each row execute function recurrent_sans_revenu();

update cash_entries set montant_courant = 0
where montant_courant <> 0 and (close_type = 'recurring' or coalesce(notes, '') like 'Récurrent%' or coalesce(notes, '') like 'Versement%'
   or id in (select cash_entry_id from recurring_occurrences where cash_entry_id is not null));
