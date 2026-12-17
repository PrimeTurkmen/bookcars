"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { useTr } from "@/platform/i18n/client";
import { payRentalCharge } from "@/modules/rental-charges/actions";

export function ChargePaymentButton({ tenantId, tenantSlug, chargeId, disabled }: {
  tenantId: string;
  tenantSlug: string;
  chargeId: string;
  disabled?: boolean;
}) {
  const tr = useTr();
  const router = useRouter();
  const [method, setMethod] = useState("bank_transfer");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay() {
    if (!confirm(tr("Confirm that the full charge payment was actually received?", "Подтвердите: начисление оплачено полностью и деньги получены?"))) return;
    setBusy(true);
    setError(null);
    try {
      const result = await payRentalCharge(tenantId, tenantSlug, chargeId, method);
      if (result.unblockErrors.length > 0) setError(tr(`Payment saved. Engine unblock needs attention: ${result.unblockErrors.join("; ")}`, `Оплата сохранена. Двигатель не разблокирован, проверьте: ${result.unblockErrors.join("; ")}`));
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Payment failed", "Не удалось сохранить оплату"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <select aria-label={tr("Charge payment method", "Способ оплаты начисления")} value={method} onChange={(e) => setMethod(e.target.value)} className="rounded-field border border-line bg-surface px-2 py-1 text-xs">
        <option value="bank_transfer">{tr("Bank transfer", "Перевод")}</option><option value="cash">{tr("Cash", "Наличные")}</option><option value="card">{tr("Card", "Карта")}</option><option value="other">{tr("Other", "Другое")}</option>
      </select>
      <Button size="sm" variant="secondary" disabled={disabled || busy} onClick={pay}>{busy ? tr("Saving…", "Сохраняем…") : tr("Confirm paid", "Оплачено")}</Button>
      {error && <span role="alert" className="basis-full text-xs text-danger">{error}</span>}
    </span>
  );
}
