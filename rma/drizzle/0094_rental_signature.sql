-- In-CRM contract signing (owner decision 2026-12-01: no external e-signature service).
-- The customer opens a private link, reads the generated RMA contract and signs on the
-- screen; the CRM stamps the signature and the company stamp into the PDF.
CREATE TABLE IF NOT EXISTS rental_signature (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  tenant_id uuid NOT NULL REFERENCES tenant(id) ON DELETE cascade,
  rental_id uuid NOT NULL REFERENCES rental(id) ON DELETE cascade,
  token_hash text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  unsigned_contract_url text NOT NULL,
  signed_contract_url text,
  signer_name text,
  signature_png text,
  signer_ip text,
  signer_user_agent text,
  expires_at timestamptz NOT NULL,
  signed_at timestamptz,
  created_by uuid REFERENCES "user"(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rental_signature_status_check CHECK (status IN ('pending', 'signed', 'cancelled'))
);
CREATE INDEX IF NOT EXISTS rental_signature_tenant_id_idx ON rental_signature(tenant_id);
CREATE INDEX IF NOT EXISTS rental_signature_rental_idx ON rental_signature(tenant_id, rental_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS rental_signature_token_uniq ON rental_signature(token_hash);
ALTER TABLE rental_signature ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rental_signature_tenant_isolation ON rental_signature;
CREATE POLICY rental_signature_tenant_isolation ON rental_signature AS PERMISSIVE FOR ALL TO public
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
COMMENT ON TABLE rental_signature IS 'One signing request per link. Only the SHA-256 of the link token is stored; the token itself exists only in the link given to the customer.';
