"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Input, Label, Select, Textarea } from "@/components/ui";
import { blockOverdueFine, createRentalCharge, notifyRentalCharge, syncVehicleFines, syncVehicleSalik } from "@/modules/rental-charges/actions";
import type { rentalCharge } from "@/platform/db/schema";
import { ENTRY_CHARGE_KINDS, chargeKindLabel, type ChargeKind } from "@/modules/rental-charges/rules";
import { formatCurrency } from "@/lib/format";
import { ChargePaymentButton } from "./ChargePaymentButton";
import { useTr } from "@/platform/i18n/client";

const KIND_RU: Record<string, string> = { fine: "Штраф", salik: "Salik", parkin: "Parkin", parkonic: "Parkonic" };
const STATUS_RU: Record<string, string> = {
  unpaid: "не оплачено",
  notification_queued: "уведомление в очереди",
  notified: "клиент уведомлён",
  paid: "оплачено",
  void: "аннулировано",
  disputed: "оспаривается",
  not_sent: "не отправлено",
  pending: "ожидает",
  queued: "в очереди",
  sent: "отправлено",
  failed: "ошибка",
  skipped: "пропущено",
  disabled: "выключено",
};

type Charge = typeof rentalCharge.$inferSelect;
type Row = { charge: Charge; customerName: string; plate: string };
type Vehicle = { id: string; plate: string; make: string; model: string };

export function ChargesBoard({ tenantId, tenantSlug, charges, vehicles = [], allowEntry = true }: {
  tenantId: string;
  tenantSlug: string;
  charges: Row[];
  vehicles?: Vehicle[];
  allowEntry?: boolean;
}) {
  const tr = useTr();
  const kindLabel = (kind: string) => tr(chargeKindLabel(kind as ChargeKind), KIND_RU[kind] ?? chargeKindLabel(kind as ChargeKind));
  const statusLabel = (value: string) => tr(value.replaceAll("_", " "), STATUS_RU[value] ?? value.replaceAll("_", " "));
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [vehicleId, setVehicleId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [renderedAt] = useState(Date.now);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Charge operation failed", "Не удалось выполнить действие с начислением"));
    } finally {
      setBusy(false);
    }
  }

  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fd = new FormData(form);
    await run(async () => {
      const result = await createRentalCharge(tenantId, tenantSlug, {
        vehicleId: String(fd.get("vehicleId")),
        kind: String(fd.get("kind")) as ChargeKind,
        externalId: String(fd.get("externalId")),
        occurredAt: new Date(String(fd.get("occurredAt"))),
        amount: Number(fd.get("amount")),
        description: String(fd.get("description") || ""),
        location: String(fd.get("location") || ""),
        source: "manual",
      }, fd.get("notify") === "on");
      if (result.notificationError) throw new Error(tr(`Charge saved, but notification failed: ${result.notificationError}`, `Начисление сохранено, но уведомление не отправлено: ${result.notificationError}`));
      setNotice(result.created ? tr("Charge assigned to the covering rental.", "Начисление отнесено к аренде на эту дату.") : tr("This operator reference already exists; no duplicate was created.", "Начисление с таким номером уже есть. Дубль не создан."));
      form.reset();
      setVehicleId("");
      setOpen(false);
    });
  }

  async function syncFines() {
    if (!vehicleId) {
      setError(tr("Select a vehicle in the charge form, then sync its RTA fines", "Выберите машину в форме начисления, затем проверьте её штрафы RTA"));
      setOpen(true);
      return;
    }
    await run(async () => {
      const result = await syncVehicleFines(tenantId, tenantSlug, vehicleId);
      setNotice(tr(`RTA returned ${result.found} fines; ${result.created} new charges were assigned and queued.${result.errors.length ? ` Errors: ${result.errors.join("; ")}` : ""}`, `RTA вернул штрафов: ${result.found}. Новых начислений: ${result.created}.${result.errors.length ? ` Ошибки: ${result.errors.join("; ")}` : ""}`));
    });
  }

  async function syncSalik() {
    if (!vehicleId) {
      setError(tr("Select a vehicle in the charge form, then sync its Salik trips", "Выберите машину в форме начисления, затем проверьте её проезды Salik"));
      setOpen(true);
      return;
    }
    await run(async () => {
      const result = await syncVehicleSalik(tenantId, tenantSlug, vehicleId);
      setNotice(result.configured === false ? tr("Salik credentials are not configured on the server; no account was contacted.", "На сервере нет доступа к аккаунту Salik. Запрос не отправлен.") : tr(`Salik returned ${result.found} trips; ${result.created} new charges were assigned to their rental periods.${result.skippedNoAccount ? " The plate is not on a configured Salik account." : ""}${result.errors.length ? ` Errors: ${result.errors.join("; ")}` : ""}`, `Salik вернул проездов: ${result.found}. Новых начислений: ${result.created}.${result.skippedNoAccount ? " Этого номера нет в подключённом аккаунте Salik." : ""}${result.errors.length ? ` Ошибки: ${result.errors.join("; ")}` : ""}`));
    });
  }

  return (
    <div className="space-y-4">
      {allowEntry && <div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => setOpen(!open)}>{open ? tr("Close charge form", "Закрыть форму") : tr("Add fine / Salik", "Добавить штраф / Salik")}</Button><Button size="sm" variant="secondary" disabled={busy} onClick={syncFines}>{tr("Sync selected car from RTA", "Проверить штрафы RTA по машине")}</Button><Button size="sm" variant="secondary" disabled={busy} onClick={syncSalik}>{tr("Sync selected car from Salik", "Проверить Salik по машине")}</Button></div>}
      {error && <p role="alert" className="rounded-field bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
      {notice && <p role="status" className="rounded-field bg-success-soft px-3 py-2 text-sm text-success">{notice}</p>}
      {allowEntry && open && (
        <form onSubmit={add} className="grid gap-3 rounded-card border border-line bg-surface p-4 md:grid-cols-2">
          <div><Label>{tr("Vehicle *", "Машина *")}</Label><Select name="vehicleId" required value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="w-full"><option value="">{tr("Select vehicle…", "Выберите машину…")}</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate} — {v.make} {v.model}</option>)}</Select></div>
          <div><Label>{tr("Charge type *", "Вид начисления *")}</Label><Select name="kind" required className="w-full">{ENTRY_CHARGE_KINDS.map((kind) => <option key={kind} value={kind}>{kindLabel(kind)}</option>)}</Select></div>
          <div><Label>{tr("Operator reference *", "Номер штрафа / проезда *")}</Label><Input name="externalId" required maxLength={160} className="w-full" placeholder={tr("Unique fine / toll reference", "Уникальный номер штрафа или проезда")} /></div>
          <div><Label>{tr("Violation / toll date and time *", "Дата и время нарушения / проезда *")}</Label><Input name="occurredAt" type="datetime-local" required className="w-full" /></div>
          <div><Label>{tr("Amount (AED) *", "Сумма (AED) *")}</Label><Input name="amount" type="number" min={0.01} step={0.01} required className="w-full" /></div>
          <div><Label>{tr("Location", "Место")}</Label><Input name="location" className="w-full" /></div>
          <div className="md:col-span-2"><Label>{tr("Details", "Подробности")}</Label><Textarea name="description" rows={2} className="w-full" /></div>
          <label className="flex items-center gap-2 text-sm text-ink-2 md:col-span-2"><input name="notify" type="checkbox" defaultChecked /> {tr("Queue a WhatsApp notification to the responsible customer immediately", "Сразу отправить клиенту уведомление в WhatsApp")}</label>
          <div className="md:col-span-2"><Button type="submit" disabled={busy}>{busy ? tr("Saving…", "Сохраняем…") : tr("Assign charge", "Сохранить начисление")}</Button></div>
          <p className="text-xs text-ink-3 md:col-span-2">{tr("Assignment uses the vehicle and event timestamp. Late charges stay with the former renter. Duplicate references are ignored.", "Начисление относится к клиенту по машине и времени события. Поздние начисления остаются за прошлым арендатором. Повторные номера не создаются.")}</p>
        </form>
      )}
      {charges.length === 0 ? <p className="text-sm text-ink-3">{tr("No charges recorded.", "Начислений нет.")}</p> : (
        <div className="overflow-x-auto rounded-card border border-line bg-surface">
          <table className="w-full min-w-[900px] text-sm">
            <thead><tr className="border-b border-line text-left text-xs text-ink-3"><th className="p-3">{tr("Charge", "Начисление")}</th><th className="p-3">{tr("Customer / car", "Клиент / машина")}</th><th className="p-3">{tr("Event", "Когда")}</th><th className="p-3">{tr("Amount", "Сумма")}</th><th className="p-3">{tr("Status", "Статус")}</th><th className="p-3">{tr("Actions", "Действия")}</th></tr></thead>
            <tbody>{charges.map(({ charge, customerName, plate }) => {
              const overdueFine = charge.kind === "fine" && charge.paymentDueAt != null && new Date(charge.paymentDueAt).getTime() <= renderedAt && ["unpaid", "notification_queued"].includes(charge.status);
              return <tr key={charge.id} className="border-b border-line-soft align-top last:border-0">
                <td className="p-3"><div className="font-medium text-ink">{kindLabel(charge.kind)}</div><div className="text-xs text-ink-3">{charge.externalId}</div>{charge.location && <div className="text-xs text-ink-2">{charge.location}</div>}</td>
                <td className="p-3"><div>{customerName}</div><div className="text-xs text-ink-3">{plate}</div></td>
                <td className="p-3 text-xs tnum">{new Date(charge.occurredAt).toLocaleString()}</td>
                <td className="p-3 font-semibold tnum">{formatCurrency(charge.amount)}</td>
                <td className="p-3"><Badge tone={charge.status === "paid" ? "success" : overdueFine ? "danger" : "warning"}>{statusLabel(charge.status)}</Badge><div className="mt-1 text-xs text-ink-3">{tr("Notice", "Уведомление")}: {statusLabel(charge.notificationStatus)}</div>{charge.paymentDueAt && <div className="text-xs text-ink-3">{tr("Due", "Оплатить до")}: {new Date(charge.paymentDueAt).toLocaleString()}</div>}{charge.notificationError && <div className="max-w-48 text-xs text-danger">{charge.notificationError}</div>}</td>
                <td className="p-3"><div className="flex flex-col gap-2">{charge.status !== "paid" && charge.status !== "void" && <><ChargePaymentButton tenantId={tenantId} tenantSlug={tenantSlug} chargeId={charge.id} disabled={busy} />{!["queued", "sent"].includes(charge.notificationStatus) && <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => notifyRentalCharge(tenantId, tenantSlug, charge.id))}>{tr("Queue notification", "Отправить уведомление")}</Button>}</>}{overdueFine && <Button size="sm" variant="danger" disabled={busy} onClick={() => run(async () => { const command = await blockOverdueFine(tenantId, tenantSlug, charge.id); setNotice(command == null ? tr("A block request already exists for this fine.", "Запрос на блокировку по этому штрафу уже есть.") : tr(`Pilot accepted block command ${command}.`, `Pilot принял команду блокировки ${command}.`)); })}>{tr("Block after stopped check", "Заблокировать после проверки остановки")}</Button>}</div></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
