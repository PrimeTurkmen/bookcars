"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Input, Label, Select } from "@/components/ui";
import { CreateRentalModal } from "@/components/modals/CreateRentalModal";
import { getBookingProposal } from "@/modules/rental/booking-proposal-actions";
import { getRentVehicles } from "@/modules/rental/queries";
import { useTr } from "@/platform/i18n/client";
import { localizeKnown } from "./known-messages";

type Proposal = Awaited<ReturnType<typeof getBookingProposal>>;
type Vehicle = { id: string; make: string; model: string; plate: string };

/**
 * Step 2 of the WhatsApp flow: after the documents are confirmed, show what the customer
 * asked for in the chat (car, dates, price), with every fleet car available as an
 * alternative, and open the normal New-booking form already filled in. The manager confirms; nothing is booked here.
 */
export function BookingProposalPanel({ tenantId, tenantSlug, actorId, customerId, customerName, documentsReviewed }: {
  tenantId: string;
  tenantSlug: string;
  actorId: string | undefined;
  customerId: string;
  customerName: string;
  documentsReviewed: boolean;
}) {
  const router = useRouter();
  const tr = useTr();
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [vehicleId, setVehicleId] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getBookingProposal(tenantId, customerId), getRentVehicles(tenantId)])
      .then(([p, fleet]) => {
        if (cancelled) return;
        setProposal(p);
        setVehicles(fleet);
        setVehicleId(p.candidates.find((c) => c.available)?.id ?? "");
        setStart(p.facts.startDate ?? "");
        setEnd(p.facts.endDate ?? "");
      })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : ""); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [tenantId, customerId]);

  const facts = proposal?.facts;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={documentsReviewed ? "success" : "warning"}>{documentsReviewed ? tr("1 · Documents confirmed", "1 · Документы подтверждены") : tr("1 · Confirm the documents below first", "1 · Сначала подтвердите документы ниже")}</Badge>
        <Badge tone="brand">{tr("2 · Car and dates", "2 · Машина и даты")}</Badge>
        <Badge tone="neutral">{tr("3 · Contract and signature", "3 · Договор и подпись")}</Badge>
        <Badge tone="neutral">4 · TARS</Badge>
      </div>
      {loading && <p className="text-sm text-ink-3">{tr("Reading the WhatsApp chat…", "Читаем переписку в WhatsApp…")}</p>}
      {error !== null && <p role="alert" className="rounded-field bg-danger-soft px-3 py-2 text-sm text-danger">{error ? localizeKnown(tr, error) : tr("Could not read the chat", "Не удалось прочитать переписку")}</p>}
      {proposal && facts && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={proposal.eligibility.returningClient ? "brand" : "neutral"}>{proposal.eligibility.returningClient ? tr("Returning client", "Постоянный клиент") : tr("New client", "Новый клиент")}</Badge>
            <Badge tone={proposal.eligibility.canRent ? "success" : "danger"}>{proposal.eligibility.canRent ? tr("Can rent", "Можно сдавать") : tr("Cannot rent", "Нельзя сдавать")}</Badge>
          </div>
          {proposal.eligibility.reasons.length > 0 && <p role="alert" className="rounded-field bg-danger-soft px-3 py-2 text-sm text-danger">{proposal.eligibility.reasons.map((reason) => localizeKnown(tr, reason)).join(" ")}</p>}
          <p className="text-sm text-ink-2">
            {tr(`From ${proposal.messagesRead} WhatsApp message${proposal.messagesRead === 1 ? "" : "s"}:`, `Из переписки в WhatsApp (сообщений: ${proposal.messagesRead}):`)}{" "}
            <span className="font-medium text-ink">{facts.car ?? tr("no car named", "машина не названа")}</span>
            {facts.startDate && <> · {tr("from", "с")} <span className="font-medium text-ink tnum">{facts.startDate}</span></>}
            {facts.endDate && <> {tr("to", "по")} <span className="font-medium text-ink tnum">{facts.endDate}</span></>}
            {facts.days && <> · {tr(`${facts.days} day${facts.days === 1 ? "" : "s"}`, `дней: ${facts.days}`)}</>}
            {facts.dailyRateAed ? <> · {tr(`agreed ${facts.dailyRateAed} AED/day`, `договорились на ${facts.dailyRateAed} AED в день`)}</> : facts.totalAed ? <> · {tr(`agreed ${facts.totalAed} AED total`, `договорились на ${facts.totalAed} AED всего`)}</> : <> · {tr("no price agreed in the chat", "цена в переписке не согласована")}</>}
          </p>
          {proposal.note && <p className="rounded-field bg-warn-soft px-3 py-2 text-sm text-warn">{localizeKnown(tr, proposal.note)}</p>}
          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <Label htmlFor="proposal-vehicle">{tr("Car", "Машина")}</Label>
              <Select id="proposal-vehicle" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="w-full">
                <option value="">{tr("Choose in the booking form…", "Выбрать в форме брони…")}</option>
                {vehicles.map((v) => {
                  const availability = proposal.availability.find((c) => c.id === v.id);
                  return (
                    <option key={v.id} value={v.id} disabled={availability ? !availability.available : false}>
                      {v.plate} · {v.make} {v.model}{availability ? availability.available ? tr(" · free", " · свободна") : tr(` · booked${availability.busyUntil ? ` until ${availability.busyUntil}` : ""}`, ` · занята${availability.busyUntil ? availability.busyUntil === "long-term" ? " · долгосрочная аренда" : ` до ${availability.busyUntil}` : ""}`) : ""}
                    </option>
                  );
                })}
              </Select>
            </div>
            <div><Label htmlFor="proposal-start">{tr("From", "Дата начала")}</Label><Input id="proposal-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} className="w-full" /></div>
            <div><Label htmlFor="proposal-end">{tr("To", "Дата возврата")}</Label><Input id="proposal-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="w-full" /></div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" onClick={() => setOpen(true)} disabled={!proposal.eligibility.canRent}>{tr("Open booking with these details", "Открыть бронь с этими данными")}</Button>
            <span className="text-xs text-ink-3">{tr("Price and deposit are set from the tariff in the booking form; you can change them there.", "Цена и депозит подставятся из тарифа в форме брони. Там их можно изменить.")}</span>
          </div>
        </>
      )}
      {proposal && open && (
        <CreateRentalModal
          tenantId={tenantId}
          tenantSlug={tenantSlug}
          actorId={actorId}
          vehicles={vehicles}
          initialCustomerId={customerId}
          initialCustomerName={customerName}
          initialVehicleId={vehicleId || undefined}
          initialStartDate={start || undefined}
          initialReturnDate={end || undefined}
          initialBookingBasis={proposal.eligibility.returningClient ? "repeat_client" : "booked"}
          onClose={() => setOpen(false)}
          onCreated={(rentalId) => { if (rentalId) router.push(`/${tenantSlug}/rentals/${rentalId}`); else router.refresh(); }}
        />
      )}
    </div>
  );
}
