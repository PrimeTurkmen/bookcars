import "server-only";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { auditEvent, deal, document, payment, rental, rentalActualRenter, rentalCharge, vehicle } from "@/platform/db/schema";
import { withDrizzleTenant } from "@/platform/tenancy/rls";
import { responsibleCustomerId } from "@/modules/rental-charges/actual-renter";
import { planTarsCrossReference, vehicleStatusFromRentals } from "./tars-cross-reference-rules";

export interface CrossReferenceResult {
  merged: string[];
  ambiguousVehicles: string[];
  vehicleStatusFixed: string[];
}

/**
 * Bring the CRM in line with TARS, the legal record. Idempotent; commit=false only reports.
 *  1. A CRM-only open rental on a car that has an ACTIVE TARS contract is folded into that
 *     contract: money, payments, charges, documents and the lead card move over; a customer
 *     who is not the TARS holder becomes the actual renter from their own start date.
 *  2. A car's on_rent / available status follows its active rentals.
 */
export async function crossReferenceTarsRentals(home: string, commit: boolean): Promise<CrossReferenceResult> {
  return withDrizzleTenant(home, async (tx) => {
    const open = await tx.select({
      id: rental.id,
      vehicleId: rental.vehicleId,
      customerId: rental.customerId,
      status: rental.status,
      tarsDocumentNumber: rental.tarsDocumentNumber,
      tarsStatus: rental.tarsStatus,
      startDate: rental.startDate,
    }).from(rental).where(inArray(rental.status, ["active", "reserved"]));
    const plan = planTarsCrossReference(open);
    const merged: string[] = [];

    for (const merge of plan.merges) {
      const [keep] = await tx.select().from(rental).where(eq(rental.id, merge.keepId)).for("update").limit(1);
      const [crm] = await tx.select().from(rental).where(eq(rental.id, merge.mergeId)).for("update").limit(1);
      if (!keep || !crm) continue;
      merged.push(`${keep.tarsDocumentNumber} ← CRM rental ${crm.id}`);
      if (!commit) continue;

      await tx.update(payment).set({ rentalId: keep.id }).where(eq(payment.rentalId, crm.id));
      await tx.update(rentalCharge).set({ rentalId: keep.id, updatedAt: new Date() }).where(eq(rentalCharge.rentalId, crm.id));
      await tx.update(document).set({ entityId: keep.id }).where(and(eq(document.entityType, "rental"), eq(document.entityId, crm.id)));

      // The TARS import carries no money; the CRM booking does. The later return date is the
      // one the customer was really given, and extension_confirmed keeps the next sync from
      // resetting it to the original TARS expected return.
      const priced = Number(keep.total) > 0;
      const laterReturn = crm.returnDate && keep.returnDate && crm.returnDate > keep.returnDate;
      // A CRM card that came from a real lead moves to the TARS contract and replaces its
      // auto-created placeholder; a placeholder CRM card just closes with the merged booking.
      const [crmDeal] = crm.dealId ? await tx.select({ leadId: deal.leadId }).from(deal).where(eq(deal.id, crm.dealId)).limit(1) : [];
      const moveDealId = crm.dealId && crmDeal?.leadId ? crm.dealId : null;
      const placeholderDealId = moveDealId && keep.dealId && keep.dealId !== moveDealId ? keep.dealId : null;
      await tx.update(rental).set({ ...(moveDealId ? { dealId: null } : {}), status: "cancelled", updatedAt: new Date() }).where(eq(rental.id, crm.id));
      await tx.update(rental).set({
        ...(priced ? {} : { dailyRate: crm.dailyRate, total: crm.total, balanceDue: crm.balanceDue, deposit: crm.deposit, depositStatus: crm.depositStatus }),
        ...(laterReturn ? { returnDate: crm.returnDate, totalDays: Math.max(1, Math.round((crm.returnDate!.getTime() - keep.startDate.getTime()) / 86_400_000)), extensionStatus: keep.extensionStatus === "long_term" ? "long_term" : "extension_confirmed" } : {}),
        ...(moveDealId ? { dealId: moveDealId } : {}),
        ...(crm.leadId && !keep.leadId ? { leadId: crm.leadId } : {}),
        updatedAt: new Date(),
      }).where(eq(rental.id, keep.id));
      if (placeholderDealId) {
        await tx.delete(deal).where(and(eq(deal.id, placeholderDealId), isNull(deal.leadId), sql`${deal.ref} like 'TARS %'`));
      }

      if (merge.actualRenter) {
        const periods = await tx.select({ customerId: rentalActualRenter.customerId, startAt: rentalActualRenter.startAt, endAt: rentalActualRenter.endAt })
          .from(rentalActualRenter).where(eq(rentalActualRenter.rentalId, keep.id));
        const startAt = crm.startDate > keep.startDate ? crm.startDate : keep.startDate;
        if (!periods.some((period) => period.endAt == null || period.endAt > startAt)) {
          await tx.insert(rentalActualRenter).values({ tenantId: home, rentalId: keep.id, customerId: crm.customerId, startAt, endAt: null, note: `From CRM booking merged into TARS contract ${keep.tarsDocumentNumber}` });
          periods.push({ customerId: crm.customerId, startAt, endAt: null });
        }
        const charges = await tx.select({ id: rentalCharge.id, customerId: rentalCharge.customerId, occurredAt: rentalCharge.occurredAt })
          .from(rentalCharge).where(and(eq(rentalCharge.rentalId, keep.id), sql`${rentalCharge.status} not in ('paid', 'void')`));
        for (const charge of charges) {
          const responsible = responsibleCustomerId(keep.customerId, periods, charge.occurredAt);
          if (responsible !== charge.customerId) await tx.update(rentalCharge).set({ customerId: responsible, updatedAt: new Date() }).where(eq(rentalCharge.id, charge.id));
        }
      }
      await tx.insert(auditEvent).values({
        tenantId: home,
        action: "rental.tars.cross_referenced",
        entityType: "rental",
        entityId: keep.id,
        intent: `CRM rental ${crm.id} merged into TARS contract ${keep.tarsDocumentNumber} (TARS is the legal record); payments, charges and documents moved${merge.actualRenter ? "; CRM customer recorded as actual renter" : ""}`,
      });
    }

    const vehicles = await tx.select({ id: vehicle.id, plate: vehicle.plate, status: vehicle.status }).from(vehicle);
    const active = new Set((await tx.select({ vehicleId: rental.vehicleId }).from(rental).where(eq(rental.status, "active"))).map((row) => row.vehicleId));
    const vehicleStatusFixed: string[] = [];
    for (const car of vehicles) {
      const next = vehicleStatusFromRentals(car.status, active.has(car.id));
      if (!next) continue;
      vehicleStatusFixed.push(`${car.plate}: ${car.status} → ${next}`);
      if (commit) await tx.update(vehicle).set({ status: next, updatedAt: new Date() }).where(eq(vehicle.id, car.id));
    }
    const plates = new Map(vehicles.map((car) => [car.id, car.plate]));
    return { merged, ambiguousVehicles: plan.ambiguous.map((id) => plates.get(id) ?? id), vehicleStatusFixed };
  });
}
