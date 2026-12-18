"use client";

import { useState, type ReactNode } from "react";
import { BackLink } from "@/components/ui/BackLink";
import {
  Card,
  CardHeader,
  Badge,
  Button,
  cx,
  type BadgeTone,
} from "@/components/ui";
import { cardPhotoUrl } from "@/modules/fleet/website";
import { RecordPaymentModal } from "@/components/modals/RecordPaymentModal";
import { ProcessReturnModal } from "@/components/modals/ProcessReturnModal";
import { DocumentPanel } from "@/components/documents/DocumentPanel";
import { ContractSection } from "@/components/rental/ContractSection";
import { TarsSection } from "@/components/rental/TarsSection";
import { ChargesBoard } from "@/components/rental/ChargesBoard";
import { PaymentHistory } from "@/components/rental/PaymentHistory";
import { OdometerPhotoPanel } from "@/components/rental/OdometerPhotoPanel";
import { RentalExtensionPanel } from "@/components/rental/RentalExtensionPanel";
import type { rentalCharge } from "@/platform/db/schema";
import type { TarsSubmissionPackage } from "@/platform/integrations/tars/submission";
import type { RentalOdometerPhoto } from "@/modules/rental/queries";
import type { WebsiteCarPhoto } from "@/modules/fleet/website";
import { startRental, completeRental, cancelRental, resolveDeposit } from "@/modules/rental/actions";
import { confirmPayment, rejectPayment } from "@/modules/rental/payment-actions";
import { BOOKING_BASIS_LABEL } from "@/modules/rental/booking";
import { formatCurrency, formatDate } from "@/lib/format";
import { calculateMileageUsage } from "@/modules/rental/mileage";
import { calculateReturnCharges } from "@/modules/rental/return-charges";
import { ActualRenterPanel, type ActualRenterRow } from "@/components/rental/ActualRenterPanel";
import { TarsStateBadge } from "@/components/rental/TarsStateBadge";
import { RentalNextStep } from "@/components/rental/RentalNextStep";
import { useTr } from "@/platform/i18n/client";
import { serverMessage } from "@/components/rental/server-message";
import {
  Play,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Banknote,
  Paperclip,
  Calendar,
  Gauge,
  Fuel,
  Wallet,
  Receipt,
  StickyNote,
  FileText,
  Star,
  Images, Users } from "lucide-react";

type Rental = {
  id: string;
  customerId: string;
  startDate: Date | null;
  returnDate: Date | null;
  actualReturnDate: Date | null;
  dailyRate: number;
  rentalSubtotal: number;
  totalDays: number;
  deposit: number;
  total: number;
  balanceDue: number;
  status: string;
  finalOdometer: number | null;
  fuelLevel: number | null;
  damageNotes: string | null;
  customerRating: number | null;
  customerType?: string | null;
  extraChargeAmount: number | null;
  extraChargeReason: string | null;
  depositRefunded: number | null;
  notes: string | null;
  dailyMileageLimitKm: number | null;
  startOdometer: number | null;
  startFuelLevel?: number | null;
  extensionStatus: string;
  returnReminderSentAt: Date | null;
  customerResponseAt: Date | null;
  customerResponse: string | null;
  // Deposit-contract lifecycle (optional — present on the DB row at runtime).
  contractType?: string | null;
  bookingBasis?: string | null;
  depositStatus?: string | null;
  depositWithheldReason?: string | null;
  depositResolvedAt?: Date | null;
  salesAgentId?: string | null;
  contractUrl?: string | null;
  tarsDocumentNumber?: string | null;
  tarsStatus?: string | null;
  agreementNumber?: string | null;
  taqeeqSignedAt?: Date | null;
  tarsSubmissionStatus?: string;
  tarsSubmissionHash?: string | null;
  tarsSubmissionPayload?: unknown;
  tarsSubmissionAttempts?: number;
  tarsSubmissionError?: string | null;
};

type Payment = {
  id: string;
  amount: number;
  method: string;
  notes: string | null;
  status: string;
  createdAt: Date | null;
};

const STATUS_LABEL: Record<string, [string, string]> = {
  reserved: ["Reserved", "Забронирована"],
  active: ["Active", "Активна"],
  returned: ["Returned", "Возвращена"],
  completed: ["Completed", "Завершена"],
  cancelled: ["Cancelled", "Отменена"],
};

const BOOKING_BASIS_RU: Record<string, string> = {
  Booked: "Бронь",
  "Booked by payment": "Бронь по оплате",
  "Booked by documents": "Бронь по документам",
  "Repeat client": "Повторный клиент",
};

const STATUS_TONE: Record<string, BadgeTone> = {
  reserved: "warning",
  active: "success",
  returned: "info",
  completed: "neutral",
  cancelled: "neutral",
};

/** Quiet definition-list row used across the detail cards. */
function Row({ label, value, valueClass }: { label: string; value: ReactNode; valueClass?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-ink-2">{label}</dt>
      <dd className={cx("font-medium text-ink tnum", valueClass)}>{value}</dd>
    </div>
  );
}

export function RentalDetail({
  tenantId,
  tenantSlug,
  rental: initialRental,
  customerName,
  customerPhone,
  customerEmiratesId,
  customerDocumentsReviewed,
  vehicleLabel,
  vehiclePlate,
  vehicleVin,
  vehicleOdometer,
  vehiclePhotos,
  liveVehicleOdometer,
  liveVehicleOdometerAt,
  odometerPhotos,
  payments: initialPayments,
  charges,
  actualRenters,
  actorId,
  canConfirm = false,
  canEditPayments = false,
  tarsAutoEnabled,
  tarsAutoDryRun,
  tarsAutoCloseEnabled,
  tarsAutoCloseDryRun,
}: {
  tenantId: string;
  tenantSlug: string;
  rental: Rental;
  customerName: string | null;
  customerPhone: string | null;
  customerEmiratesId: string | null;
  customerDocumentsReviewed: boolean;
  vehicleLabel: string;
  vehiclePlate: string;
  vehicleVin: string | null;
  vehicleOdometer: number | null;
  vehiclePhotos: WebsiteCarPhoto[];
  liveVehicleOdometer: number | null;
  liveVehicleOdometerAt: Date | null;
  odometerPhotos: RentalOdometerPhoto[];
  payments: Payment[];
  charges: Array<{ charge: typeof rentalCharge.$inferSelect; customerName: string; plate: string }>;
  actualRenters: ActualRenterRow[];
  actorId?: string;
  canConfirm?: boolean;
  canEditPayments?: boolean;
  tarsAutoEnabled: boolean;
  tarsAutoDryRun: boolean;
  tarsAutoCloseEnabled: boolean;
  tarsAutoCloseDryRun: boolean;
}) {
  const tr = useTr();
  const [r, setR] = useState<Rental>(initialRental);
  const [payments] = useState<Payment[]>(initialPayments);
  const [showPayment, setShowPayment] = useState(false);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [showDocs, setShowDocs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleStart() {
    setBusy(true);
    setError(null);
    try {
      await startRental(tenantId, actorId, r.id, tenantSlug);
      setR((prev) => ({ ...prev, status: "active" }));
    } catch (e) {
      setError(e instanceof Error ? serverMessage(tr, e.message) : tr("Start failed", "Не удалось выдать машину"));
    } finally {
      setBusy(false);
    }
  }

  async function handleComplete() {
    const balanceDue = Number(r.balanceDue) || 0;
    const confirmMsg =
      balanceDue > 0
        ? tr(
            `This rental still owes ${balanceDue}. Completing will write off the outstanding balance. Continue?`,
            `По аренде остался долг ${balanceDue}. При завершении долг будет списан. Продолжить?`,
          )
        : tr("Complete this rental?", "Завершить аренду?");
    if (!confirm(confirmMsg)) return;
    setBusy(true);
    setError(null);
    try {
      await completeRental(tenantId, actorId, r.id, tenantSlug, balanceDue > 0);
      setR((prev) => ({ ...prev, status: "completed", balanceDue: 0 }));
    } catch (e) {
      setError(e instanceof Error ? serverMessage(tr, e.message) : tr("Complete failed", "Не удалось завершить аренду"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    if (!confirm(tr("Cancel this rental?", "Отменить аренду?"))) return;
    setBusy(true);
    setError(null);
    try {
      await cancelRental(tenantId, actorId, r.id, tenantSlug);
      setR((prev) => ({ ...prev, status: "cancelled" }));
    } catch (e) {
      setError(e instanceof Error ? serverMessage(tr, e.message) : tr("Cancel failed", "Не удалось отменить аренду"));
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm(paymentId: string) {
    setBusy(true);
    setError(null);
    try {
      await confirmPayment(tenantId, paymentId, tenantSlug);
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? serverMessage(tr, e.message) : tr("Confirm failed", "Не удалось подтвердить оплату"));
      setBusy(false);
    }
  }

  async function handleReject(paymentId: string) {
    if (!confirm(tr("Reject this payment? The rental balance will not change.", "Отклонить оплату? Долг по аренде не изменится."))) return;
    setBusy(true);
    setError(null);
    try {
      await rejectPayment(tenantId, paymentId, tenantSlug);
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? serverMessage(tr, e.message) : tr("Reject failed", "Не удалось отклонить оплату"));
      setBusy(false);
    }
  }

  async function handleResolveDeposit(outcome: "returned" | "partial" | "withheld") {
    let refundedAmount: number | undefined;
    let reason: string | undefined;
    if (outcome === "withheld") {
      reason = prompt(tr("Reason for withholding the deposit:", "Причина удержания депозита:"))?.trim() || undefined;
      if (!reason) return;
      if (!confirm(tr(`Withhold the full ${formatCurrency(r.deposit)} deposit?\nReason: ${reason}`, `Удержать весь депозит ${formatCurrency(r.deposit)}?\nПричина: ${reason}`))) return;
    } else if (outcome === "partial") {
      const raw = prompt(tr(`Amount to RETURN to the renter (deposit is ${r.deposit} AED):`, `Сумма, которую ВЕРНУТЬ клиенту (депозит ${r.deposit} AED):`));
      if (raw == null) return;
      refundedAmount = Number(raw);
      reason = prompt(tr("Reason for withholding the remainder:", "Причина удержания остатка:"))?.trim() || undefined;
      if (!reason) return;
    } else {
      if (!confirm(tr(`Return the full ${formatCurrency(r.deposit)} deposit to the renter?`, `Вернуть клиенту весь депозит ${formatCurrency(r.deposit)}?`))) return;
    }
    setBusy(true);
    setError(null);
    try {
      await resolveDeposit(tenantId, actorId, r.id, { outcome, refundedAmount, reason }, tenantSlug);
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? serverMessage(tr, e.message) : tr("Deposit resolution failed", "Не удалось закрыть депозит"));
      setBusy(false);
    }
  }

  const showStart = r.status === "reserved";
  const canReturn = r.status === "active";
  const depositStatus = r.depositStatus ?? "held";
  const canResolveDeposit =
    canConfirm && r.deposit > 0 && depositStatus === "held" && (r.status === "returned" || r.status === "completed");
  const showComplete = r.status === "returned";
  const showCancel = r.status === "reserved";
  // Payment is usually taken before handover, so a reserved rental can be paid too.
  const showPaymentButton = ["reserved", "active", "returned"].includes(r.status) && r.balanceDue > 0;
  const mileage = calculateMileageUsage({
    startOdometer: r.startOdometer,
    finalOdometer: r.finalOdometer ?? (r.status === "active" ? vehicleOdometer : null),
    dailyMileageLimitKm: r.dailyMileageLimitKm,
    totalDays: r.totalDays,
  });
  const returnCharges = r.returnDate && r.actualReturnDate
    ? calculateReturnCharges({
        returnDate: r.returnDate,
        actualReturnDate: r.actualReturnDate,
        dailyRate: r.dailyRate,
        totalDays: r.totalDays,
        extraChargeAmount: r.extraChargeAmount ?? 0,
      })
    : { extraDays: 0, lateFee: 0 };

  return (
    <div className="mx-auto max-w-5xl">
      <BackLink href={`/${tenantSlug}/rentals`}>{tr("Back to rentals", "Назад к арендам")}</BackLink>

      {showPayment && (
        <RecordPaymentModal
          tenantId={tenantId}
          tenantSlug={tenantSlug}
          rentalId={r.id}
          customerName={customerName}
          maxAmount={r.balanceDue}
          onClose={() => setShowPayment(false)}
          onRecorded={() => window.location.reload()}
        />
      )}

      {showReturnModal && (
        <ProcessReturnModal
          tenantId={tenantId}
          tenantSlug={tenantSlug}
          actorId={actorId}
          rental={{
            id: r.id,
            returnDate: r.returnDate,
            dailyRate: r.dailyRate,
            totalDays: r.totalDays,
            balanceDue: r.balanceDue,
            dailyMileageLimitKm: r.dailyMileageLimitKm,
            startOdometer: r.startOdometer,
            contractUrl: r.contractUrl,
            tarsDocumentNumber: r.tarsDocumentNumber,
          }}
          onClose={() => setShowReturnModal(false)}
          onReturned={() => window.location.reload()}
          tarsAutoCloseEnabled={tarsAutoCloseEnabled}
          tarsAutoCloseDryRun={tarsAutoCloseDryRun}
        />
      )}

      {showDocs && (
        <div className="mb-6">
          <DocumentPanel
            tenantId={tenantId}
            entityType="rental"
            entityId={r.id}
            entityLabel={`${tr("Rental", "Аренда")} — ${customerName}`}
            onClose={() => setShowDocs(false)}
          />
        </div>
      )}

      {error && (
        <div className="mb-4 rounded-field border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </div>
      )}

      {tenantSlug === "rma" && ["reserved", "active"].includes(r.status) && (r.tarsStatus == null) && (
        <RentalNextStep
          tenantId={tenantId}
          tenantSlug={tenantSlug}
          rentalId={r.id}
          customerId={r.customerId}
          customerPhone={customerPhone}
          documentsReviewed={customerDocumentsReviewed}
          startOdometer={r.startOdometer ?? null}
          suggestedOdometer={liveVehicleOdometer ?? vehicleOdometer ?? null}
          contractUrl={r.contractUrl ?? null}
          signedAt={r.taqeeqSignedAt ?? null}
          tarsDocumentNumber={r.tarsDocumentNumber ?? null}
          canManage={canConfirm}
          balanceDue={r.balanceDue}
          onPayment={() => setShowPayment(true)}
        />
      )}

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-ink">
              {tr("Rental", "Аренда")} <span className="tnum">{r.agreementNumber ?? r.id.slice(0, 8)}</span>
            </h1>
            <Badge tone={STATUS_TONE[r.status] ?? "neutral"}>
              <span className={r.status === "cancelled" ? "line-through" : undefined}>{STATUS_LABEL[r.status] ? tr(...STATUS_LABEL[r.status]) : r.status}</span>
            </Badge>
            <Badge tone="brand">{(() => { const en = BOOKING_BASIS_LABEL[r.bookingBasis ?? "booked"] ?? "Booked"; return tr(en, BOOKING_BASIS_RU[en] ?? en); })()}</Badge>
            <TarsStateBadge status={r.status} tarsDocumentNumber={r.tarsDocumentNumber} tarsStatus={r.tarsStatus} />
          </div>
          <p className="mt-0.5 text-sm text-ink-2">
            {customerName} · {customerPhone} · {vehicleLabel}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showPaymentButton && (
            <Button size="sm" onClick={() => setShowPayment(true)} disabled={busy}>
              <Banknote className="h-4 w-4" /> {tr("Payment received", "Оплата получена")}
            </Button>
          )}
          {showStart && (
            <Button size="sm" onClick={handleStart} disabled={busy}>
              <Play className="h-4 w-4" /> {tr("Start", "Выдать машину")}
            </Button>
          )}
          {canReturn && (
            <Button size="sm" onClick={() => setShowReturnModal(true)} disabled={busy}>
              <RotateCcw className="h-4 w-4" /> {tr("Process return", "Оформить возврат")}
            </Button>
          )}
          {showComplete && (
            <Button size="sm" onClick={handleComplete} disabled={busy}>
              <CheckCircle2 className="h-4 w-4" /> {tr("Complete", "Завершить")}
            </Button>
          )}
          {showCancel && (
            <Button variant="secondary" size="sm" onClick={handleCancel} disabled={busy}>
              <XCircle className="h-4 w-4" /> {tr("Cancel", "Отмена")}
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => setShowDocs(true)}>
            <Paperclip className="h-4 w-4" /> {tr("Docs", "Документы")}
          </Button>
        </div>
      </div>

      {vehiclePhotos.length > 0 && (
        <Card className="mb-5">
          <CardHeader title={tr("Vehicle photos", "Фото машины")} count={vehiclePhotos.length} icon={<Images className="h-3.5 w-3.5" />} />
          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
            {vehiclePhotos.map((photo) => (
              <a key={photo.url} href={photo.url} target="_blank" rel="noreferrer" className="overflow-hidden rounded-field border border-line bg-sunken">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={cardPhotoUrl(photo) ?? photo.url} alt={photo.name || vehicleLabel} loading="lazy" className="aspect-4/3 w-full object-cover" />
              </a>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-5 md:grid-cols-3">
        <Card>
          <CardHeader title={tr("Rental terms", "Условия аренды")} icon={<Calendar className="h-3.5 w-3.5" />} />
          <dl className="space-y-3 p-4 text-sm">
            <Row label={tr("Start date", "Дата начала")} value={formatDate(r.startDate)} />
            <Row label={tr("Expected return", "Плановый возврат")} value={formatDate(r.returnDate)} />
            {r.actualReturnDate && (
              <Row label={tr("Actual return", "Фактический возврат")} value={formatDate(r.actualReturnDate)} valueClass="text-info" />
            )}
            <Row label={tr("Duration", "Срок")} value={tr(`${r.totalDays} days`, `${r.totalDays} дн.`)} />
            {r.customerType !== "owner" && <Row label={tr("Daily rate", "Цена за день")} value={formatCurrency(r.dailyRate)} />}
            {r.customerType && <Row label={tr("Renter", "Арендатор")} value={r.customerType === "owner" ? tr("Owner / internal use", "Владелец / для своих нужд") : r.customerType === "resident" ? tr("Local / UAE resident", "Резидент ОАЭ") : tr("Tourist", "Турист")} />}
            <Row label={tr("Daily mileage limit", "Лимит пробега в день")} value={r.dailyMileageLimitKm != null ? `${r.dailyMileageLimitKm} km` : tr("Unlimited", "Без лимита")} />
            <Row label={tr("Contract start odometer", "Пробег при выдаче")} value={r.startOdometer === null ? tr("Not recorded", "Не записан") : `${r.startOdometer.toLocaleString()} km`} />
            <Row label={tr("Current mileage", "Текущий пробег")} value={vehicleOdometer === null ? "—" : `${vehicleOdometer.toLocaleString()} km`} />
            <Row label={tr("Pilot device", "GPS-устройство Pilot")} value={liveVehicleOdometer === null ? tr("No matching reading", "Нет показаний") : <span title={liveVehicleOdometerAt ? `${tr("Last GPS fix", "Последние данные GPS")}: ${liveVehicleOdometerAt.toLocaleString()}` : undefined}>{liveVehicleOdometer.toLocaleString()} km</span>} />
            {mileage && (
              <>
                <Row label={tr("Mileage used", "Использовано пробега")} value={`${mileage.drivenKm} / ${mileage.allowedKm} km`} />
                <Row label={tr("Mileage excess", "Превышение пробега")} value={`${mileage.excessKm} km`} valueClass={mileage.excessKm > 0 ? "text-danger" : "text-success"} />
              </>
            )}
          </dl>
        </Card>

        <Card>
          <CardHeader title={tr("Financials", "Деньги")} icon={<Wallet className="h-3.5 w-3.5" />} />
          <dl className="space-y-3 p-4 text-sm">
            <Row label={tr("Rent subtotal", "Стоимость аренды")} value={formatCurrency(r.rentalSubtotal)} />
            <Row label={tr("Deposit", "Депозит")} value={formatCurrency(r.deposit)} />
            <Row label={tr("Total incl. deposit", "Итого с депозитом")} value={formatCurrency(r.total)} />
            <Row
              label={tr("Late fee", "Плата за опоздание")}
              value={formatCurrency(returnCharges.lateFee)}
              valueClass={returnCharges.lateFee > 0 ? "text-danger" : "text-ink-3"}
            />
            <Row
              label={tr("Extra charge", "Доплата")}
              value={formatCurrency(r.extraChargeAmount ?? 0)}
              valueClass={(r.extraChargeAmount ?? 0) > 0 ? "text-danger" : "text-ink-3"}
            />
            <div className="flex items-baseline justify-between gap-3 border-t border-line-soft pt-3">
              <dt className="font-medium text-ink">{tr("Balance due", "Долг")}</dt>
              <dd className={cx("font-semibold tnum", r.balanceDue > 0 ? "text-danger" : "text-success")}>
                {formatCurrency(r.balanceDue)}
              </dd>
            </div>
          </dl>
        </Card>

        <Card>
          <CardHeader title={tr("Return inspection", "Осмотр при возврате")} icon={<Gauge className="h-3.5 w-3.5" />} />
          <div className="p-4">
            {r.status === "reserved" || r.status === "active" ? (
              <p className="text-sm text-ink-3">{tr("Inspection will be available after return.", "Осмотр появится после возврата машины.")}</p>
            ) : (
              <dl className="space-y-3 text-sm">
                <Row label={tr("Final odometer", "Пробег при возврате")} value={`${r.finalOdometer ?? "—"} km`} />
                <Row
                  label={tr("Fuel level", "Топливо")}
                  value={
                    <span className="inline-flex items-center gap-1">
                      <Fuel className="h-3 w-3 text-ink-3" />
                      {r.fuelLevel ?? "—"}%
                    </span>
                  }
                />
                <Row label={tr("Extra days", "Лишние дни")} value={returnCharges.extraDays} />
                <Row
                  label={tr("Customer rating", "Оценка клиента")}
                  value={r.customerRating ? (
                    <span className="inline-flex items-center gap-0.5" aria-label={tr(`${r.customerRating} out of 5 stars`, `${r.customerRating} из 5`)}>
                      {[1, 2, 3, 4, 5].map((rating) => (
                        <Star key={rating} className="h-4 w-4 text-amber-500" fill={rating <= r.customerRating! ? "currentColor" : "none"} />
                      ))}
                      <span className="ml-1">{r.customerRating}/5</span>
                    </span>
                  ) : tr("Not rated", "Без оценки")}
                />
                <Row label={tr("Deposit refunded", "Возвращено депозита")} value={formatCurrency(r.depositRefunded ?? 0)} />
                {r.extraChargeReason && <Row label={tr("Extra charge reason", "Причина доплаты")} value={r.extraChargeReason} />}
                {r.damageNotes && (
                  <div className="pt-2">
                    <dt className="text-ink-2">{tr("Damage / inspection notes", "Повреждения / заметки осмотра")}</dt>
                    <dd className="mt-1 whitespace-pre-wrap rounded-field bg-sunken p-2 text-ink">
                      {r.damageNotes}
                    </dd>
                  </div>
                )}
              </dl>
            )}
          </div>
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader title={tr("Odometer photos", "Фото пробега")} count={odometerPhotos.length} icon={<Gauge className="h-3.5 w-3.5" />} />
        <div className="p-4"><OdometerPhotoPanel tenantId={tenantId} rentalId={r.id} photos={odometerPhotos} canManage={canConfirm} /></div>
      </Card>

      <Card className="mt-5">
        <CardHeader title={tr("Return reminder & extension", "Напоминание о возврате и продление")} icon={<Calendar className="h-3.5 w-3.5" />} />
        <div className="p-4"><RentalExtensionPanel tenantId={tenantId} tenantSlug={tenantSlug} rentalId={r.id} status={r.extensionStatus} returnDate={r.returnDate!} reminderSentAt={r.returnReminderSentAt} response={r.customerResponse} responseAt={r.customerResponseAt} active={r.status === "active" || r.status === "reserved"} dailyRate={r.dailyRate} totalDays={r.totalDays} total={r.total} balanceDue={r.balanceDue} /></div>
      </Card>

      <Card className="mt-5">
        <CardHeader title={tr("Who actually has the car", "У кого машина на самом деле")} count={actualRenters.length} icon={<Users className="h-3.5 w-3.5" />} />
        <div className="p-4"><ActualRenterPanel tenantId={tenantId} tenantSlug={tenantSlug} rentalId={r.id} contractHolder={customerName ?? tr("Contract holder", "Держатель договора")} periods={actualRenters} canManage={canConfirm} /></div>
      </Card>

      <Card className="mt-5">
        <CardHeader title={tr("Fines & Salik", "Штрафы и Salik")} count={charges.length} icon={<Receipt className="h-3.5 w-3.5" />} />
        <div className="p-4"><ChargesBoard tenantId={tenantId} tenantSlug={tenantSlug} charges={charges} allowEntry={false} /></div>
      </Card>

      <Card className="mt-5">
        <CardHeader title={tr("Contract", "Договор")} icon={<FileText className="h-3.5 w-3.5" />} />
        <div className="p-4">
          <ContractSection
            tenantId={tenantId}
            customerPhone={customerPhone}
            rentalStatus={r.status}
            rentalId={r.id}
            tenantSlug={tenantSlug}
            customerId={r.customerId}
            contractUrl={r.contractUrl}
            tarsDocumentNumber={r.tarsDocumentNumber}
            customerDocumentsReviewed={customerDocumentsReviewed}
            canGenerate={canConfirm}
          />
          {tenantSlug === "rma" && r.startDate && r.returnDate && (
            <div id="tars" className="mt-3 scroll-mt-24">
              <TarsSection
                tenantId={tenantId}
                tenantSlug={tenantSlug}
                rentalId={r.id}
                agreementNumber={r.agreementNumber ?? null}
                signedAt={r.taqeeqSignedAt ?? null}
                contractUrl={r.contractUrl ?? null}
                tarsDocumentNumber={r.tarsDocumentNumber ?? null}
                customerName={customerName ?? "Unknown"}
                customerEmiratesId={customerEmiratesId}
                customerDocumentsReviewed={customerDocumentsReviewed}
                vehiclePlate={vehiclePlate}
                vehicleVin={vehicleVin}
                vehicleOdometer={vehicleOdometer}
                startOdometer={r.startOdometer}
                startFuelPercent={r.startFuelLevel ?? null}
                startAt={r.startDate.toISOString()}
                returnAt={r.returnDate.toISOString()}
                canManage={canConfirm}
                autoEnabled={tarsAutoEnabled}
                autoDryRun={tarsAutoDryRun}
                submissionStatus={r.tarsSubmissionStatus ?? "not_started"}
                submissionHash={r.tarsSubmissionHash ?? null}
                submissionAttempts={r.tarsSubmissionAttempts ?? 0}
                submissionError={r.tarsSubmissionError ?? null}
                initialSubmission={(r.tarsSubmissionPayload ?? null) as TarsSubmissionPackage | null}
              />
            </div>
          )}
        </div>
      </Card>

      <Card className="mt-5">
        <CardHeader title={tr("Deposit-contract", "Депозит")} icon={<Banknote className="h-3.5 w-3.5" />} />
        <div className="p-4">
          <dl className="space-y-3 text-sm">
            <Row label={tr("Deposit held", "Депозит у нас")} value={formatCurrency(r.deposit)} />
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-ink-2">{tr("Status", "Статус")}</dt>
              <dd>
                {depositStatus === "returned" ? (
                  <Badge tone="success">{tr("returned in full", "возвращён полностью")}</Badge>
                ) : depositStatus === "partial" ? (
                  <Badge tone="warning">{tr("partially returned", "возвращён частично")}</Badge>
                ) : depositStatus === "withheld" ? (
                  <Badge tone="danger">{tr("withheld", "удержан")}</Badge>
                ) : (
                  <Badge tone="neutral">{tr("held", "у нас")}</Badge>
                )}
              </dd>
            </div>
            {depositStatus !== "held" && (
              <Row label={tr("Returned to renter", "Возвращено клиенту")} value={formatCurrency(r.depositRefunded ?? 0)} />
            )}
            {r.depositWithheldReason && (
              <div className="pt-1">
                <dt className="text-ink-2">{tr("Withheld reason", "Причина удержания")}</dt>
                <dd className="mt-1 whitespace-pre-wrap rounded-field border border-danger-line bg-danger-soft p-2 text-danger">
                  {r.depositWithheldReason}
                </dd>
              </div>
            )}
          </dl>
          {canResolveDeposit && (
            <div className="mt-4 flex flex-wrap gap-2 border-t border-line-soft pt-4">
              <Button size="sm" onClick={() => handleResolveDeposit("returned")} disabled={busy}>
                <CheckCircle2 className="h-4 w-4" /> {tr("Return in full", "Вернуть полностью")}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => handleResolveDeposit("partial")} disabled={busy}>
                {tr("Partial return", "Вернуть часть")}
              </Button>
              <Button variant="danger" size="sm" onClick={() => handleResolveDeposit("withheld")} disabled={busy}>
                <XCircle className="h-4 w-4" /> {tr("Withhold", "Удержать")}
              </Button>
            </div>
          )}
          {!canResolveDeposit && depositStatus === "held" && r.deposit > 0 && (
            <p className="mt-3 text-xs text-ink-3">
              {tr("Deposit can be resolved by sales once the vehicle is returned.", "Депозит можно закрыть после возврата машины.")}
            </p>
          )}
        </div>
      </Card>

      <Card className="mt-5 overflow-hidden">
        <CardHeader title={tr("Payment history", "История оплат")} count={payments.length} icon={<Receipt className="h-3.5 w-3.5" />} />
        {payments.length === 0 ? (
          <p className="p-4 text-sm text-ink-3">{tr("No payments recorded.", "Оплат пока нет.")}</p>
        ) : (
          <PaymentHistory
            tenantId={tenantId}
            tenantSlug={tenantSlug}
            payments={payments}
            canConfirm={canConfirm}
            canEditPayments={canEditPayments}
            busy={busy}
            onConfirm={handleConfirm}
            onReject={handleReject}
          />
        )}
      </Card>

      {r.notes && (
        <Card className="mt-5">
          <CardHeader title={tr("Notes", "Заметки")} icon={<StickyNote className="h-3.5 w-3.5" />} />
          <p className="whitespace-pre-wrap p-4 text-sm text-ink">{r.notes}</p>
        </Card>
      )}
    </div>
  );
}
