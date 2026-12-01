"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Label } from "@/components/ui";
import { applyRecognizedCustomerData, recognizeCustomerDocument } from "@/modules/documents/customer-document-actions";
import { applyRecognizedVehicleData } from "@/modules/documents/vehicle-document-actions";
import type { RecognizedCustomerData, RecognizedVehicleData } from "@/modules/documents/recognition";

type RecognitionData = Omit<RecognizedCustomerData, "_verification"> & RecognizedVehicleData;
const CUSTOMER_FIELDS: Array<{ key: keyof RecognitionData; label: string; type?: string }> = [
  { key: "name", label: "Full name" },
  { key: "phone", label: "Phone" },
  { key: "email", label: "Email", type: "email" },
  { key: "dateOfBirth", label: "Date of birth", type: "date" },
  { key: "nationality", label: "Nationality" },
  { key: "address", label: "Home address" },
  { key: "emiratesId", label: "Emirates ID" },
  { key: "emiratesIdIssue", label: "Emirates ID issue date", type: "date" },
  { key: "emiratesIdExpiry", label: "Emirates ID expiry", type: "date" },
  { key: "passportNumber", label: "Passport number" },
  { key: "passportIssue", label: "Passport issue date", type: "date" },
  { key: "passportExpiry", label: "Passport expiry", type: "date" },
  { key: "driverLicenseNumber", label: "Driving licence number" },
  { key: "driverLicenseIssue", label: "Licence issue date", type: "date" },
  { key: "driverLicenseExpiry", label: "Licence expiry", type: "date" },
];
const VEHICLE_FIELDS: Array<{ key: keyof RecognitionData; label: string; type?: string }> = [
  { key: "vin", label: "VIN / chassis number" },
  { key: "plate", label: "Plate number" },
  { key: "make", label: "Make" },
  { key: "model", label: "Model" },
  { key: "year", label: "Model year" },
  { key: "colour", label: "Colour" },
  { key: "registrationExpiry", label: "Registration expiry", type: "date" },
];

/**
 * Each document type confirms only what it is the authority for. A licence never rewrites
 * the name or birth date (its transliteration often differs from the Emirates ID or
 * passport); those come from the identity document.
 */
const CUSTOMER_FIELDS_BY_CATEGORY: Record<string, Array<keyof RecognitionData>> = {
  id: ["name", "dateOfBirth", "nationality", "address", "emiratesId", "emiratesIdIssue", "emiratesIdExpiry"],
  passport: ["name", "dateOfBirth", "nationality", "passportNumber", "passportIssue", "passportExpiry"],
  license: ["driverLicenseNumber", "driverLicenseIssue", "driverLicenseExpiry"],
  international_license: ["driverLicenseNumber", "driverLicenseIssue", "driverLicenseExpiry"],
};
const CATEGORY_HINT: Record<string, string> = {
  id: "Emirates ID: name, birth date, nationality and ID details.",
  passport: "Passport: name, birth date, nationality and passport details.",
  license: "Driving licence: licence number and dates only. The name is taken from the ID or passport.",
  international_license: "International permit: licence number and dates only. The name is taken from the ID or passport.",
};

const CHECK_BADGE: Record<string, { label: string; className: string; title: string }> = {
  mrz: { label: "Machine zone ✓", className: "bg-success-soft text-success", title: "Taken from the machine-readable lines of the card; the check digit matched." },
  consistent: { label: "Read twice, same", className: "bg-sunken text-ink-2", title: "Two separate readings of the photo gave the same value. Still compare it with the card." },
  uncertain: { label: "Check letter by letter", className: "bg-danger-soft text-danger", title: "The readings disagreed or a check failed. Compare every character with the card before confirming." },
};

export function DocumentRecognition({ tenantId, documentId, entityType, category, previewUrl, status, data, error, onUpdated }: {
  tenantId: string;
  documentId: string;
  entityType: "customer" | "vehicle";
  category?: string;
  /** Shown beside the fields so staff compare against the card, not from memory. */
  previewUrl?: string;
  status: string;
  data: RecognitionData | null;
  error: string | null;
  onUpdated: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const checks: Record<string, string> = (data as { _verification?: Record<string, string> } | null)?._verification ?? {};
  const wanted = entityType === "customer" && category ? CUSTOMER_FIELDS_BY_CATEGORY[category] : undefined;
  const fields = entityType === "vehicle"
    ? VEHICLE_FIELDS
    : wanted ? CUSTOMER_FIELDS.filter(({ key }) => wanted.includes(key)) : CUSTOMER_FIELDS;
  const uncertainCount = fields.filter(({ key }) => checks[key] === "uncertain").length;

  async function retry() {
    setBusy(true);
    setLocalError(null);
    try {
      await recognizeCustomerDocument(tenantId, documentId);
      onUpdated();
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : "Recognition failed");
    } finally {
      setBusy(false);
    }
  }

  async function apply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setLocalError(null);
    const fd = new FormData(event.currentTarget);
    const reviewed = Object.fromEntries(fields.map(({ key }) => [key, String(fd.get(key) ?? "").trim()]));
    try {
      if (entityType === "vehicle") await applyRecognizedVehicleData(tenantId, documentId, reviewed);
      else await applyRecognizedCustomerData(tenantId, documentId, reviewed);
      router.refresh();
      onUpdated();
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : "Could not save the reviewed details");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 border-t border-line pt-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-medium text-ink">Recognition: {status.replaceAll("_", " ")}</span>
        {["failed", "manual_required"].includes(status) && (
          <Button size="sm" variant="secondary" disabled={busy} onClick={retry}>Try recognition again</Button>
        )}
      </div>
      {(error || localError) && <p className="mt-1 text-xs text-danger">{localError ?? error}</p>}
      {status === "processing" && <p className="mt-1 text-xs text-ink-3">Reading the document…</p>}
      {status === "review_required" && data && (
        <form onSubmit={apply} className="mt-3 space-y-3">
          {previewUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- private document streamed by the authenticated /api/files route
            <a href={previewUrl} target="_blank" rel="noreferrer"><img src={previewUrl} alt="Document being reviewed" className="max-h-[28rem] w-auto max-w-full rounded-field border border-line" /></a>
          )}
          {entityType === "customer" && (
            <p className="rounded-field bg-warn-soft px-3 py-2 text-xs text-warn">
              These values go into the contract and TARS, where a wrong letter or digit is fined. Compare each one with the card above
              {uncertainCount > 0 ? ` — ${uncertainCount} field${uncertainCount === 1 ? " is" : "s are"} marked for a letter-by-letter check.` : "."}
            </p>
          )}
          <p className="text-xs text-ink-2">{(category && CATEGORY_HINT[category]) ?? ""} Check each field against the document. Only completed fields are saved.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {fields.map(({ key, label, type }) => (
              <div key={key}>
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor={`${documentId}-${key}`}>{label}</Label>
                  {checks[key] && CHECK_BADGE[checks[key]] && (
                    <span title={CHECK_BADGE[checks[key]].title} className={`mb-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${CHECK_BADGE[checks[key]].className}`}>{CHECK_BADGE[checks[key]].label}</span>
                  )}
                </div>
                <Input id={`${documentId}-${key}`} name={key} type={type ?? "text"} defaultValue={String(data[key] ?? "")} className={checks[key] === "uncertain" ? "w-full border-danger" : "w-full"} />
              </div>
            ))}
          </div>
          {entityType === "customer" && (
            <label className="flex items-start gap-2 text-sm text-ink-2">
              <input type="checkbox" required className="mt-1" />
              <span>I compared every field with the card, character by character.</span>
            </label>
          )}
          <Button type="submit" size="sm" disabled={busy}>{busy ? "Saving…" : `Confirm & save to ${entityType}`}</Button>
        </form>
      )}
    </div>
  );
}
