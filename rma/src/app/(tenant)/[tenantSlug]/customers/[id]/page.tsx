import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/platform/auth";
import { getTenantBySlug } from "@/platform/auth/tenant";
import { getCustomerDetail } from "@/modules/crm/customer-queries";
import { getCustomerThread, getCustomerReplyContext } from "@/modules/crm/chat-queries";
import { ChatThread } from "@/components/crm/ChatThread";
import {
  Card,
  CardHeader,
  Badge,
  Table,
  TH,
  TD,
  type BadgeTone,
} from "@/components/ui";
import { CustomerActions } from "@/components/crm/CustomerActions";
import { BackLink } from "@/components/ui/BackLink";
import { recordHref, safeReturnHref } from "@/lib/return-navigation";
import { DocumentPanel } from "@/components/documents/DocumentPanel";
import { BookingProposalPanel } from "@/components/crm/BookingProposalPanel";
import { getServerTr } from "@/platform/i18n/lang";

const money = (n: number | null | undefined) => `${(n ?? 0).toLocaleString()} AED`;

const STATUS_RU: Record<string, string> = {
  reserved: "бронь",
  active: "активна",
  returned: "возвращена",
  completed: "завершена",
  cancelled: "отменена",
  draft: "черновик",
  defaulted: "просрочка",
};

const STATUS_TONE: Record<string, BadgeTone> = {
  reserved: "warning",
  active: "success",
  returned: "info",
  completed: "neutral",
  cancelled: "neutral",
  draft: "neutral",
  defaulted: "danger",
};

export default async function CustomerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string; id: string }>;
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const tr = await getServerTr();
  const { tenantSlug, id } = await params;
  const { returnTo } = await searchParams;
  const profileHref = recordHref(`/${tenantSlug}/customers/${id}`, safeReturnHref(returnTo ?? null, `/${tenantSlug}/customers`));
  const t = await getTenantBySlug(tenantSlug);
  if (!t) notFound();

  const data = await getCustomerDetail(t.id, id);
  if (!data) notFound();
  const { customer: c, rentals, leases } = data;

  // Thread + composer eligibility both read here (server), same pattern as
  // the lead detail page — see crm/leads/[leadId]/page.tsx.
  const [thread, replyContext] = await Promise.all([
    getCustomerThread(t.id, id),
    getCustomerReplyContext(t.id, id),
  ]);

  return (
    <main className="p-6">
      <BackLink href={`/${tenantSlug}/customers`}>{tr("Back to customers", "К списку клиентов")}</BackLink>

      <Card className="mt-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold tracking-tight text-ink">{c.name}</h1>
          <CustomerActions tenantId={t.id} customer={{
            id: c.id, name: c.name, phone: c.phone, email: c.email, division: c.division, source: c.source, notes: c.notes,
            dateOfBirth: c.dateOfBirth, nationality: c.nationality, emiratesId: c.emiratesId, emiratesIdExpiry: c.emiratesIdExpiry,
            passportNumber: c.passportNumber, driverLicenseNumber: c.driverLicenseNumber, driverLicenseExpiry: c.driverLicenseExpiry,
          }} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-x-8 gap-y-3 text-sm sm:grid-cols-3">
          <Field label={tr("Phone", "Телефон")} value={c.phone ? <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="hover:underline">{c.phone}</a> : "—"} />
          <Field label="Email" value={c.email ? <a href={`mailto:${c.email}`} className="hover:underline">{c.email}</a> : "—"} />
          <Field label={tr("Division", "Направление")} value={c.division === "rent" ? tr("rent", "аренда") : c.division === "lease" ? tr("lease", "лизинг") : c.division} />
          <Field label={tr("Source", "Источник")} value={c.source === "walk_in" ? tr("walk_in", "пришёл в офис") : c.source ?? "—"} />
          <Field label={tr("Notes", "Заметки")} value={c.notes ?? "—"} />
          <Field label="Emirates ID" value={c.emiratesId ?? "—"} />
          <Field label={tr("Passport", "Паспорт")} value={c.passportNumber ?? "—"} />
          <Field label={tr("Driving licence", "Водительские права")} value={c.driverLicenseNumber ?? "—"} />
          <Field label={tr("Licence expiry", "Права — срок действия")} value={c.driverLicenseExpiry ?? "—"} />
          <Field label={tr("Nationality", "Гражданство")} value={c.nationality ?? "—"} />
          <Field label={tr("Documents reviewed", "Документы проверены")} value={c.documentsReviewedAt ? new Date(c.documentsReviewedAt).toLocaleString() : tr("Pending review", "Ждут проверки")} />
        </div>
      </Card>

      {t.modules.includes("rentals") && (
        <Card className="mt-6 p-5">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-2">{tr("Next step · book a car", "Следующий шаг · бронь машины")}</h2>
          <BookingProposalPanel tenantId={t.id} tenantSlug={tenantSlug} actorId={session.user.id} customerId={id} customerName={c.name} documentsReviewed={Boolean(c.documentsReviewedAt)} />
        </Card>
      )}

      <div className="mt-6">
        <DocumentPanel tenantId={t.id} entityType="customer" entityId={id} entityLabel={c.name} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_380px]">
        <div>
          <Card className="overflow-hidden">
            <CardHeader title={tr("Rental contracts", "Аренды")} count={rentals.length} />
            {rentals.length === 0 ? (
              <p className="p-4 text-sm text-ink-3">{tr("No rental contracts.", "Аренд нет.")}</p>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <TH>{tr("Vehicle", "Машина")}</TH>
                    <TH>{tr("Dates", "Даты")}</TH>
                    <TH>{tr("Status", "Статус")}</TH>
                    <TH className="text-right">{tr("Balance", "Долг")}</TH>
                  </tr>
                </thead>
                <tbody>
                  {rentals.map((r) => (
                    <tr key={r.rental.id} className="transition-colors hover:bg-sunken/50">
                      <TD className="font-medium text-ink">
                        <Link
                          href={recordHref(`/${tenantSlug}/rentals/${r.rental.id}`, profileHref)}
                          className="hover:text-brand-700 hover:underline"
                        >
                          {r.vehicleMake} {r.vehicleModel} · {r.vehiclePlate}
                        </Link>
                      </TD>
                      <TD className="whitespace-nowrap tnum">
                        {new Date(r.rental.startDate).toLocaleDateString()}
                        <span className="text-ink-3"> → </span>
                        {new Date(r.rental.returnDate).toLocaleDateString()}
                      </TD>
                      <TD>
                        <Badge tone={STATUS_TONE[r.rental.status] ?? "neutral"}>{tr(r.rental.status, STATUS_RU[r.rental.status] ?? r.rental.status)}</Badge>
                      </TD>
                      <TD
                        className={`whitespace-nowrap text-right font-medium tnum ${r.rental.balanceDue > 0 ? "text-danger" : "text-success"}`}
                      >
                        {money(r.rental.balanceDue)}
                      </TD>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          <Card className="mt-6 overflow-hidden">
            <CardHeader title={tr("Lease contracts", "Договоры лизинга")} count={leases.length} />
            {leases.length === 0 ? (
              <p className="p-4 text-sm text-ink-3">{tr("No lease contracts.", "Договоров лизинга нет.")}</p>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <TH>{tr("Vehicle", "Машина")}</TH>
                    <TH>{tr("Ref", "Номер")}</TH>
                    <TH>{tr("Status", "Статус")}</TH>
                    <TH className="text-right">{tr("Balance", "Долг")}</TH>
                  </tr>
                </thead>
                <tbody>
                  {leases.map((l) => (
                    <tr key={l.lease.id} className="transition-colors hover:bg-sunken/50">
                      <TD className="font-medium text-ink">
                        <Link
                          href={recordHref(`/${tenantSlug}/leases/${l.lease.id}`, profileHref)}
                          className="hover:text-brand-700 hover:underline"
                        >
                          {l.vehicleMake} {l.vehicleModel} · {l.vehiclePlate}
                        </Link>
                      </TD>
                      <TD>{l.lease.contractRef}</TD>
                      <TD>
                        <Badge tone={STATUS_TONE[l.lease.status] ?? "neutral"}>{tr(l.lease.status, STATUS_RU[l.lease.status] ?? l.lease.status)}</Badge>
                      </TD>
                      <TD
                        className={`whitespace-nowrap text-right font-medium tnum ${l.lease.balanceDue > 0 ? "text-danger" : "text-success"}`}
                      >
                        {money(l.lease.balanceDue)}
                      </TD>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>

        <ChatThread
          entityType="customer"
          tenantSlug={tenantSlug}
          tenantId={t.id}
          entityId={id}
          initialThread={thread}
          initialReplyContext={replyContext}
        />
      </div>
    </main>
  );
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">{label}</div>
      <div className="mt-0.5 whitespace-pre-wrap break-words text-sm text-ink">{value}</div>
    </div>
  );
}
