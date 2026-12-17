"use client";

import { useEffect, useState } from "react";
import {
  PageHeader,
  Card,
  CardHeader,
  Badge,
  Button,
  Table,
  TH,
  TD,
  EmptyState,
  cx,
  type BadgeTone,
} from "@/components/ui";
import { CreateRentalModal } from "@/components/modals/CreateRentalModal";
import { RecordPaymentModal } from "@/components/modals/RecordPaymentModal";
import { ProcessReturnModal } from "@/components/modals/ProcessReturnModal";
import { DocumentPanel } from "@/components/documents/DocumentPanel";
import { Paperclip, Play, RotateCcw, CheckCircle2, XCircle, Banknote, KeyRound, Plus } from "lucide-react";
import Link from "next/link";
import { getRentVehicles } from "@/modules/rental/queries";
import { startRental, completeRental, cancelRental } from "@/modules/rental/actions";
import { formatCurrency, formatDate } from "@/lib/format";
import { TarsStateBadge } from "@/components/rental/TarsStateBadge";
import { useLang, useTr } from "@/platform/i18n/client";
import { serverMessage } from "@/components/rental/server-message";

type Rental = {
  id: string;
  startDate: Date | null;
  returnDate: Date | null;
  actualReturnDate: Date | null;
  dailyRate: number;
  totalDays: number;
  deposit: number;
  total: number;
  balanceDue: number;
  status: string;
  notes: string | null;
  dailyMileageLimitKm: number | null;
  startOdometer: number | null;
  tarsDocumentNumber?: string | null;
  tarsStatus?: string | null;
};

type RentalRow = {
  rental: Rental;
  customerName: string | null;
  vehiclePlate: string | null;
  vehicleMake: string | null;
  vehicleModel: string | null;
};

type VehicleOption = { id: string; make: string; model: string; plate: string; dailyRate?: number };

const STATUS_LABEL: Record<string, [string, string]> = {
  reserved: ["Reserved", "Забронирована"],
  active: ["Active", "Активна"],
  returned: ["Returned", "Возвращена"],
  completed: ["Completed", "Завершена"],
  cancelled: ["Cancelled", "Отменена"],
};

const STATUS_TONE: Record<string, BadgeTone> = {
  reserved: "warning",
  active: "success",
  returned: "info",
  completed: "neutral",
  cancelled: "neutral",
};

export default function RentalsList({
  rentals,
  tenantSlug,
  tenantId,
  actorId,
}: {
  rentals: RentalRow[];
  tenantSlug: string;
  tenantId: string;
  actorId?: string;
}) {
  const tr = useTr();
  const lang = useLang();
  const [showModal, setShowModal] = useState(false);
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [docRental, setDocRental] = useState<RentalRow | null>(null);
  const [paymentRental, setPaymentRental] = useState<RentalRow | null>(null);
  const [returnRental, setReturnRental] = useState<RentalRow | null>(null);
  const [rows, setRows] = useState<RentalRow[]>(rentals);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Server refresh delivered a new `rentals` prop — drop optimistic rows and
  // resync (render-time adjustment instead of a setState-in-effect).
  const [prevRentals, setPrevRentals] = useState(rentals);
  if (prevRentals !== rentals) {
    setPrevRentals(rentals);
    setRows(rentals);
  }

  useEffect(() => {
    if (showModal) {
      getRentVehicles(tenantId)
        .then((v) => {
          setVehicles(v as VehicleOption[]);
        })
        .catch((e) =>
          setError(e instanceof Error ? serverMessage(tr, e.message) : lang === "ru" ? "Не удалось загрузить машины." : "Failed to load vehicles.")
        );
    }
  }, [showModal, tenantId, lang]);

  async function handleStart(r: RentalRow) {
    setBusy(`start-${r.rental.id}`);
    setError(null);
    try {
      await startRental(tenantId, actorId, r.rental.id, tenantSlug);
      setRows((prev) =>
        prev.map((x) => (x.rental.id === r.rental.id ? { ...x, rental: { ...x.rental, status: "active" } } : x))
      );
    } catch (e) {
      setError(e instanceof Error ? serverMessage(tr, e.message) : tr("Start failed", "Не удалось выдать машину"));
    } finally {
      setBusy(null);
    }
  }

  function handleReturn(r: RentalRow) {
    setReturnRental(r);
  }

  async function handleComplete(r: RentalRow) {
    const balanceDue = Number(r.rental.balanceDue) || 0;
    const confirmMsg =
      balanceDue > 0
        ? tr(
            `This rental still owes ${balanceDue}. Completing will write off the outstanding balance. Continue?`,
            `По аренде остался долг ${balanceDue}. При завершении долг будет списан. Продолжить?`,
          )
        : tr("Complete this rental?", "Завершить аренду?");
    if (!confirm(confirmMsg)) return;
    setBusy(`complete-${r.rental.id}`);
    setError(null);
    try {
      await completeRental(tenantId, actorId, r.rental.id, tenantSlug, balanceDue > 0);
      setRows((prev) =>
        prev.map((x) =>
          x.rental.id === r.rental.id
            ? { ...x, rental: { ...x.rental, status: "completed", balanceDue: 0 } }
            : x
        )
      );
    } catch (e) {
      setError(e instanceof Error ? serverMessage(tr, e.message) : tr("Complete failed", "Не удалось завершить аренду"));
    } finally {
      setBusy(null);
    }
  }

  async function handleCancel(r: RentalRow) {
    if (!confirm(tr("Cancel this rental?", "Отменить аренду?"))) return;
    setBusy(`cancel-${r.rental.id}`);
    setError(null);
    try {
      await cancelRental(tenantId, actorId, r.rental.id, tenantSlug);
      setRows((prev) =>
        prev.map((x) => (x.rental.id === r.rental.id ? { ...x, rental: { ...x.rental, status: "cancelled" } } : x))
      );
    } catch (e) {
      setError(e instanceof Error ? serverMessage(tr, e.message) : tr("Cancel failed", "Не удалось отменить аренду"));
    } finally {
      setBusy(null);
    }
  }

  const ICON_BTN = "rounded-field p-1.5 transition-colors disabled:opacity-50";

  function ActionButtons({ r }: { r: RentalRow }) {
    const id = r.rental.id;
    if (r.rental.status === "reserved") {
      return (
        <div className="flex items-center gap-1">
          <button
            onClick={() => handleStart(r)}
            disabled={busy === `start-${id}`}
            className={cx(ICON_BTN, "text-success hover:bg-success-soft")}
            title={tr("Start rental", "Выдать машину")}
          >
            <Play className="h-4 w-4" />
          </button>
          <button
            onClick={() => handleCancel(r)}
            disabled={busy === `cancel-${id}`}
            className={cx(ICON_BTN, "text-ink-3 hover:bg-sunken hover:text-ink-2")}
            title={tr("Cancel", "Отмена")}
          >
            <XCircle className="h-4 w-4" />
          </button>
        </div>
      );
    }
    if (r.rental.status === "active") {
      return (
        <div className="flex items-center gap-1">
          {r.rental.balanceDue > 0 && (
            <button
              onClick={() => setPaymentRental(r)}
              className={cx(ICON_BTN, "text-success hover:bg-success-soft")}
              title={tr("Record payment", "Принять оплату")}
            >
              <Banknote className="h-4 w-4" />
            </button>
          )}
          <button
            onClick={() => handleReturn(r)}
            className={cx(ICON_BTN, "text-info hover:bg-info-soft")}
            title={tr("Process return", "Оформить возврат")}
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      );
    }
    if (r.rental.status === "returned") {
      return (
        <div className="flex items-center gap-1">
          {r.rental.balanceDue > 0 && (
            <button
              onClick={() => setPaymentRental(r)}
              className={cx(ICON_BTN, "text-success hover:bg-success-soft")}
              title={tr("Record payment", "Принять оплату")}
            >
              <Banknote className="h-4 w-4" />
            </button>
          )}
          <button
            onClick={() => handleComplete(r)}
            disabled={busy === `complete-${id}`}
            className={cx(ICON_BTN, "text-success hover:bg-success-soft")}
            title={tr("Complete", "Завершить")}
          >
            <CheckCircle2 className="h-4 w-4" />
          </button>
        </div>
      );
    }
    return null;
  }

  return (
    <div>
      <PageHeader
        title={tr("Rentals", "Аренды")}
        subtitle={tr(`${rows.length} rental${rows.length === 1 ? "" : "s"} on record`, `Всего аренд: ${rows.length}`)}
        icon={<KeyRound className="h-4.5 w-4.5" />}
        action={
          <Button onClick={() => setShowModal(true)}>
            <Plus className="h-4 w-4" /> {tr("Create rental", "Создать аренду")}
          </Button>
        }
      />

      {showModal && (
        <CreateRentalModal
          tenantId={tenantId}
          tenantSlug={tenantSlug}
          actorId={actorId}
          vehicles={vehicles}
          onClose={() => setShowModal(false)}
          onCreated={() => window.location.reload()}
        />
      )}

      {docRental && (
        <div className="mb-6">
          <DocumentPanel
            tenantId={tenantId}
            entityType="rental"
            entityId={docRental.rental.id}
            entityLabel={`${tr("Rental", "Аренда")} — ${docRental.customerName}`}
            onClose={() => setDocRental(null)}
          />
        </div>
      )}

      {paymentRental && (
        <RecordPaymentModal
          tenantId={tenantId}
          tenantSlug={tenantSlug}
          rentalId={paymentRental.rental.id}
          customerName={paymentRental.customerName}
          maxAmount={paymentRental.rental.balanceDue}
          onClose={() => setPaymentRental(null)}
          onRecorded={() => window.location.reload()}
        />
      )}

      {returnRental && (
        <ProcessReturnModal
          tenantId={tenantId}
          tenantSlug={tenantSlug}
          actorId={actorId}
          rental={{
            id: returnRental.rental.id,
            returnDate: returnRental.rental.returnDate,
            dailyRate: returnRental.rental.dailyRate,
            totalDays: returnRental.rental.totalDays,
            balanceDue: returnRental.rental.balanceDue,
            dailyMileageLimitKm: returnRental.rental.dailyMileageLimitKm,
            startOdometer: returnRental.rental.startOdometer,
          }}
          onClose={() => setReturnRental(null)}
          onReturned={() => window.location.reload()}
        />
      )}

      {error && (
        <div className="mb-4 rounded-field border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon={<KeyRound className="h-5 w-5" />}
          title={tr("No rentals yet", "Аренд пока нет")}
          description={tr("Create your first rental to get started.", "Создайте первую аренду.")}
          action={
            <Button onClick={() => setShowModal(true)}>
              <Plus className="h-4 w-4" /> {tr("Create rental", "Создать аренду")}
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <CardHeader title={tr("Rental history", "Все аренды")} count={rows.length} />
          <Table>
            <thead>
              <tr>
                <TH>{tr("Customer", "Клиент")}</TH>
                <TH>{tr("Vehicle", "Машина")}</TH>
                <TH>{tr("Period", "Срок")}</TH>
                <TH className="text-right">{tr("Rate", "Цена за день")}</TH>
                <TH className="text-right">{tr("Total", "Итого")}</TH>
                <TH className="text-right">{tr("Balance", "Долг")}</TH>
                <TH>{tr("Status", "Статус")}</TH>
                <TH>{tr("Actions", "Действия")}</TH>
                <TH>{tr("Docs", "Документы")}</TH>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.rental.id} className="transition-colors hover:bg-sunken/50">
                  <TD className="font-medium text-ink">
                    <Link
                      href={`/${tenantSlug}/rentals/${r.rental.id}`}
                      className="hover:text-brand-700 hover:underline"
                    >
                      {r.customerName ?? "—"}
                    </Link>
                  </TD>
                  <TD>
                    <span className="font-medium text-ink">{r.vehiclePlate ?? "—"}</span>
                    <div className="text-[11px] text-ink-3">
                      {r.vehicleMake} {r.vehicleModel}
                    </div>
                  </TD>
                  <TD className="whitespace-nowrap tnum">
                    {formatDate(r.rental.startDate)}
                    <span className="text-ink-3"> → </span>
                    {formatDate(r.rental.returnDate)}
                    <div className="text-[11px] text-ink-3">{tr(`${r.rental.totalDays} days`, `${r.rental.totalDays} дн.`)}</div>
                  </TD>
                  <TD className="whitespace-nowrap text-right tnum">{formatCurrency(r.rental.dailyRate)}</TD>
                  <TD className="whitespace-nowrap text-right font-medium text-ink tnum">
                    {formatCurrency(r.rental.total)}
                  </TD>
                  <TD className="whitespace-nowrap text-right tnum">
                    {r.rental.balanceDue > 0 ? (
                      <span className="font-medium text-danger">{formatCurrency(r.rental.balanceDue)}</span>
                    ) : (
                      <span className="text-success">{tr("Paid", "Оплачено")}</span>
                    )}
                  </TD>
                  <TD>
                    <Badge tone={STATUS_TONE[r.rental.status] ?? "neutral"}>
                      <span className={r.rental.status === "cancelled" ? "line-through" : undefined}>
                        {STATUS_LABEL[r.rental.status] ? tr(...STATUS_LABEL[r.rental.status]) : r.rental.status}
                      </span>
                    </Badge>
                    <div className="mt-1"><TarsStateBadge status={r.rental.status} tarsDocumentNumber={r.rental.tarsDocumentNumber} tarsStatus={r.rental.tarsStatus} /></div>
                  </TD>
                  <TD>
                    <ActionButtons r={r} />
                  </TD>
                  <TD>
                    <button
                      onClick={() => setDocRental(r)}
                      className={cx(
                        ICON_BTN,
                        docRental?.rental.id === r.rental.id
                          ? "bg-brand-50 text-brand-700"
                          : "text-ink-3 hover:bg-sunken hover:text-ink-2"
                      )}
                      aria-label={tr("Documents", "Документы")}
                      title={tr("Documents", "Документы")}
                    >
                      <Paperclip className="h-4 w-4" />
                    </button>
                  </TD>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}
