"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Input, Label, Select } from "@/components/ui";
import { CreateRentalModal } from "@/components/modals/CreateRentalModal";
import { getBookingProposal } from "@/modules/rental/booking-proposal-actions";
import { getRentVehicles } from "@/modules/rental/queries";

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
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "Could not read the chat"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [tenantId, customerId]);

  const facts = proposal?.facts;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={documentsReviewed ? "success" : "warning"}>{documentsReviewed ? "1 · Documents confirmed" : "1 · Confirm the documents below first"}</Badge>
        <Badge tone="brand">2 · Car and dates</Badge>
        <Badge tone="neutral">3 · Contract and signature</Badge>
        <Badge tone="neutral">4 · TARS</Badge>
      </div>
      {loading && <p className="text-sm text-ink-3">Reading the WhatsApp chat…</p>}
      {error && <p role="alert" className="rounded-field bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
      {proposal && facts && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={proposal.eligibility.returningClient ? "brand" : "neutral"}>{proposal.eligibility.returningClient ? "Returning client" : "New client"}</Badge>
            <Badge tone={proposal.eligibility.canRent ? "success" : "danger"}>{proposal.eligibility.canRent ? "Can rent" : "Cannot rent"}</Badge>
          </div>
          {proposal.eligibility.reasons.length > 0 && <p role="alert" className="rounded-field bg-danger-soft px-3 py-2 text-sm text-danger">{proposal.eligibility.reasons.join(" ")}</p>}
          <p className="text-sm text-ink-2">
            From {proposal.messagesRead} WhatsApp message{proposal.messagesRead === 1 ? "" : "s"}:{" "}
            <span className="font-medium text-ink">{facts.car ?? "no car named"}</span>
            {facts.startDate && <> · from <span className="font-medium text-ink tnum">{facts.startDate}</span></>}
            {facts.endDate && <> to <span className="font-medium text-ink tnum">{facts.endDate}</span></>}
            {facts.days && <> · {facts.days} day{facts.days === 1 ? "" : "s"}</>}
            {facts.dailyRateAed ? <> · agreed {facts.dailyRateAed} AED/day</> : facts.totalAed ? <> · agreed {facts.totalAed} AED total</> : <> · no price agreed in the chat</>}
          </p>
          {proposal.note && <p className="rounded-field bg-warn-soft px-3 py-2 text-sm text-warn">{proposal.note}</p>}
          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <Label htmlFor="proposal-vehicle">Car</Label>
              <Select id="proposal-vehicle" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="w-full">
                <option value="">Choose in the booking form…</option>
                {vehicles.map((v) => {
                  const availability = proposal.availability.find((c) => c.id === v.id);
                  return (
                    <option key={v.id} value={v.id} disabled={availability ? !availability.available : false}>
                      {v.plate} · {v.make} {v.model}{availability ? availability.available ? " · free" : ` · booked${availability.busyUntil ? ` until ${availability.busyUntil}` : ""}` : ""}
                    </option>
                  );
                })}
              </Select>
            </div>
            <div><Label htmlFor="proposal-start">From</Label><Input id="proposal-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} className="w-full" /></div>
            <div><Label htmlFor="proposal-end">To</Label><Input id="proposal-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="w-full" /></div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" onClick={() => setOpen(true)} disabled={!proposal.eligibility.canRent}>Open booking with these details</Button>
            <span className="text-xs text-ink-3">Price and deposit are set from the tariff in the booking form; you can change them there.</span>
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
