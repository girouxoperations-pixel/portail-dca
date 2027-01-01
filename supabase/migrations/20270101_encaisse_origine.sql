-- Garder ce que la cliente avait payé sur une vente remboursée (la vente est mise à 0 au remboursement).
alter table public.cash_entries add column if not exists encaisse_origine numeric;

-- Reprise : pour les ventes déjà remboursées, on retrouve le montant payé à partir des commissions
-- (closer 10 %, setter 5 %), en gardant le montant exact qui redonne les mêmes commissions au cent près.
with p as (
  select distinct on (cash_entry_id) cash_entry_id, commission c, coalesce(commission_setter, 0) s
  from public.paye_entries where commission > 0 and cash_entry_id is not null
  order by cash_entry_id, commission desc
), v as (
  select p.*, case when c > 0 then c / 0.10 else s / 0.05 end as brut from p
), cand as (
  select cash_entry_id, c, s, x, ordre from v,
  lateral (values (round(round(brut * 1.14975) / 1.14975, 2), 1), (round(round(brut * 1.14975 * 4) / 4 / 1.14975, 2), 2), (round(brut), 3), (round(round(brut * 3) / 3, 2), 4), (round(brut, 2), 5)) t(x, ordre)
), choix as (
  select distinct on (cash_entry_id) cash_entry_id, x from cand
  order by cash_entry_id,
    ((c = 0 or round(x * 0.10, 2) = c) and (s = 0 or round(x * 0.05, 2) = s)) desc, ordre
)
update public.cash_entries e set encaisse_origine = choix.x
from choix where e.id = choix.cash_entry_id and (e.is_refunded or e.close_type = 'refund') and e.encaisse_origine is null;

update public.cash_entries set encaisse_origine = collected
where (is_refunded or close_type = 'refund') and encaisse_origine is null and collected > 0;

-- Fiche cliente : ajoute le montant payé d'origine des ventes remboursées.
create or replace function public.fiche_cliente(n text)
 returns jsonb language sql stable security definer set search_path to 'public', 'extensions'
as $function$
  with cle as (select norm_nom(n) as k),
  courriels as (
    select distinct lower(e) as e from (
      select client_email as e from cash_entries, cle where norm_nom(client_name) = k
      union select email from csm_clients, cle where norm_nom(name) = k
      union select client_email from recurring_deals, cle where norm_nom(client_name) = k
    ) x where coalesce(e, '') <> ''
  ),
  pr as (select id, full_name from profiles)
  select jsonb_build_object(
    'courriels', (select coalesce(jsonb_agg(e), '[]') from courriels),
    'ventes', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'date', c.entry_date, 'nom', c.client_name, 'contrat', c.montant_courant, 'encaisse', c.collected,
        'encaisse_origine', c.encaisse_origine,
        'methode', c.methode, 'type', c.close_type, 'source', c.source_type, 'rembourse', c.is_refunded, 'rembourse_le', c.refunded_at, 'notes', c.notes,
        'telephone', c.client_phone, 'closer', (select full_name from pr where id = c.closed_by), 'setter', (select full_name from pr where id = c.set_by)) order by c.entry_date desc), '[]')
      from cash_entries c, cle where norm_nom(c.client_name) = k or lower(coalesce(c.client_email, '')) in (select e from courriels)),
    'recurrents', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'mensuel', d.montant_mensuel, 'debut', d.date_debut, 'versements', d.versements_total,
        'methode', d.methode_paiement, 'annule_le', d.annule_le, 'raison_annulation', d.raison_annulation, 'rembourse_le', d.rembourse_le, 'backend', d.is_backend,
        'closer', (select full_name from pr where id = d.closer_id),
        'occurrences', (select coalesce(jsonb_agg(jsonb_build_object('date', o.date_attendue, 'attendu', o.montant_attendu, 'recu', o.recu, 'montant_recu', o.montant_recu, 'date_recue', o.date_recue) order by o.date_attendue), '[]') from recurring_occurrences o where o.recurring_deal_id = d.id)
      ) order by d.date_debut desc), '[]')
      from recurring_deals d, cle where norm_nom(d.client_name) = k or lower(coalesce(d.client_email, '')) in (select e from courriels)),
    'alveo', (select coalesce(jsonb_agg(jsonb_build_object('date', a.deal_date, 'montant', a.montant, 'encaisse', a.collected, 'statut', a.statut, 'en_collection', a.en_collection, 'fonds_collectes', a.fonds_collectes) order by a.deal_date desc), '[]')
      from alveo_deals a, cle where norm_nom(a.client_name) = k),
    'paiements', (select coalesce(jsonb_agg(jsonb_build_object('date', p.date_recue, 'montant', p.montant_ttc, 'compte', p.compte, 'source', p.source, 'statut', p.statut, 'facture', p.qbo_invoice_id) order by p.date_recue desc), '[]')
      from paiements_recus p, cle where norm_nom(p.payeur) = k or lower(coalesce(p.email_facture, '')) in (select e from courriels)),
    'csm', (select coalesce(jsonb_agg(to_jsonb(s) - 'onboarding_notes' - 'm1_notes' - 'm2_notes' - 'm3_notes' - 'm4_notes' - 'm5_notes' || jsonb_build_object('csm_nom', (select full_name from pr where id = s.csm_id), 'notes_onboarding', s.onboarding_notes)), '[]')
      from csm_clients s, cle where norm_nom(s.name) = k or lower(coalesce(s.email, '')) in (select e from courriels)),
    'rdv', (select coalesce(jsonb_agg(jsonb_build_object('debut', r.debut, 'statut', r.statut, 'closer', (select full_name from pr where id = r.closer_id), 'setter', (select full_name from pr where id = r.setter_id)) order by r.debut desc), '[]')
      from rdv_closers r, cle where norm_nom(r.prospect) = k),
    'examens', (select coalesce(jsonb_agg(jsonb_build_object('date', x.created_at, 'type', x.type, 'decision', x.decision, 'statut', x.statut, 'pdf', x.pdf_url) order by x.created_at desc), '[]')
      from examen_resultats x, cle where norm_nom(x.nom) = k or lower(coalesce(x.email, '')) in (select e from courriels)),
    'suivis', (select coalesce(jsonb_agg(jsonb_build_object('date', f.followup_date, 'fait', f.done, 'statut', f.statut, 'notes', f.notes, 'closer', (select full_name from pr where id = f.closer_id)) order by f.followup_date desc), '[]')
      from prospect_followups f, cle where norm_nom(f.prospect_name) = k)
  )
$function$;
