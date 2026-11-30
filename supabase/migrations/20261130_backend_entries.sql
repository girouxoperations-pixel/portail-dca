CREATE TABLE IF NOT EXISTS backend_entries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_date      DATE NOT NULL,
  scheduled_calls INTEGER NOT NULL DEFAULT 0,
  show_calls      INTEGER NOT NULL DEFAULT 0,
  pitch_calls     INTEGER NOT NULL DEFAULT 0,
  closes          INTEGER NOT NULL DEFAULT 0,
  cash_collected  NUMERIC(10,2) NOT NULL DEFAULT 0,
  revenue         NUMERIC(10,2) NOT NULL DEFAULT 0,
  notes           TEXT,
  created_by      UUID REFERENCES profiles(id),
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_backend_entries_date ON backend_entries(entry_date DESC);
