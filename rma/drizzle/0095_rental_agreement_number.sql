-- RMA's own agreement number, in the format already used on their contracts and in TARS:
-- YYYY-MMDD-N (contract start date in Dubai + order of the contract that day), e.g. 2026-1201-1.
-- Assigned when the contract PDF is first created and reused for the TARS application.
ALTER TABLE rental ADD COLUMN IF NOT EXISTS agreement_number text;
CREATE UNIQUE INDEX IF NOT EXISTS rental_tenant_agreement_number_uniq ON rental (tenant_id, agreement_number) WHERE agreement_number IS NOT NULL;
COMMENT ON COLUMN rental.agreement_number IS 'RMA agreement number YYYY-MMDD-N printed on the contract; becomes tars_document_number once registered in TARS.';
