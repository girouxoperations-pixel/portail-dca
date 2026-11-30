ALTER TABLE recurring_deals ADD COLUMN IF NOT EXISTS is_backend BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS idx_recurring_deals_is_backend ON recurring_deals(is_backend) WHERE is_backend = TRUE;
