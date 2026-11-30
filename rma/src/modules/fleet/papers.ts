// A car's papers — registration (mulkiya) and insurance — as RTA syncs them
// into TARS (0032). One rule for "expired / expiring" so the fleet list, the
// vehicle card and any alert agree. Pure: safe on server and client.

export type PaperState = "ok" | "soon" | "expired" | "none";

/** "Expiring" window — a month is what it takes to renew a policy or a mulkiya. */
export const PAPERS_SOON_DAYS = 30;

/** Today's calendar date in Dubai as YYYY-MM-DD — expiry dates are dates. */
export function dubaiToday(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });
}

export function paperState(expiry: string | null | undefined, today: string = dubaiToday()): PaperState {
  if (!expiry) return "none";
  const d = String(expiry).slice(0, 10);
  if (d < today) return "expired";
  const soon = new Date(`${today}T00:00:00Z`);
  soon.setUTCDate(soon.getUTCDate() + PAPERS_SOON_DAYS);
  return d <= soon.toISOString().slice(0, 10) ? "soon" : "ok";
}

/** "06 Oct 2027" — date-only values, so format in UTC (no day shift). */
export function fmtPaperDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

/** A car whose registration or insurance is expired or about to be. */
export function papersNeedAttention(v: { registrationExpiry?: string | null; insuranceExpiry?: string | null }, today: string = dubaiToday()): boolean {
  const r = paperState(v.registrationExpiry, today);
  const i = paperState(v.insuranceExpiry, today);
  return r === "expired" || r === "soon" || i === "expired" || i === "soon";
}
