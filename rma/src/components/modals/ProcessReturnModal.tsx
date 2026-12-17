"use client";

import { useState, useMemo } from "react";
import { Star } from "lucide-react";
import { processReturn } from "@/modules/rental/actions";
import { closeTarsContract } from "@/modules/rental/tars-actions";
import { calculateReturnCharges } from "@/modules/rental/return-charges";
import { formatDateTime, formatCurrency, toDateTimeLocalValue } from "@/lib/format";
import { Button, Input, Label, Textarea } from "@/components/ui";
import { Modal, ModalFooter, ModalError, ModalCancel } from "@/components/ui/Modal";
import { serverMessage } from "@/components/rental/server-message";
import { useTr } from "@/platform/i18n/client";

export function ProcessReturnModal({
  tenantId,
  tenantSlug,
  actorId,
  rental,
  onClose,
  onReturned,
  tarsAutoCloseEnabled = false,
  tarsAutoCloseDryRun = true,
}: {
  tenantId: string;
  tenantSlug: string;
  actorId?: string;
  rental: {
    id: string;
    returnDate: Date | null;
    dailyRate: number;
    totalDays: number;
    balanceDue: number;
    dailyMileageLimitKm?: number | null;
    startOdometer?: number | null;
    contractUrl?: string | null;
    tarsDocumentNumber?: string | null;
  };
  onClose: () => void;
  onReturned?: () => void;
  tarsAutoCloseEnabled?: boolean;
  tarsAutoCloseDryRun?: boolean;
}) {
  const tr = useTr();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [closeInTars, setCloseInTars] = useState(false);
  const [contractDownloaded, setContractDownloaded] = useState(false);
  const [closeConfirmation, setCloseConfirmation] = useState("");
  const [location, setLocation] = useState("JVC");

  const expectedReturn = useMemo(() => {
    const now = new Date();
    const expected = rental.returnDate ?? now;
    return toDateTimeLocalValue(expected > now ? now : expected);
  }, [rental.returnDate]);

  const [actualReturnDate, setActualReturnDate] = useState(expectedReturn);
  const [customerRating, setCustomerRating] = useState(0);
  const [extraCharge, setExtraCharge] = useState("0");
  const [extraReason, setExtraReason] = useState("");

  const lateFee = useMemo(() => {
    if (!rental.returnDate || !actualReturnDate) return 0;
    return calculateReturnCharges({
      returnDate: rental.returnDate,
      actualReturnDate: new Date(actualReturnDate),
      dailyRate: rental.dailyRate,
      totalDays: rental.totalDays,
    }).lateFee;
  }, [actualReturnDate, rental.returnDate, rental.dailyRate, rental.totalDays]);

  const totalExtra = lateFee + (Number(extraCharge) || 0);
  const newBalance = rental.balanceDue + totalExtra;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);

    const fd = new FormData(e.currentTarget);
    try {
      const actualReturnDate = new Date(String(fd.get("actualReturnDate")));
      const finalOdometer = String(fd.get("finalOdometer")) === "" ? undefined : Number(fd.get("finalOdometer"));
      const fuelLevel = String(fd.get("fuelLevel")) === "" ? undefined : Number(fd.get("fuelLevel"));
      if (closeInTars) {
        const result = await closeTarsContract(tenantId, tenantSlug, rental.id, {
          actualReturnDate,
          finalOdometer: finalOdometer!,
          fuelLevel: fuelLevel!,
          location,
          confirmation: closeConfirmation,
        });
        if (result.status === "dry_run") {
          setNotice(`${tr("TARS closure reviewed; nothing was submitted and the CRM rental is still active.", "Закрытие в TARS проверено. Ничего не отправлено, аренда в CRM остаётся активной.")}\n${result.summary}`);
          return;
        }
      }
      await processReturn(
        tenantId,
        actorId,
        rental.id,
        {
          actualReturnDate,
          finalOdometer,
          fuelLevel,
          damageNotes: String(fd.get("damageNotes") || ""),
          customerRating: customerRating || undefined,
          extraChargeAmount: Number(extraCharge) || 0,
          extraChargeReason: extraReason || undefined,
        },
        tenantSlug
      );
      onReturned?.();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? serverMessage(tr, err.message) : tr("Return failed", "Не удалось оформить возврат"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title={tr("Process Return", "Оформить возврат")} onClose={onClose} busy={submitting} protectChanges width="lg">
      {error && <ModalError>{error}</ModalError>}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>{tr("Actual Return Date *", "Дата и время возврата *")}</Label>
            <Input
              name="actualReturnDate"
              type="datetime-local"
              required
              value={actualReturnDate}
              onChange={(e) => setActualReturnDate(e.target.value)}
              className="w-full"
            />
          </div>
          <div>
            <Label>{tr("Expected Return", "Возврат по договору")}</Label>
            <div className="mt-2 text-sm text-ink-2 tnum">{formatDateTime(rental.returnDate)}</div>
          </div>
        </div>

        {lateFee > 0 && (
          <div className="rounded-field border border-warn-line bg-warn-soft px-3 py-2 text-sm text-warn tnum">
            {tr("Late return", "Поздний возврат")} · {formatCurrency(lateFee)} {tr("extra fee", "доплата")}
          </div>
        )}

        {rental.dailyMileageLimitKm != null && (
          <div className="rounded-field border border-line bg-sunken px-3 py-2 text-sm text-ink-2">
            {tr(`Allowance: ${rental.dailyMileageLimitKm} km per paid day, shared across the whole rental`, `Лимит: ${rental.dailyMileageLimitKm} км на оплаченный день, общий на всю аренду`)}
            {rental.startOdometer != null ? tr(` · start odometer: ${rental.startOdometer} km`, ` · пробег при выдаче: ${rental.startOdometer} км`) : tr(" · start odometer was not recorded", " · пробег при выдаче не записан")}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>{tr("Final Odometer (km)", "Пробег при возврате (км)")}</Label>
            <Input name="finalOdometer" type="number" min={0} required className="w-full" />
          </div>
          <div>
            <Label>{tr("Fuel Level (%)", "Топливо (%)")}</Label>
            <Input name="fuelLevel" type="number" min={0} max={100} required className="w-full" />
          </div>
        </div>

        <div>
          <Label>{tr("Customer rating", "Оценка клиента")}</Label>
          <div className="flex items-center gap-1" role="radiogroup" aria-label={tr("Customer rating from 1 to 5", "Оценка клиента от 1 до 5")}>
            {[1, 2, 3, 4, 5].map((rating) => (
              <button
                key={rating}
                type="button"
                role="radio"
                aria-checked={customerRating === rating}
                aria-label={tr(`${rating} star${rating === 1 ? "" : "s"}`, `Оценка ${rating}`)}
                onClick={() => setCustomerRating(customerRating === rating ? 0 : rating)}
                className="rounded-field p-1 text-amber-500 transition hover:bg-amber-50"
              >
                <Star className="h-6 w-6" fill={rating <= customerRating ? "currentColor" : "none"} />
              </button>
            ))}
            <span className="ml-2 text-sm text-ink-3">{customerRating ? `${customerRating}/5` : tr("Not rated", "Без оценки")}</span>
          </div>
        </div>

        <div>
          <Label>{tr("Damage / Inspection Notes", "Повреждения / осмотр")}</Label>
          <Textarea
            name="damageNotes"
            rows={2}
            className="w-full"
            placeholder={tr("Scratches, mileage, cleanliness...", "Царапины, пробег, чистота...")}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>{tr("Extra Charge (AED)", "Доплата (AED)")}</Label>
            <Input
              type="number"
              min={0}
              value={extraCharge}
              onChange={(e) => setExtraCharge(e.target.value)}
              className="w-full"
            />
          </div>
          <div>
            <Label>{tr("Reason", "Причина")}</Label>
            <Input
              type="text"
              value={extraReason}
              onChange={(e) => setExtraReason(e.target.value)}
              placeholder={tr("Fuel, damage, cleaning...", "Топливо, повреждение, мойка...")}
              className="w-full"
            />
          </div>
        </div>

        <div className="rounded-field border border-line bg-sunken px-3 py-2 text-sm">
          <div className="flex justify-between">
            <span className="text-ink-2">{tr("Previous balance", "Долг до возврата")}</span>
            <span className="font-medium text-ink tnum">{formatCurrency(rental.balanceDue)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-2">{tr("Total extra", "Всего доплат")}</span>
            <span className="font-medium text-danger tnum">+{formatCurrency(totalExtra)}</span>
          </div>
          <div className="mt-1 flex justify-between border-t border-line pt-1">
            <span className="font-medium text-ink-2">{tr("New balance due", "Долг после возврата")}</span>
            <span className="font-semibold text-ink tnum">{formatCurrency(newBalance)}</span>
          </div>
        </div>

        {tarsAutoCloseEnabled && <div className="space-y-3 rounded-field border border-line-soft p-3">
          <p className="text-sm font-medium text-ink">{tr("Real TARS closure", "Закрытие договора в TARS")} · {rental.tarsDocumentNumber}</p>
          {!rental.contractUrl ? (
            <p className="text-xs text-warn">{tr("Sync the existing TARS PDF in the Contract section first. Closure stays locked until the PDF is available for review.", "Сначала загрузите PDF из TARS в блоке «Договор». Закрытие недоступно, пока PDF нельзя проверить.")}</p>
          ) : (
            <>
              <a
                href={rental.contractUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setContractDownloaded(true)}
                className="inline-flex min-h-11 items-center rounded-field border border-line bg-surface px-3 py-2 text-sm font-medium text-brand-700 hover:bg-sunken"
              >
                {tr("Download & review TARS PDF", "Скачать и проверить PDF из TARS")}
              </a>
              <label className="flex items-start gap-2 text-sm text-ink-2">
                <input type="checkbox" className="mt-1" disabled={!contractDownloaded} checked={closeInTars} onChange={(event) => setCloseInTars(event.target.checked)} />
                <span>{tarsAutoCloseDryRun ? tr("Review this exact closure in TARS without submitting it", "Проверить закрытие в TARS без отправки") : tr("I reviewed the downloaded contract and want to close it in TARS before marking it returned in CRM", "Я проверил скачанный договор и хочу закрыть его в TARS до отметки возврата в CRM")}</span>
              </label>
            </>
          )}
          {closeInTars && <>
            <div><Label>{tr("TARS return location", "Место возврата для TARS")}</Label><Input required value={location} onChange={(event) => setLocation(event.target.value)} /></div>
            <div><Label htmlFor="tars-close-confirmation">{tr("Type CLOSE to confirm", "Введите CLOSE для подтверждения")}</Label><Input id="tars-close-confirmation" required autoComplete="off" value={closeConfirmation} onChange={(event) => setCloseConfirmation(event.target.value)} placeholder="CLOSE" /></div>
          </>}
        </div>}
        {notice && <pre role="status" className="max-h-48 overflow-auto whitespace-pre-wrap rounded-field bg-success-soft p-3 text-xs text-success">{notice}</pre>}

        <ModalFooter>
          <ModalCancel>{tr("Cancel", "Отмена")}</ModalCancel>
          <Button type="submit" disabled={submitting || (closeInTars && (!contractDownloaded || closeConfirmation !== "CLOSE"))}>
            {submitting ? tr("Processing...", "Оформляем...") : closeInTars && tarsAutoCloseDryRun ? tr("Review TARS closure", "Проверить закрытие в TARS") : closeInTars ? tr("Close in TARS & return", "Закрыть в TARS и вернуть") : tr("Confirm Return", "Подтвердить возврат")}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
