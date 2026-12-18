"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Input, Label } from "@/components/ui";
import { confirmRentalExtension, markRentalAsLongTerm, setRentalExtensionStatus } from "@/modules/rental/extension-actions";
import { calculateRentalExtension } from "@/modules/rental/extension-calculation";
import { formatCurrency, toDateTimeLocalValue } from "@/lib/format";
import { useTr } from "@/platform/i18n/client";
import { serverMessage } from "@/components/rental/server-message";


export function RentalExtensionPanel({ tenantId, tenantSlug, rentalId, status, returnDate, reminderSentAt, response, responseAt, active, dailyRate, totalDays, total, balanceDue }: {
  tenantId: string;
  tenantSlug: string;
  rentalId: string;
  status: string;
  returnDate: Date;
  reminderSentAt: Date | null;
  response: string | null;
  responseAt: Date | null;
  active: boolean;
  dailyRate: number;
  totalDays: number;
  total: number;
  balanceDue: number;
}) {
  const router = useRouter();
  const tr = useTr();
  const LABELS: Record<string, string> = {
    not_sent: tr("Reminder not sent yet", "Напоминание ещё не отправлено"),
    awaiting_response: tr("Awaiting customer response", "Ожидается ответ клиента"),
    wants_extension: tr("Customer wants to extend", "Клиент хочет продлить"),
    returning: tr("Customer will return the car", "Клиент вернёт машину"),
    extension_confirmed: tr("Extension confirmed", "Продление подтверждено"),
    long_term: tr("Long-term · no fixed return date", "Долгосрочная · без даты возврата"),
  };
  const [newReturn, setNewReturn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = useMemo(() => {
    if (!newReturn) return null;
    try {
      return calculateRentalExtension({
        currentReturnDate: returnDate,
        newReturnDate: new Date(newReturn),
        currentTotalDays: totalDays,
        dailyRate,
        total,
        balanceDue,
      });
    } catch {
      return null;
    }
  }, [newReturn, returnDate, totalDays, dailyRate, total, balanceDue]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Operation failed", "Не удалось выполнить действие"));
    } finally {
      setBusy(false);
    }
  }

  async function extend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await confirmRentalExtension(tenantId, tenantSlug, rentalId, new Date(newReturn));
      if (!result.ok) setError(serverMessage(tr, result.error));
      else {
        setNewReturn("");
        router.refresh();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Extension failed", "Не удалось продлить"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2"><Badge tone={status === "wants_extension" ? "warning" : status === "extension_confirmed" ? "success" : "neutral"}>{LABELS[status] ?? status}</Badge><span className="text-xs text-ink-3">{reminderSentAt ? `${tr("Reminder queued", "Напоминание поставлено в очередь")} ${new Date(reminderSentAt).toLocaleString()}` : tr("48-hour reminder not queued yet", "Напоминание за 48 часов ещё не поставлено")}</span></div>
      {response && <div className="rounded-field bg-sunken p-3 text-sm"><div className="text-xs text-ink-3">{tr("Customer reply", "Ответ клиента")}{responseAt ? ` · ${new Date(responseAt).toLocaleString()}` : ""}</div><p className="mt-1 whitespace-pre-wrap text-ink">{response}</p></div>}
      {active && status !== "long_term" && <div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => setRentalExtensionStatus(tenantId, tenantSlug, rentalId, "wants_extension"))}>{tr("Mark wants extension", "Хочет продлить")}</Button><Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => setRentalExtensionStatus(tenantId, tenantSlug, rentalId, "returning"))}>{tr("Mark returning", "Вернёт машину")}</Button><Button size="sm" variant="secondary" disabled={busy} onClick={() => { if (confirm(tr("Keep this rental open-ended in the calendar until a return date is confirmed?", "Оставить аренду в календаре без даты возврата, пока дата не подтверждена?"))) void run(() => markRentalAsLongTerm(tenantId, tenantSlug, rentalId)); }}>{tr("Mark as long-term", "Сделать долгосрочной")}</Button></div>}
      {active && status === "long_term" && <p className="text-xs text-ink-3">{tr("Open-ended in the calendar. Confirm a return date below to return to a fixed rental period.", "В календаре без даты возврата. Чтобы вернуть фиксированный срок, подтвердите дату возврата ниже.")}</p>}
      {active && <form onSubmit={extend} className="space-y-3 border-t border-line-soft pt-3">
        <div className="flex flex-wrap items-end gap-2">
          <div><Label>{tr("New return date/time", "Новая дата и время возврата")}</Label><Input type="datetime-local" required value={newReturn} min={toDateTimeLocalValue(returnDate)} onChange={(e) => setNewReturn(e.target.value)} /></div>
          <Button type="submit" size="sm" disabled={busy || !preview}>{busy ? tr("Saving…", "Сохраняем…") : tr("Confirm extension & update price", "Подтвердить продление и обновить цену")}</Button>
        </div>
        {preview && <dl className="grid gap-2 rounded-field bg-sunken p-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-ink-3">{tr("Calendar extension", "Продление по календарю")}</dt><dd className="mt-1 font-medium text-ink">{tr(`${preview.extraDays} days · ${preview.newTotalDays} total`, `${preview.extraDays} дн. · всего ${preview.newTotalDays}`)}</dd></div>
          <div><dt className="text-ink-3">{tr("Additional rent", "Доплата за аренду")}</dt><dd className="mt-1 font-medium text-ink tnum">{preview.extraPricedDays} {tr("paid days", "опл. дн.")} · {formatCurrency(preview.extraTotal)}</dd></div>
          <div><dt className="text-ink-3">{tr("New total incl. deposit", "Новый итог с депозитом")}</dt><dd className="mt-1 font-medium text-ink tnum">{formatCurrency(preview.newTotal)}</dd></div>
          <div><dt className="text-ink-3">{tr("New balance due", "Новый долг")}</dt><dd className="mt-1 font-semibold text-danger tnum">{formatCurrency(preview.newBalanceDue)}</dd></div>
        </dl>}
      </form>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}
