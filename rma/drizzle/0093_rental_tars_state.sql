-- TARS contract state as last verified against TARS itself, so the CRM can show whether a
-- rental that is closed in the CRM is also really closed in TARS (owner request 2026-11-30).
ALTER TABLE rental ADD COLUMN IF NOT EXISTS tars_status text;
ALTER TABLE rental ADD COLUMN IF NOT EXISTS tars_closed_at timestamptz;
COMMENT ON COLUMN rental.tars_status IS 'Raw TARS contract status (ACTIVE | CLOSED) as last read from TARS by the sync or set by a confirmed closure. NULL = never verified.';
COMMENT ON COLUMN rental.tars_closed_at IS 'When the CRM confirmed the contract CLOSED in TARS.';
