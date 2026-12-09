-- Suivi CSM des clientes backend : SMS 1, 2, 3 (cochés avec la date) et notes
CREATE TABLE IF NOT EXISTS backend_suivis (
  deal_id    UUID PRIMARY KEY REFERENCES recurring_deals(id) ON DELETE CASCADE,
  sms1_le    DATE,
  sms1_par   UUID REFERENCES profiles(id),
  sms2_le    DATE,
  sms2_par   UUID REFERENCES profiles(id),
  sms3_le    DATE,
  sms3_par   UUID REFERENCES profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS backend_notes (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id    UUID NOT NULL REFERENCES recurring_deals(id) ON DELETE CASCADE,
  texte      TEXT NOT NULL CHECK (length(trim(texte)) > 0),
  auteur_id  UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_backend_notes_deal ON backend_notes(deal_id, created_at DESC);

-- Accès seulement par le serveur (client admin)
ALTER TABLE backend_suivis ENABLE ROW LEVEL SECURITY;
ALTER TABLE backend_notes  ENABLE ROW LEVEL SECURITY;
