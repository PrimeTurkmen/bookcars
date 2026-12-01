"use client";

import { useState } from "react";
import { confirmPayment, recordPayment } from "@/modules/rental/payment-actions";
import { Button, Input, Select, Label, Textarea } from "@/components/ui";
import { Modal, ModalFooter, ModalError, ModalCancel } from "@/components/ui/Modal";
import { PAYMENT_METHODS } from "@/modules/rental/payment-rules";

const METHOD_LABEL: Record<string, string> = { cash: "Cash", card: "Card", bank_transfer: "Bank transfer", crypto: "Crypto", other: "Other" };

export function RecordPaymentModal({
  tenantId,
  tenantSlug,
  rentalId,
  customerName,
  maxAmount,
  onClose,
  onRecorded,
}: {
  tenantId: string;
  tenantSlug: string;
  rentalId: string;
  customerName: string | null;
  maxAmount: number;
  onClose: () => void;
  onRecorded?: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [received, setReceived] = useState(true);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const fd = new FormData(e.currentTarget);
    try {
      const amount = Number(fd.get("amount"));
      if (!amount || amount <= 0 || amount > maxAmount) {
        throw new Error(`Amount must be between 1 and ${maxAmount} AED`);
      }
      const saved = await recordPayment(
        tenantId,
        {
          rentalId,
          amount,
          method: String(fd.get("method")),
          notes: String(fd.get("notes") || ""),
        },
        tenantSlug
      );
      // "Money received" posts the payment in the same step: the balance drops now. Left
      // unticked (a transfer that has not landed yet) it stays pending for a later confirm.
      if (fd.get("received") === "on") {
        try {
          await confirmPayment(tenantId, saved.id, tenantSlug);
        } catch (confirmError) {
          throw new Error(`The payment was saved as pending, but could not be posted: ${confirmError instanceof Error ? confirmError.message : "unknown error"}`);
        }
      }
      onRecorded?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record payment");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title="Payment" onClose={onClose} busy={submitting} protectChanges>
      {error && <ModalError>{error}</ModalError>}

      <div className="mb-4 rounded-field border border-line bg-sunken px-3 py-2 text-sm">
        <div className="flex justify-between">
          <span className="text-ink-2">Customer</span>
          <span className="font-medium text-ink">{customerName ?? "—"}</span>
        </div>
        <div className="mt-1 flex justify-between">
          <span className="text-ink-2">Balance due</span>
          <span className="font-medium text-danger tnum">{maxAmount.toLocaleString()} AED</span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Amount (AED) *</Label>
            <Input
              name="amount"
              type="number"
              min={1}
              max={maxAmount}
              required
              defaultValue={maxAmount > 0 ? maxAmount : undefined}
              className="w-full"
              placeholder="0"
            />
          </div>
          <div>
            <Label>Method *</Label>
            <Select name="method" required className="w-full">
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {METHOD_LABEL[m] ?? m}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div>
          <Label>Notes</Label>
          <Textarea name="notes" rows={2} className="w-full" placeholder="Reference number, receipt info..." />
        </div>

        <label className="flex items-start gap-2 rounded-field bg-sunken p-3 text-sm text-ink">
          <input type="checkbox" name="received" checked={received} onChange={(e) => setReceived(e.target.checked)} className="mt-0.5" />
          <span><span className="font-medium">The money is received.</span> <span className="text-ink-2">Post it now and reduce the balance. Untick only when you are still waiting for it (for example a transfer on its way).</span></span>
        </label>

        <ModalFooter>
          <ModalCancel>Cancel</ModalCancel>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Saving..." : received ? "Payment received" : "Save as pending"}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
