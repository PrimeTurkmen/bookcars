/**
 * File identity photos from WhatsApp on customer cards with pre-filled fields.
 * Dry-run unless --commit. Run from the platform directory (reads .private-uploads/).
 *   npx tsx --conditions=react-server scripts/run-wa-document-intake.ts [--commit] [--tenant=rma]
 */
import { config } from "dotenv";
config({ path: ".env.local" });
import { intakeWhatsAppDocuments } from "@/modules/documents/whatsapp-intake";
import { pool } from "@/platform/db/client";

const commit = process.argv.includes("--commit");
const tenantSlug = process.argv.find((a) => a.startsWith("--tenant="))?.split("=")[1] ?? process.env.FLEET_HOME_SLUG ?? "rma";

async function main() {
  const [tenant] = (await pool.query("SELECT id FROM tenant WHERE slug=$1", [tenantSlug])).rows;
  if (!tenant) throw new Error(`Tenant ${tenantSlug} not found`);
  const result = await intakeWhatsAppDocuments(tenant.id, { commit });
  console.log(JSON.stringify({ waDocumentIntake: { commit, ...result } }));
  await pool.end();
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
