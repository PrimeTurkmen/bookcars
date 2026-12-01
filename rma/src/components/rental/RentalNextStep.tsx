"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Badge, Button, Input, Label } from "@/components/ui";
import { Banknote, Copy, MessageCircle } from "lucide-react";
import { discardUnsignedContract, setContractStartReadings } from "@/modules/rental/handover-actions";
import { getContractSignatureStatus, requestContractSignature } from "@/modules/rental/signing-actions";

type Step = "documents" | "readings" | "contract" | "signature" | "tars" | "done";

/**
 * The one thing to do next on a new rental, always at the top of the page:
 * documents → handover readings → contract → customer signature → TARS.
 * Each step has a single primary button; finished steps turn green.
 */
export function RentalNextStep({ tenantId, tenantSlug, rentalId, customerId, customerPhone, documentsReviewed, startOdometer, suggestedOdometer, contractUrl, signedAt, tarsDocumentNumber, canManage, balanceDue, onPayment }: {
  tenantId: string;
  tenantSlug: string;
  rentalId: string;
  customerId: string;
  customerPhone: string | null;
  documentsReviewed: boolean;
  startOdometer: number | null;
  suggestedOdometer: number | null;
  contractUrl: string | null;
  signedAt: Date | null;
  tarsDocumentNumber: string | null;
  canManage: boolean;
  balanceDue: number;
  onPayment: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [odometer, setOdometer] = useState(suggestedOdometer == null ? "" : String(suggestedOdometer));
  const [fuel, setFuel] = useState("100");
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState(false);

  const step: Step = tarsDocumentNumber ? "done"
    : !documentsReviewed ? "documents"
    : startOdometer == null ? "readings"
    : !contractUrl ? "contract"
    : !signedAt ? "signature"
    : "tars";

  useEffect(() => {
    if (step !== "signature") return;
    let cancelled = false;
    getContractSignatureStatus(tenantId, rentalId).then((value) => { if (!cancelled) setPending(value?.status === "pending"); }).catch(() => {});
    return () => { cancelled = true; };
  }, [step, tenantId, rentalId]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      // The rental page keeps its data in client state, so router.refresh() leaves the old
      // step on screen (seen in the local walkthrough). Reload, as the other actions here do.
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const STEPS: Array<{ key: Step; label: string }> = [
    { key: "documents", label: "1 · Documents" },
    { key: "readings", label: "2 · Odometer & fuel" },
    { key: "contract", label: "3 · Contract" },
    { key: "signature", label: "4 · Signature" },
    { key: "tars", label: "5 · TARS" },
  ];
  const position = step === "done" ? STEPS.length : STEPS.findIndex((s) => s.key === step);
  const waDigits = (customerPhone ?? "").replace(/\D/g, "");

  return (
    <section className="mb-5 rounded-card border border-brand-400 bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-1 text-xs font-semibold uppercase tracking-wider text-ink-2">Next step</h2>
        {STEPS.map((s, index) => (
          <Badge key={s.key} tone={index < position ? "success" : index === position ? "brand" : "neutral"}>{s.label}{index < position ? " ✓" : ""}</Badge>
        ))}
      </div>

      <div className="mt-3">
        {step === "documents" && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-ink-2">Confirm the customer&apos;s ID and driving licence first; the contract is filled from them.</p>
            <Link href={`/${tenantSlug}/customers/${customerId}`} className="inline-flex h-9 items-center rounded-field bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700">Open customer documents</Link>
          </div>
        )}

        {step === "readings" && (
          <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void run(() => setContractStartReadings(tenantId, tenantSlug, rentalId, { odometer: Number(odometer), fuelPercent: Number(fuel) })); }}>
            <p className="w-full text-sm text-ink-2">Enter the odometer and fuel at handover. They are printed on the contract and sent to TARS, so read them from the car.</p>
            <div><Label htmlFor="next-odometer">Odometer (km) *</Label><Input id="next-odometer" type="number" min={0} step={1} required value={odometer} onChange={(e) => setOdometer(e.target.value)} className="w-40" disabled={!canManage} /></div>
            <div><Label htmlFor="next-fuel">Fuel (%) *</Label><Input id="next-fuel" type="number" min={0} max={100} step={1} required value={fuel} onChange={(e) => setFuel(e.target.value)} className="w-28" disabled={!canManage} /></div>
            <Button type="submit" disabled={busy || !canManage}>{busy ? "Saving…" : "Save and continue"}</Button>
          </form>
        )}

        {step === "contract" && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-ink-2">Everything needed is saved. Create the RMA contract with the customer, car, dates and price filled in.</p>
            <Button disabled={busy || !canManage} onClick={() => run(async () => {
              const res = await fetch(`/api/rentals/${rentalId}/contract`, { method: "POST" });
              const json = (await res.json()) as { url?: string; error?: string };
              if (!res.ok || !json.url) throw new Error(json.error ?? "The contract could not be created");
            })}>{busy ? "Creating…" : "Create contract"}</Button>
          </div>
        )}

        {step === "signature" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-ink-2">{pending && !link ? "A signing link was already sent. Waiting for the customer to sign." : "The contract is ready. Send the customer a private link to read and sign it on their phone."}</p>
              {contractUrl && <a href={contractUrl} target="_blank" rel="noreferrer" className="text-sm font-medium text-brand-700 hover:underline">View contract</a>}
              <Button disabled={busy || !canManage} variant={pending ? "secondary" : "primary"} onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  const result = await requestContractSignature(tenantId, tenantSlug, rentalId);
                  setLink(result.url);
                  setPending(true);
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Could not create the signing link");
                } finally {
                  setBusy(false);
                }
              }}>{busy ? "Creating…" : pending ? "Create a new link" : "Send for signature"}</Button>
              {pending && <Button variant="secondary" disabled={busy} onClick={() => window.location.reload()}>Check if signed</Button>}
              <Button variant="ghost" disabled={busy || !canManage} onClick={() => run(() => discardUnsignedContract(tenantId, tenantSlug, rentalId))}>Recreate contract</Button>
            </div>
            {link && (
              <div className="flex flex-wrap items-center gap-2 rounded-field bg-sunken p-2">
                <code className="min-w-0 flex-1 truncate text-xs text-ink">{link}</code>
                <Button size="sm" variant="secondary" onClick={() => { void navigator.clipboard.writeText(link); setCopied(true); }}><Copy className="h-3.5 w-3.5" /> {copied ? "Copied" : "Copy link"}</Button>
                {waDigits.length >= 9 && (
                  <a href={`https://wa.me/${waDigits}?text=${encodeURIComponent(`RMA Car Rental: please read and sign your rental contract here: ${link}`)}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-field bg-success px-3 text-sm font-medium text-white"><MessageCircle className="h-3.5 w-3.5" /> Send on WhatsApp</a>
                )}
              </div>
            )}
          </div>
        )}

        {step === "tars" && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-ink-2">Signed by the customer{signedAt ? ` on ${new Date(signedAt).toLocaleString()}` : ""}. The signed contract with the company stamp is saved. Next: register the contract in TARS.</p>
            <a href="#tars" className="inline-flex h-9 items-center rounded-field bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700">Go to TARS upload</a>
          </div>
        )}

        {step === "done" && <p className="text-sm text-ink-2">Registered in TARS as <span className="font-medium text-ink tnum">{tarsDocumentNumber}</span>. Nothing more to do before handover.</p>}
        {error && <p role="alert" className="mt-2 rounded-field bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
      </div>

      {/* Payment runs alongside the steps: it can be taken at any point before handover. */}
      <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line-soft pt-3">
        {balanceDue > 0 ? (
          <>
            <Badge tone="warning">Payment · {balanceDue.toLocaleString("en-US")} AED due</Badge>
            <Button size="sm" variant="secondary" disabled={!canManage} onClick={onPayment}><Banknote className="h-4 w-4" /> Payment received</Button>
            <span className="text-xs text-ink-3">Cash, card, bank transfer or crypto.</span>
          </>
        ) : (
          <Badge tone="success">Payment · paid in full ✓</Badge>
        )}
      </div>
    </section>
  );
}
