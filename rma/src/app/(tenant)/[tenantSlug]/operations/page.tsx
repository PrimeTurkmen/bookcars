import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Activity } from "lucide-react";
import { auth } from "@/platform/auth";
import { getTenantBySlug } from "@/platform/auth/tenant";
import { getOperationsBoard } from "@/modules/rental/operations-queries";
import { Badge, PageHeader } from "@/components/ui";
import { getServerTr } from "@/platform/i18n/lang";

export const dynamic = "force-dynamic";

type Tr = (en: string, ru: string) => string;
const extensionLabels = (tr: Tr): Record<string, string> => ({ not_sent: tr("Reminder not sent", "Напоминание не отправлено"), awaiting_response: tr("Awaiting reply", "Ждём ответа"), wants_extension: tr("Wants extension", "Хочет продлить"), returning: tr("Will return", "Вернёт машину"), extension_confirmed: tr("Extended", "Продлено") });
const vehicleStatusLabels = (tr: Tr): Record<string, string> => ({ available: tr("available", "свободна"), on_rent: tr("on rent", "в аренде"), reserved: tr("reserved", "забронирована"), in_service: tr("in service", "на обслуживании"), overdue: tr("overdue", "просрочена"), sold: tr("sold", "продана") });
const rentalStatusLabels = (tr: Tr): Record<string, string> => ({ reserved: tr("reserved", "бронь"), active: tr("active", "активна"), completed: tr("completed", "завершена"), returned: tr("returned", "возвращена"), cancelled: tr("cancelled", "отменена") });
const serviceStatusLabels = (tr: Tr): Record<string, string> => ({ ok: tr("ok", "в норме"), due_soon: tr("due soon", "скоро ТО"), due: tr("due", "пора на ТО"), unknown: tr("unknown", "нет данных") });

export default async function OperationsPage({ params }: { params: Promise<{ tenantSlug: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { tenantSlug } = await params;
  const tenant = await getTenantBySlug(tenantSlug);
  if (!tenant) notFound();
  if (!tenant.modules.includes("rentals")) redirect(`/${tenantSlug}`);
  const rows = await getOperationsBoard(tenant.id);
  const tr = await getServerTr();
  const EXTENSION = extensionLabels(tr);
  const VEHICLE_STATUS = vehicleStatusLabels(tr);
  const RENTAL_STATUS = rentalStatusLabels(tr);
  const SERVICE_STATUS = serviceStatusLabels(tr);
  const awaiting = rows.filter((row) => row.rental?.status === "active" && row.rental.returnReminderSentAt && !row.rental.customerResponseAt).length;

  return <main className="p-6"><PageHeader title={tr("Rental operations", "Контроль аренды")} subtitle={`${rows.filter((row) => row.rental?.status === "active").length} ${tr("active", "активных")} · ${awaiting} ${tr("returns awaiting a customer reply", "возвратов ждут ответа клиента")}`} icon={<Activity className="h-4.5 w-4.5" />} />
    <div className="overflow-x-auto rounded-card border border-line bg-surface shadow-card"><table className="w-full min-w-[1600px] text-sm"><thead><tr className="border-b border-line text-left text-xs text-ink-3"><th className="p-3">{tr("Vehicle", "Машина")}</th><th className="p-3">{tr("Customer / rental", "Клиент / аренда")}</th><th className="p-3">{tr("Return / extension", "Возврат / продление")}</th><th className="p-3">{tr("Mileage / allowance", "Пробег / лимит")}</th><th className="p-3">{tr("Charges / unpaid", "Начисления / не оплачено")}</th><th className="p-3">{tr("Total debt", "Общий долг")}</th><th className="p-3">{tr("Telematics / engine", "Телематика / двигатель")}</th><th className="p-3">{tr("Oil / filters", "Масло / фильтры")}</th></tr></thead><tbody>
      {rows.map((row) => {
        const overdue = row.overdue;
        return <tr key={row.vehicle.id} className="border-b border-line-soft align-top last:border-0">
          <td className="p-3"><Link href={`/${tenantSlug}/fleet/${row.vehicle.id}`} className="font-medium text-ink hover:underline">{row.vehicle.plate}</Link><div className="text-xs text-ink-3">{row.vehicle.make} {row.vehicle.model}</div><div className="mt-1 text-xs text-ink-3">{VEHICLE_STATUS[row.vehicle.status] ?? row.vehicle.status.replaceAll("_", " ")}</div></td>
          <td className="p-3">{row.rental ? <><Link href={`/${tenantSlug}/rentals/${row.rental.id}`} className="font-medium text-brand-700 hover:underline">{row.customerName}</Link><div className="text-xs text-ink-3">{new Date(row.rental.startDate).toLocaleDateString()} · {RENTAL_STATUS[row.rental.status] ?? row.rental.status}</div></> : <span className="text-ink-3">{tr("No current rental", "Сейчас не в аренде")}</span>}</td>
          <td className="p-3">{row.rental ? <><div className="tnum">{new Date(row.rental.returnDate).toLocaleString()}</div><div className="flex flex-wrap gap-1">{overdue && <Badge tone="danger">{tr("Overdue", "Просрочено")}</Badge>}<Badge tone={row.rental.extensionStatus === "wants_extension" ? "warning" : "neutral"}>{EXTENSION[row.rental.extensionStatus] ?? row.rental.extensionStatus}</Badge></div></> : "—"}</td>
          <td className="p-3 tnum">{row.mileage ? <><div>{row.mileage.drivenKm} / {row.mileage.allowedKm} {tr("km", "км")}</div><div className={row.mileage.excessKm > 0 ? "text-danger" : "text-success"}>{row.mileage.excessKm > 0 ? `${row.mileage.excessKm} ${tr("km over", "км сверх лимита")}` : `${row.mileage.remainingKm} ${tr("km left", "км осталось")}`}</div></> : <span className="text-ink-3">{row.rental ? tr("Start odometer needed", "Нужен пробег при выдаче") : "—"}</span>}</td>
          <td className="p-3 text-xs tnum"><div>{tr("Fines", "Штрафы")}: {row.charges.fines.count} · {row.charges.fines.unpaid} AED</div><div>Salik: {row.charges.salik.count} · {row.charges.salik.unpaid} AED</div><div className="mt-1 font-medium text-ink">{row.charges.outstanding} AED {tr("unpaid", "не оплачено")}</div></td>
          <td className={"p-3 font-semibold tnum " + (row.totalDebt > 0 ? "text-danger" : "text-success")}>{row.totalDebt} AED</td>
          <td className="p-3"><Badge tone={row.telemetry?.fresh ? "success" : "warning"}>{row.telemetry ? row.telemetry.fresh ? tr("Live ≤5 min", "На связи ≤5 мин") : tr("Stale", "Данные устарели") : tr("No live fix", "Нет связи")}</Badge>{row.telemetry && <div className="mt-1 text-xs text-ink-3 tnum">{new Date(row.telemetry.lastFixAt).toLocaleString()}<br />{row.telemetry.speed} {tr("km/h", "км/ч")} · {tr("ignition", "зажигание")} {row.telemetry.ignition ? tr("on", "вкл") : tr("off", "выкл")}</div>}<div className="mt-2"><Badge tone={row.vehicle.gpsBlocked ? "danger" : "neutral"}>{row.vehicle.gpsBlocked ? tr("Engine blocked", "Двигатель заблокирован") : tr("Not blocked", "Не заблокирован")}</Badge></div></td>
          <td className="p-3"><Badge tone={row.service.status === "due" ? "danger" : row.service.status === "due_soon" ? "warning" : "neutral"}>{SERVICE_STATUS[row.service.status] ?? row.service.status.replaceAll("_", " ")}</Badge><div className="mt-1 text-xs text-ink-3 tnum">{row.service.remainingKm == null ? tr("No baseline", "Нет данных о последнем ТО") : `${row.service.remainingKm} ${tr("km left", "км осталось")}`}</div><div className="mt-1 max-w-44 text-xs text-ink-3">{row.vehicle.lastServiceWork ?? tr("No oil/filter work recorded", "ТО не внесено")}{row.vehicle.lastServiceDate && ` · ${row.vehicle.lastServiceDate}`}</div></td>
        </tr>;
      })}
    </tbody></table></div>
  </main>;
}
