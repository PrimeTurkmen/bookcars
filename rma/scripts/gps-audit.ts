/**
 * Read-only GPS audit: every CRM car vs the live Pilot fleet.
 *   npx tsx scripts/gps-audit.ts <tenant-slug>
 * Needs .env.local (DATABASE_URL, PILOT_USERNAME/PASSWORD[_2..]). Writes nothing.
 * Prints, per car: matched by what, last fix age, or WHY there is no match.
 */
import { config } from "dotenv";
config({ path: ".env.local" });
import { Pool } from "pg";
import { getPilotClient } from "@/platform/integrations/pilot/client";
import { matchCarsToDevices } from "@/modules/fleet/gps-match";

async function main() {
  const slug = process.argv[2];
  if (!slug) throw new Error("usage: gps-audit.ts <tenant-slug>");
  const pilot = getPilotClient();
  console.log(`pilot mode: ${pilot.mode}`);
  if (pilot.mode === "mock") console.log("!! NO Pilot credentials in env: the app shows FAKE devices, nothing real can match");
  const fleet = await pilot.getFleet();
  console.log(`pilot devices: ${fleet.length} (with position: ${fleet.filter((d) => d.lat || d.lon).length})`);

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const t = await c.query(`SELECT id FROM tenant WHERE slug = $1`, [slug]);
    if (!t.rowCount) throw new Error("tenant not found");
    await c.query(`SET LOCAL app.tenant_id = '${t.rows[0].id}'`);
    const { rows } = await c.query(`SELECT id, plate, vin, imei, pilot_device_id AS "pilotDeviceId", status FROM vehicle WHERE status <> 'sold' ORDER BY plate`);
    const m = matchCarsToDevices(rows, fleet);
    let ok = 0, stale = 0, nopos = 0, none = 0;
    for (const car of rows) {
      const hit = m.get(car.id);
      if (!hit) { none++; console.log(`NO MATCH  ${car.plate}  imei=${car.imei ?? "-"} vin=${car.vin ?? "-"}`); continue; }
      const d = hit.device;
      const ageH = (Date.now() - new Date(d.lastFixAt).getTime()) / 3.6e6;
      if (!d.lat && !d.lon) { nopos++; console.log(`NO POSITION ${car.plate}  linked by ${hit.by} (device ${d.imei}) but Pilot has no coordinates`); }
      else if (ageH > 24) { stale++; console.log(`STALE     ${car.plate}  by ${hit.by}  last fix ${Math.round(ageH)} h ago`); }
      else ok++;
    }
    const used = new Set([...m.values()].map((x) => x.device.imei));
    const orphans = fleet.filter((d) => !used.has(d.imei));
    console.log(`\nOK ${ok} · stale(>24h) ${stale} · no position ${nopos} · no match ${none} / ${rows.length} cars`);
    console.log(`Pilot devices not linked to any CRM car: ${orphans.length}`);
    for (const d of orphans.slice(0, 40)) console.log(`  ${d.plate || "?"}  imei ${d.imei}  ${d.name}`);
    await c.query("ROLLBACK");
  } finally { c.release(); await pool.end(); }
}
main().catch((e) => { console.error(e); process.exit(1); });
