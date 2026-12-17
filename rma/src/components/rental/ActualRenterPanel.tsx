"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Label } from "@/components/ui";
import { CustomerSearch } from "@/components/ui/CustomerSearch";
import { addRentalActualRenter, removeRentalActualRenter } from "@/modules/rental-charges/actual-renter-actions";
import { useTr } from "@/platform/i18n/client";

export type ActualRenterRow = {
  id: string;
  customerId: string;
  customerName: string | null;
  customerPhone: string | null;
  startAt: Date;
  endAt: Date | null;
  note: string | null;
};

export function ActualRenterPanel({ tenantId, tenantSlug, rentalId, contractHolder, periods, canManage }: {
  tenantId: string;
  tenantSlug: string;
  rentalId: string;
  contractHolder: string;
  periods: ActualRenterRow[];
  canManage: boolean;
}) {
  const router = useRouter();
  const tr = useTr();
  const [customerId, setCustomerId] = useState("");
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(action: () => Promise<{ moved: number }>, done: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await action();
      setNotice(tr(`${done} ${result.moved} open charge${result.moved === 1 ? "" : "s"} re-assigned.`, `${done} Переназначено открытых начислений: ${result.moved}.`));
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Operation failed", "Не удалось выполнить действие"));
    } finally {
      setBusy(false);
    }
  }

  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!customerId) {
      setError(tr("Select the person who actually had the car", "Выберите, у кого на самом деле была машина"));
      return;
    }
    await run(() => addRentalActualRenter(tenantId, tenantSlug, {
      rentalId,
      customerId,
      startAt: new Date(startAt).toISOString(),
      endAt: endAt ? new Date(endAt).toISOString() : null,
      note,
    }), tr("Saved.", "Сохранено."));
    setStartAt("");
    setEndAt("");
    setNote("");
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-2">
        {tr("TARS contract holder:", "Договор в TARS оформлен на:")} <span className="font-medium text-ink">{contractHolder}</span>. {tr("If someone else really drives the car for part of the term, add them here. Fines and Salik are assigned by event time to that person; outside these periods they stay with the contract holder.", "Если часть срока машиной пользуется другой человек, добавьте его здесь. Штрафы и Salik за это время назначаются ему, в остальное время — тому, на кого оформлен договор.")}
      </p>
      {periods.length > 0 && (
        <ul className="divide-y divide-line-soft rounded-field border border-line">
          {periods.map((period) => (
            <li key={period.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
              <div>
                <div className="font-medium text-ink">{period.customerName ?? tr("Customer", "Клиент")}{period.customerPhone && <span className="ml-2 text-xs text-ink-3 tnum">{period.customerPhone}</span>}</div>
                <div className="text-xs text-ink-3 tnum">{new Date(period.startAt).toLocaleString()} → {period.endAt ? new Date(period.endAt).toLocaleString() : tr("rental end", "конец аренды")}{period.note && ` · ${period.note}`}</div>
              </div>
              {canManage && <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => removeRentalActualRenter(tenantId, tenantSlug, period.id), tr("Removed.", "Удалено."))}>{tr("Remove", "Удалить")}</Button>}
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="rounded-field bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
      {notice && <p role="status" className="rounded-field bg-success-soft px-3 py-2 text-sm text-success">{notice}</p>}
      {canManage && (
        <form onSubmit={add} className="grid gap-3 md:grid-cols-2">
          <div className="md:col-span-2"><Label>{tr("Actual renter *", "Фактический арендатор *")}</Label><CustomerSearch tenantId={tenantId} value={customerId} onChange={(id) => setCustomerId(id)} placeholder={tr("Search customers by name or phone…", "Поиск клиента по имени или телефону…")} /></div>
          <div><Label htmlFor="actual-renter-start">{tr("Has the car from *", "Машина у него с *")}</Label><Input id="actual-renter-start" type="datetime-local" required value={startAt} onChange={(e) => setStartAt(e.target.value)} className="w-full" /></div>
          <div><Label htmlFor="actual-renter-end">{tr("Until (empty = rental end)", "До (пусто = до конца аренды)")}</Label><Input id="actual-renter-end" type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} className="w-full" /></div>
          <div className="md:col-span-2"><Label htmlFor="actual-renter-note">{tr("Note", "Заметка")}</Label><Input id="actual-renter-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} className="w-full" /></div>
          <div className="md:col-span-2"><Button type="submit" size="sm" disabled={busy}>{busy ? tr("Saving…", "Сохраняем…") : tr("Add actual renter", "Добавить фактического арендатора")}</Button></div>
        </form>
      )}
    </div>
  );
}
