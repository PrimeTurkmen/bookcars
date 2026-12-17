"use client";

import { useEffect, useState } from "react";
import { createRentalFromQuote } from "@/modules/rental/actions";
import { getRentalQuote, type RentalQuoteResult } from "@/modules/rental/queries";
import { BOOKING_BASIS, type BookingBasis } from "@/modules/rental/booking";
import { defaultDeposit, rentalPricingDays, type CustomerType } from "@/modules/rental/pricing";
import { CustomerSearch } from "@/components/ui/CustomerSearch";
import { CreateCustomerModal } from "@/components/modals/CreateCustomerModal";
import { Button, Input, Select, Label, Textarea, cx } from "@/components/ui";
import { Modal, ModalFooter, ModalError, ModalCancel } from "@/components/ui/Modal";
import { formatCurrency } from "@/lib/format";
import { useTr } from "@/platform/i18n/client";
import { serverMessage } from "@/components/rental/server-message";

type QuoteState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ok"; quote: Extract<RentalQuoteResult, { ok: true }>["quote"] }
  | { status: "none"; error: string };

/** New Booking: load the tier quote, then let the manager adjust the actual amounts. */
export function CreateRentalModal({
  tenantId,
  tenantSlug,
  actorId,
  vehicles,
  dealId,
  leadId,
  initialVehicleId,
  initialStartDate,
  initialReturnDate,
  initialCustomerName,
  initialCustomerId,
  initialBookingBasis = "booked",
  onClose,
  onCreated,
}: {
  tenantId: string;
  tenantSlug: string;
  actorId: string | undefined;
  vehicles: Array<{ id: string; make: string; model: string; plate: string; dailyRate?: number }>;
  /** Set when launched from a deal — links the rental back to the deal (and its lead). */
  dealId?: string;
  leadId?: string;
  initialVehicleId?: string;
  initialStartDate?: string; // yyyy-mm-dd
  initialReturnDate?: string; // yyyy-mm-dd
  /** Prefill the customer searchbox (e.g. launched from a lead card). */
  initialCustomerName?: string;
  /** Preselect an existing customer (launched from the customer card). */
  initialCustomerId?: string;
  initialBookingBasis?: BookingBasis;
  onClose: () => void;
  onCreated?: (rentalId?: string) => void;
}) {
  const tr = useTr();
  const basisLabel: Record<BookingBasis, string> = {
    booked: tr("Booked", "Бронь"),
    booked_by_payment: tr("Booked by payment", "Бронь по оплате"),
    booked_by_documents: tr("Booked by documents", "Бронь по документам"),
    repeat_client: tr("Repeat client", "Постоянный клиент"),
  };
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [customerId, setCustomerId] = useState(initialCustomerId ?? "");
  const [customerName, setCustomerName] = useState(initialCustomerName ?? "");
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [vehicleId, setVehicleId] = useState(initialVehicleId ?? "");
  const [startDate, setStartDate] = useState(initialStartDate ?? "");
  const [returnDate, setReturnDate] = useState(initialReturnDate ?? "");
  // Handover time in Dubai. Without it a booking started at midnight UTC and the contract
  // printed "04:00" as the departure time. Defaults to the next half hour.
  const [handoverTime, setHandoverTime] = useState(() => {
    const dubai = new Date(Date.now() + 4 * 3_600_000 + 29 * 60_000);
    return `${String(dubai.getUTCHours()).padStart(2, "0")}:${dubai.getUTCMinutes() < 30 ? "00" : "30"}`;
  });
  const [channel, setChannel] = useState<"b2c" | "b2b">("b2c");
  const [customerType, setCustomerType] = useState<CustomerType>("tourist");
  const [bookingBasis, setBookingBasis] = useState<BookingBasis>(initialBookingBasis);
  const [dailyRate, setDailyRate] = useState("");
  // One agreed price for the whole period (e.g. 8,500 for a month). Empty = priced from the daily rate.
  const [periodPrice, setPeriodPrice] = useState("");
  const [deposit, setDeposit] = useState("");
  // When launched pre-seeded (vehicle + dates from a deal), the mount effect
  // immediately prices — so the quote starts in "loading", not "idle".
  const [quote, setQuote] = useState<QuoteState>(() =>
    initialVehicleId && initialStartDate && initialReturnDate
      ? { status: "loading" }
      : { status: "idle" }
  );

  // Live quote: re-price whenever vehicle / dates / channel / renter type change.
  // The idle/loading flip happens as a render-time adjustment so the effect only
  // sets state from async callbacks.
  const quoteKey = `${tenantId}|${vehicleId}|${startDate}|${returnDate}|${channel}|${customerType}`;
  const [prevQuoteKey, setPrevQuoteKey] = useState(quoteKey);
  if (prevQuoteKey !== quoteKey) {
    setPrevQuoteKey(quoteKey);
    setPeriodPrice("");
    setQuote(!vehicleId || !startDate || !returnDate ? { status: "idle" } : { status: "loading" });
    setDailyRate("");
    setDeposit("");
  }

  useEffect(() => {
    if (!vehicleId || !startDate || !returnDate) {
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      if (customerType === "owner") {
        if (!cancelled) {
          setQuote({ status: "none", error: "" });
          setDailyRate("0");
          setDeposit("0");
        }
        return;
      }
      getRentalQuote(tenantId, vehicleId, startDate, returnDate, channel)
        .then((res) => {
          if (cancelled) return;
          if (res.ok) {
            setQuote({ status: "ok", quote: res.quote });
            setDailyRate(String(res.quote.dailyRate));
            setDeposit(String(defaultDeposit(customerType, res.quote.deposit)));
          } else {
            setQuote({ status: "none", error: serverMessage(tr, res.error) });
            setDeposit(String(defaultDeposit(customerType)));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setQuote({ status: "none", error: tr("Could not fetch a quote", "Не удалось рассчитать цену") });
            setDeposit(String(defaultDeposit(customerType)));
          }
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tr only changes with the language
  }, [tenantId, vehicleId, startDate, returnDate, channel, customerType]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (quote.status === "loading" || quote.status === "idle") return;
    setSubmitting(true);
    setError(null);

    const fd = new FormData(e.currentTarget);
    try {
      const res = await createRentalFromQuote(
        tenantId,
        actorId,
        {
          customerId: String(fd.get("customerId")),
          vehicleId,
          // Dubai has a fixed +04:00 offset; the same clock time applies to the return.
          startDate: new Date(`${startDate}T${handoverTime || "12:00"}:00+04:00`),
          returnDate: new Date(`${returnDate}T${handoverTime || "12:00"}:00+04:00`),
          channel,
          customerType,
          bookingBasis,
          dealId,
          leadId,
          notes: String(fd.get("notes") || ""),
          dailyMileageLimitKm: Number(fd.get("dailyMileageLimitKm")) || undefined,
          manualDailyRate: Number(dailyRate || 0),
          manualPeriodPrice: periodPrice !== "" && !ownerUse ? Number(periodPrice) : undefined,
          manualDeposit: Number(deposit || 0),
        },
        tenantSlug
      );
      if (!res.ok) {
        setError(serverMessage(tr, res.error));
        return;
      }
      onCreated?.(res.rental.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : tr("Failed to create rental", "Не удалось создать аренду"));
    } finally {
      setSubmitting(false);
    }
  }

  const quoteDays = quote.status === "ok"
    ? quote.quote.days
    : Math.max(1, Math.ceil((new Date(returnDate).getTime() - new Date(startDate).getTime()) / 86_400_000) || 1);
  const ownerUse = customerType === "owner";
  const rentalSubtotal = periodPrice !== "" && !ownerUse
    ? Number(periodPrice)
    : quote.status === "ok" && dailyRate === String(quote.quote.dailyRate)
      ? quote.quote.subtotal
      : Number(dailyRate || 0) * rentalPricingDays(quoteDays);
  const confirmTotal = rentalSubtotal + Number(deposit || 0);
  const periodPriceValid = periodPrice === "" || ownerUse || (Number.isInteger(Number(periodPrice)) && Number(periodPrice) > 0);
  const canSubmit =
    periodPriceValid &&
    (quote.status === "ok" || quote.status === "none") &&
    Number.isInteger(Number(dailyRate)) && (ownerUse ? Number(dailyRate) === 0 : Number(dailyRate) > 0) &&
    deposit !== "" && Number.isInteger(Number(deposit)) && Number(deposit) >= 0;

  return (
    <>
    <Modal title={tr("New booking", "Новая бронь")} onClose={onClose} busy={submitting} protectChanges width="lg">
      {error && <ModalError>{error}</ModalError>}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <Label>{tr("Customer *", "Клиент *")}</Label>
              <button type="button" className="text-xs font-medium text-brand-700 hover:underline" onClick={() => setShowCustomerModal(true)}>
                {tr("+ New customer", "+ Новый клиент")}
              </button>
            </div>
            <CustomerSearch
              key={customerId || "customer-search"}
              tenantId={tenantId}
              value={customerId}
              onChange={(id, name) => { setCustomerId(id); setCustomerName(name); }}
              placeholder={tr("Search customers…", "Поиск клиента…")}
              initialValue={customerName}
            />
          </div>
          <div>
            <Label>{tr("Vehicle *", "Машина *")}</Label>
            <Select
              name="vehicleId"
              required
              className="w-full"
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
            >
              <option value="">{tr("Select vehicle...", "Выберите машину...")}</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.plate} — {v.make} {v.model}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* Two per row: four columns squeeze the date inputs until the year is cut off on a 13-inch screen. */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>{tr("Start date *", "Дата начала *")}</Label>
            <Input
              name="startDate"
              type="date"
              required
              className="w-full"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div>
            <Label>{tr("Return date *", "Дата возврата *")}</Label>
            <Input
              name="returnDate"
              type="date"
              required
              className="w-full"
              value={returnDate}
              onChange={(e) => setReturnDate(e.target.value)}
            />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <Label>{tr("Handover time *", "Время выдачи *")}</Label>
            <Input name="handoverTime" type="time" required className="w-full" value={handoverTime} onChange={(e) => setHandoverTime(e.target.value)} />
          </div>
          <div>
            <Label>{tr("Channel *", "Канал *")}</Label>
            <Select
              name="channel"
              required
              className="w-full"
              value={channel}
              onChange={(e) => setChannel(e.target.value === "b2b" ? "b2b" : "b2c")}
            >
              <option value="b2c">B2C</option>
              <option value="b2b">B2B</option>
            </Select>
          </div>
          <div>
            <Label>{tr("Renter *", "Арендатор *")}</Label>
            <Select
              name="customerType"
              required
              className="w-full"
              value={customerType}
              onChange={(e) => setCustomerType(["tourist", "resident", "owner"].includes(e.target.value) ? e.target.value as CustomerType : "tourist")}
            >
              <option value="tourist">{tr("Tourist", "Турист")}</option>
              <option value="resident">{tr("Local / UAE resident", "Резидент ОАЭ")}</option>
              <option value="owner">{tr("Owner / internal use", "Владелец / для себя")}</option>
            </Select>
          </div>
        </div>

        <div
          className={cx(
            "space-y-3 rounded-field border px-3 py-2.5 text-sm",
            quote.status === "ok" || ownerUse
              ? "border-success-line bg-success-soft"
              : quote.status === "none"
                ? "border-warn-line bg-warn-soft"
                : "border-line bg-sunken/50"
          )}
        >
          {quote.status === "idle" && <span className="text-ink-3">{tr("Pick a vehicle and dates to see the live quote.", "Выберите машину и даты — появится цена.")}</span>}
          {quote.status === "loading" && <span className="text-ink-3">{tr("Quoting…", "Считаем цену…")}</span>}
          {quote.status === "none" && !ownerUse && <div className="font-medium text-ink">{quote.error}. {tr("Enter a custom daily rate.", "Введите цену за день вручную.")}</div>}
          {ownerUse && <div className="font-medium text-ink">{tr("Owner / internal use — no daily rate or deposit.", "Владелец / для себя — без цены за день и депозита.")}</div>}
          {(quote.status === "ok" || quote.status === "none") && (
            <>
              {!ownerUse && <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label>{tr("Per day (AED)", "За день (AED)")}</Label>
                  <Input name="dailyRate" data-qa="daily-rate" type="number" min={1} step={1} required className="w-full" placeholder="0" value={dailyRate} onChange={(e) => { setDailyRate(e.target.value); setPeriodPrice(""); }} />
                </div>
                <div>
                  <Label>{tr("Whole period (AED)", "За весь срок (AED)")}</Label>
                  <Input
                    name="periodPrice"
                    data-qa="period-price"
                    type="number"
                    min={1}
                    step={1}
                    className="w-full"
                    placeholder="0"
                    value={periodPrice !== "" ? periodPrice : rentalSubtotal > 0 ? String(rentalSubtotal) : ""}
                    onChange={(e) => {
                      const value = e.target.value;
                      setPeriodPrice(value);
                      const amount = Number(value);
                      if (Number.isInteger(amount) && amount > 0) setDailyRate(String(Math.max(1, Math.round(amount / rentalPricingDays(quoteDays)))));
                    }}
                  />
                </div>
                <div>
                  <Label>{tr("Deposit (AED) *", "Депозит (AED) *")}</Label>
                  <Input name="deposit" type="number" min={0} step={1} required className="w-full" placeholder="0" value={deposit} onChange={(e) => setDeposit(e.target.value)} />
                </div>
              </div>}
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <span className="text-ink-2 tnum">{tr("Rent", "Аренда")} {formatCurrency(rentalSubtotal)} ({quoteDays} {tr(quoteDays === 1 ? "day" : "days", "дн.")})</span>
                <span className="text-ink-2 tnum">{tr("Deposit", "Депозит")} {formatCurrency(Number(deposit || 0))}</span>
                <span className="ml-auto font-semibold text-ink tnum">{tr("Total incl. deposit", "Итого с депозитом")} {formatCurrency(confirmTotal)}</span>
              </div>
              {!ownerUse && <p className="text-xs text-ink-3">{tr("Tier prices load automatically. Type either the daily rate or one price for the whole period — the period price goes into the contract exactly as typed. Tourist deposit defaults to AED 1,500 and local/UAE resident to AED 0.", "Цена подставляется из тарифа. Можно вписать цену за день или одну сумму за весь срок — сумма за срок попадёт в договор ровно как вписана. Депозит по умолчанию: турист — AED 1,500, резидент ОАЭ — AED 0.")}</p>}
            </>
          )}
        </div>

        <div>
          <Label>{tr("Booking option *", "Основание брони *")}</Label>
          <Select name="bookingBasis" value={bookingBasis} onChange={(e) => setBookingBasis(e.target.value as BookingBasis)} required className="w-full">
            {BOOKING_BASIS.map((b) => (
              <option key={b} value={b}>
                {basisLabel[b]}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <Label>{tr("Mileage allowance per paid day (km)", "Лимит пробега на оплаченный день (км)")}</Label>
          <Input name="dailyMileageLimitKm" type="number" min={1} step={1} defaultValue={150} className="w-full" />
          <p className="mt-1 text-xs text-ink-3">{tr("One shared limit for the whole rental: 3 days = 450 km; 30 days = 4,500 km. No separate daily cap. Clear the field for unlimited mileage.", "Один общий лимит на всю аренду: 3 дня = 450 км, 30 дней = 4 500 км. Суточного ограничения нет. Очистите поле — пробег без лимита.")}</p>
        </div>

        <div>
          <Label>{tr("Notes", "Заметки")}</Label>
          <Textarea name="notes" rows={2} className="w-full" placeholder={tr("Any additional info...", "Дополнительная информация...")} />
        </div>

        {dealId && (
          <p className="text-xs text-ink-3">{tr("This booking will be linked back to the deal it was created from.", "Бронь будет привязана к сделке, из которой создана.")}</p>
        )}

        <ModalFooter>
          <ModalCancel>{tr("Cancel", "Отмена")}</ModalCancel>
          <Button type="submit" disabled={submitting || !canSubmit}>
            {submitting ? tr("Creating...", "Создаём...") : confirmTotal > 0 ? `${tr("Confirm", "Подтвердить")} — ${formatCurrency(confirmTotal)}` : tr("Create booking", "Создать бронь")}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
    {showCustomerModal && (
      <CreateCustomerModal
        tenantId={tenantId}
        onClose={() => setShowCustomerModal(false)}
        onCreated={(created) => {
          setCustomerId(created.id);
          setCustomerName(created.name);
          setShowCustomerModal(false);
        }}
      />
    )}
    </>
  );
}
