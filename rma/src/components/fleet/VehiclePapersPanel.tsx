import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui";
import { paperState, fmtPaperDate, dubaiToday, type PaperState } from "@/modules/fleet/papers";

// The car's papers on the vehicle card — registration (mulkiya) and the
// insurance policy as RTA syncs them into TARS (0032, Artem 2026-11-25: "из
// TARS все документы на автомобили"). TARS keeps no scans; scans go into the
// documents section below.

function StateBadge({ state }: { state: PaperState }) {
  if (state === "expired") return <Badge tone="danger">Expired</Badge>;
  if (state === "soon") return <Badge tone="warning">Expiring</Badge>;
  if (state === "ok") return <Badge tone="success">Valid</Badge>;
  return null;
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-ink-3">{label}</dt>
      <dd className={`min-w-0 text-right text-ink ${mono ? "font-mono text-[13px]" : ""}`}>{value}</dd>
    </div>
  );
}

export function VehiclePapersPanel({
  registrationIssued,
  registrationExpiry,
  insuranceCompany,
  insurancePolicy,
  insuranceType,
  insuranceExpiry,
  tarsCheckedAt,
}: {
  registrationIssued: string | null;
  registrationExpiry: string | null;
  insuranceCompany: string | null;
  insurancePolicy: string | null;
  insuranceType: string | null;
  insuranceExpiry: string | null;
  tarsCheckedAt: Date | string | null;
}) {
  const today = dubaiToday();
  const hasAny = Boolean(registrationExpiry || insuranceExpiry || insurancePolicy || insuranceCompany);
  const checked = tarsCheckedAt
    ? new Date(tarsCheckedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Dubai" })
    : null;

  return (
    <section className="mb-5 rounded-card border border-line bg-surface shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-2.5">
        <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-2">
          <ShieldCheck className="h-4 w-4 text-ink-3" aria-hidden="true" />
          <span>Registration &amp; insurance</span>
        </span>
        {checked && (
          <span className="text-xs text-ink-3 tnum">
            RTA TARS · <span>{checked}</span>
          </span>
        )}
      </div>

      {!hasAny ? (
        <div className="px-4 py-3 text-sm text-ink-3">No RTA TARS data for this car yet</div>
      ) : (
        <div className="grid gap-x-8 gap-y-4 px-4 py-3 text-sm sm:grid-cols-2">
          <div>
            <div className="mb-1.5 flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Registration (mulkiya)</span>
              <StateBadge state={paperState(registrationExpiry, today)} />
            </div>
            <dl className="space-y-1">
              <Row label="Valid until" value={fmtPaperDate(registrationExpiry)} />
              <Row label="Issued" value={fmtPaperDate(registrationIssued)} />
            </dl>
          </div>
          <div>
            <div className="mb-1.5 flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Insurance</span>
              <StateBadge state={paperState(insuranceExpiry, today)} />
            </div>
            <dl className="space-y-1">
              <Row label="Valid until" value={fmtPaperDate(insuranceExpiry)} />
              <Row label="Insurer" value={insuranceCompany ?? "—"} />
              <Row label="Policy no." value={insurancePolicy ?? "—"} mono />
              <Row label="Type" value={insuranceType ?? "—"} />
            </dl>
          </div>
        </div>
      )}
    </section>
  );
}
