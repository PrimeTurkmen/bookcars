-- Actual renter periods inside ONE rental / TARS contract (owner decision 2026-11-30).
-- TARS keeps one contract holder; the car may really be driven by someone else for part
-- of the term. Fines and Salik are attributed by event timestamp to the actual renter of
-- that moment, falling back to the contract holder when no period covers the event.
CREATE TABLE IF NOT EXISTS rental_actual_renter (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE cascade,
  rental_id uuid NOT NULL REFERENCES rental(id) ON DELETE cascade,
  customer_id uuid NOT NULL REFERENCES customer(id),
  start_at timestamptz NOT NULL,
  end_at timestamptz,
  note text,
  created_by uuid REFERENCES "user"(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rental_actual_renter_period_check CHECK (end_at IS NULL OR end_at > start_at)
);
CREATE INDEX IF NOT EXISTS rental_actual_renter_tenant_id_idx ON rental_actual_renter(tenant_id);
CREATE INDEX IF NOT EXISTS rental_actual_renter_rental_idx ON rental_actual_renter(tenant_id, rental_id, start_at);
ALTER TABLE rental_actual_renter ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rental_actual_renter_tenant_isolation ON rental_actual_renter;
CREATE POLICY rental_actual_renter_tenant_isolation ON rental_actual_renter AS PERMISSIVE FOR ALL TO public
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
COMMENT ON TABLE rental_actual_renter IS 'Who really had the car inside one rental/TARS contract. end_at NULL = until the rental ends. Charges resolve their responsible customer from these periods by event time.';

-- Rentals imported from TARS were inserted with the column default 'new_lead', so the
-- onboarding board listed finished TARS contracts as new leads.
UPDATE rental SET onboarding_stage = 'tars' WHERE tars_document_number IS NOT NULL AND onboarding_stage = 'new_lead';
