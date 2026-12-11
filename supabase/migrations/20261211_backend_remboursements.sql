-- Remboursements des ventes backend (AI She Closes)
-- Une vente remboursée sort des ventes actives ; le montant remboursé est retiré du cash collecté.
ALTER TABLE recurring_deals
  ADD COLUMN IF NOT EXISTS rembourse_le          DATE,
  ADD COLUMN IF NOT EXISTS montant_rembourse     NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS raison_remboursement  TEXT;
