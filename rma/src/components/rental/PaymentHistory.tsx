"use client";

import { useState } from "react";
import { Badge, Button, Input, Select, Table, TH, TD, cx } from "@/components/ui";
import { deletePayment, updatePayment } from "@/modules/rental/payment-actions";
import { PAYMENT_METHODS } from "@/modules/rental/payment-rules";
import { formatCurrency, formatDate } from "@/lib/format";
import { useTr } from "@/platform/i18n/client";

const METHOD_LABEL: Record<string, [string, string]> = {
  cash: ["Cash", "Наличные"],
  card: ["Card", "Карта"],
  bank_transfer: ["Bank transfer", "Перевод"],
  crypto: ["Crypto", "Крипто"],
  other: ["Other", "Другое"],
};

type Payment = {
  id: string;
  amount: number;
  method: string;
  notes: string | null;
  status: string;
  rentalChargeId?: string | null;
  createdAt: Date | null;
};

export function PaymentHistory({ tenantId, tenantSlug, payments, canConfirm, canEditPayments, busy, onConfirm, onReject }: {
  tenantId: string;
  tenantSlug: string;
  payments: Payment[];
  canConfirm: boolean;
  canEditPayments: boolean;
  busy: boolean;
  onConfirm: (paymentId: string) => void;
  onReject: (paymentId: string) => void;
}) {
  const tr = useTr();
  const methodLabel = (m: string) => (METHOD_LABEL[m] ? tr(...METHOD_LABEL[m]) : m.replaceAll("_", " "));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function startEdit(payment: Payment) {
    setEditingId(payment.id);
    setAmount(String(payment.amount));
    setMethod(payment.method);
    setNotes(payment.notes ?? "");
    setError(null);
  }

  async function saveEdit(paymentId: string) {
    setSaving(true);
    setError(null);
    try {
      await updatePayment(tenantId, paymentId, { amount: Number(amount), method, notes }, tenantSlug);
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Failed to update payment", "Не удалось изменить оплату"));
    } finally {
      setSaving(false);
    }
  }

  async function remove(payment: Payment) {
    const message = payment.status === "confirmed"
      ? tr(
          `Delete confirmed payment of ${payment.amount} AED? The rental balance will increase or the charge will reopen. Engine state will not be changed automatically.`,
          `Удалить подтверждённую оплату ${payment.amount} AED? Долг по аренде вырастет или начисление снова станет неоплаченным. Блокировка двигателя сама не изменится.`,
        )
      : tr(
          `Delete ${payment.status} payment of ${payment.amount} AED? Balance is unchanged.`,
          `Удалить неподтверждённую оплату ${payment.amount} AED? Долг не изменится.`,
        );
    if (!confirm(message)) return;
    setSaving(true);
    setError(null);
    try {
      await deletePayment(tenantId, payment.id, tenantSlug);
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Failed to delete payment", "Не удалось удалить оплату"));
    } finally {
      setSaving(false);
    }
  }

  if (payments.length === 0) return <p className="p-4 text-sm text-ink-3">{tr("No payments recorded.", "Оплат пока нет.")}</p>;

  return (
    <>
      {error && <p role="alert" className="p-4 text-sm text-danger">{error}</p>}
      <Table>
        <thead>
          <tr><TH>{tr("Date", "Дата")}</TH><TH>{tr("Method", "Способ")}</TH><TH>{tr("Status", "Статус")}</TH><TH className="text-right">{tr("Amount", "Сумма")}</TH><TH></TH></tr>
        </thead>
        <tbody>
          {payments.map((p) => (
            <tr key={p.id} className="transition-colors hover:bg-sunken/50">
              <TD className="whitespace-nowrap tnum">{formatDate(p.createdAt)}</TD>
              <TD className="capitalize">
                {editingId === p.id ? (
                  <Select value={method} onChange={(e) => setMethod(e.target.value)}>
                    {PAYMENT_METHODS.map((item) => <option key={item} value={item}>{methodLabel(item)}</option>)}
                  </Select>
                ) : <div>{methodLabel(p.method)}{p.notes && <div className="mt-1 max-w-48 truncate text-xs font-normal normal-case text-ink-3" title={p.notes}>{p.notes}</div>}</div>}
              </TD>
              <TD>
                {p.status === "confirmed" ? <Badge tone="success">{tr("confirmed", "подтверждена")}</Badge>
                  : p.status === "rejected" ? <Badge tone="danger">{tr("rejected", "отклонена")}</Badge>
                  : <Badge tone="warning">{tr("pending confirmation", "ждёт подтверждения")}</Badge>}
              </TD>
              <TD className={cx("text-right font-medium tnum", p.status === "confirmed" ? "text-success" : "text-warn")}>
                {editingId === p.id ? <Input type="number" min={p.rentalChargeId ? 0.01 : 1} step={p.rentalChargeId ? 0.01 : 1} required value={amount} disabled={Boolean(p.rentalChargeId)} title={p.rentalChargeId ? tr("The amount must match the linked charge", "Сумма должна совпадать с начислением") : undefined} onChange={(e) => setAmount(e.target.value)} className="ml-auto w-28 text-right" /> : formatCurrency(p.amount)}
              </TD>
              <TD className="text-right">
                <div className="flex flex-wrap justify-end gap-2">
                  {p.status === "pending" && canConfirm && (
                    <>
                      <Button size="sm" onClick={() => onConfirm(p.id)} disabled={busy || saving}>{tr("Confirm & post", "Подтвердить")}</Button>
                      <Button size="sm" variant="secondary" onClick={() => onReject(p.id)} disabled={busy || saving}>{tr("Reject", "Отклонить")}</Button>
                    </>
                  )}
                  {canEditPayments && editingId !== p.id && (
                    <Button size="sm" variant="secondary" onClick={() => startEdit(p)} disabled={saving}>{tr("Edit", "Изменить")}</Button>
                  )}
                  {canEditPayments && editingId === p.id && (
                    <>
                      <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={tr("Notes / reference", "Заметка / номер платежа")} className="w-40" />
                      <Button size="sm" onClick={() => saveEdit(p.id)} disabled={saving || !amount}>{saving ? tr("Saving…", "Сохраняем…") : tr("Save", "Сохранить")}</Button>
                      <Button size="sm" variant="secondary" onClick={() => setEditingId(null)} disabled={saving}>{tr("Cancel", "Отмена")}</Button>
                    </>
                  )}
                  {canEditPayments && <Button size="sm" variant="danger" onClick={() => remove(p)} disabled={saving}>{tr("Delete", "Удалить")}</Button>}
                </div>
              </TD>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}
