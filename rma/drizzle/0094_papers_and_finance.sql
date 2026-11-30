-- 0094: car papers (registration + insurance) and per-car money lines.
-- Ported from OnWheels CRM (0032_vehicle_tars_papers + 0026_vehicle_money).
-- Idempotent. Apply by hand like 0080-0082 (backup first), then FORCE RLS check.
ALTER TABLE vehicle ADD COLUMN IF NOT EXISTS registration_expiry date;
ALTER TABLE vehicle ADD COLUMN IF NOT EXISTS registration_issued date;
ALTER TABLE vehicle ADD COLUMN IF NOT EXISTS insurance_company text;
ALTER TABLE vehicle ADD COLUMN IF NOT EXISTS insurance_policy text;
ALTER TABLE vehicle ADD COLUMN IF NOT EXISTS insurance_type text;
ALTER TABLE vehicle ADD COLUMN IF NOT EXISTS insurance_expiry date;
ALTER TABLE vehicle ADD COLUMN IF NOT EXISTS tars_checked_at timestamptz;

CREATE TABLE IF NOT EXISTS "vehicle_money" (
    "id"          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "tenant_id"   uuid NOT NULL REFERENCES "tenant"("id") ON DELETE CASCADE,
    "vehicle_id"  uuid NOT NULL REFERENCES "vehicle"("id") ON DELETE RESTRICT,
    "rental_id"   uuid REFERENCES "rental"("id") ON DELETE SET NULL,
    "direction"   text NOT NULL CHECK ("direction" IN ('expense', 'income')),
    "category"    text NOT NULL,
    "amount"      numeric(12,2) NOT NULL CHECK ("amount" > 0),
    "occurred_on" date NOT NULL,
    "note"        text,
    "source"      text NOT NULL DEFAULT 'manual',
    "created_by"  uuid,
    "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
    "deleted_at"  timestamp with time zone,
    "deleted_by"  uuid
);
CREATE INDEX IF NOT EXISTS "vehicle_money_tenant_idx" ON "vehicle_money" ("tenant_id");
CREATE INDEX IF NOT EXISTS "vehicle_money_vehicle_idx" ON "vehicle_money" ("tenant_id", "vehicle_id", "occurred_on");
CREATE INDEX IF NOT EXISTS "vehicle_money_date_idx" ON "vehicle_money" ("tenant_id", "occurred_on");
ALTER TABLE "vehicle_money" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vehicle_money" FORCE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'vehicle_money' AND policyname = 'vehicle_money_tenant_isolation') THEN
    CREATE POLICY "vehicle_money_tenant_isolation" ON "vehicle_money" FOR ALL TO public
      USING ("tenant_id" = current_setting('app.tenant_id', true)::uuid)
      WITH CHECK ("tenant_id" = current_setting('app.tenant_id', true)::uuid);
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "vehicle_money" TO app_runtime;
  END IF;
END $$;
