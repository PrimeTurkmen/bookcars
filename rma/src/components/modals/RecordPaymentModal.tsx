"use client";

import { useState } from "react";
import { confirmPayment, recordPayment } from "@/modules/rental/payment-actions";
import { Button, Input, Select, Label, Textarea } from "@/components/ui";
import { Modal, ModalFooter, ModalError, ModalCancel } from "@/components/ui/Modal";
import { PAYMENT_METHODS } from "@/modules/rental/payment-rules";
import { serverMessage } from "@/components/rental/server-message";
import { useTr } from "@/platform/i18n/client";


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
  const tr = useTr();
  const METHOD_LABEL: Record<string, string> = { cash: tr("Cash", "Наличные"), card: tr("Card", "Карта"), bank_transfer: tr("Bank transfer", "Перевод"), crypto: tr("Crypto", "Крипто"), other: tr("Other", "Другое") };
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
        throw new Error(tr(`Amount must be between 1 and ${maxAmount} AED`, `Сумма должна быть от 1 до ${maxAmount} AED`));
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
          const reason = confirmError instanceof Error ? confirmError.message : tr("unknown error", "неизвестная ошибка");
          throw new Error(tr(`The payment was saved as pending, but could not be posted: ${reason}`, `Оплата сохранена как ожидаемая, но провести её не удалось: ${reason}`));
        }
      }
      onRecorded?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? serverMessage(tr, err.message) : tr("Failed to record payment", "Не удалось записать оплату"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title={tr("Payment", "Оплата")} onClose={onClose} busy={submitting} protectChanges>
      {error && <ModalError>{error}</ModalError>}

      <div className="mb-4 rounded-field border border-line bg-sunken px-3 py-2 text-sm">
        <div className="flex justify-between">
          <span className="text-ink-2">{tr("Customer", "Клиент")}</span>
          <span className="font-medium text-ink">{customerName ?? "—"}</span>
        </div>
        <div className="mt-1 flex justify-between">
          <span className="text-ink-2">{tr("Balance due", "Долг")}</span>
          <span className="font-medium text-danger tnum">{maxAmount.toLocaleString()} AED</span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>{tr("Amount (AED) *", "Сумма (AED) *")}</Label>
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
            <Label>{tr("Method *", "Способ *")}</Label>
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
          <Label>{tr("Notes", "Заметки")}</Label>
          <Textarea name="notes" rows={2} className="w-full" placeholder={tr("Reference number, receipt info...", "Номер перевода, чек...")} />
        </div>

        <label className="flex items-start gap-2 rounded-field bg-sunken p-3 text-sm text-ink">
          <input type="checkbox" name="received" checked={received} onChange={(e) => setReceived(e.target.checked)} className="mt-0.5" />
          <span><span className="font-medium">{tr("The money is received.", "Деньги получены.")}</span> <span className="text-ink-2">{tr("Post it now and reduce the balance. Untick only when you are still waiting for it (for example a transfer on its way).", "Оплата проводится сразу, долг уменьшается. Снимите галочку, только если деньги ещё не пришли (например, перевод в пути).")}</span></span>
        </label>

        <ModalFooter>
          <ModalCancel>{tr("Cancel", "Отмена")}</ModalCancel>
          <Button type="submit" disabled={submitting}>
            {submitting ? tr("Saving...", "Сохраняем...") : received ? tr("Payment received", "Оплата получена") : tr("Save as pending", "Сохранить как ожидаемую")}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
