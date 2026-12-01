"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireAuth } from "@/platform/auth/authorization";
import { auditEvent, rental, rentalSignature } from "@/platform/db/schema";
import { assertNotPreviewMode } from "@/platform/tenancy/guard";
import { withDrizzleTenant } from "@/platform/tenancy/rls";
import { canManageRentalsForTenant } from "@/modules/rental/policies";
import { requireFleetHomeTenantId } from "@/modules/fleet/fleet-home";

/** Odometer and fuel at handover: printed on the contract and sent to TARS, so they are fixed once the contract exists. */
export async function setContractStartReadings(tenantId: string, tenantSlug: string, rentalId: string, input: { odometer: number; fuelPercent: number }) {
  await canManageRentalsForTenant(tenantId);
  await assertNotPreviewMode(tenantId);
  const actorId = await requireAuth();
  if (!Number.isInteger(input.odometer) || input.odometer < 0 || input.odometer > 999_999) throw new Error("Enter the odometer reading in whole kilometres");
  if (!Number.isInteger(input.fuelPercent) || input.fuelPercent < 0 || input.fuelPercent > 100) throw new Error("Fuel level must be between 0 and 100 %");
  const home = await requireFleetHomeTenantId();
  await withDrizzleTenant(home, async (tx) => {
    const rows = await tx.update(rental).set({ startOdometer: input.odometer, startFuelLevel: input.fuelPercent, updatedAt: new Date() })
      .where(and(eq(rental.id, rentalId), isNull(rental.contractUrl), isNull(rental.tarsDocumentNumber))).returning({ id: rental.id });
    if (!(Array.isArray(rows) ? rows[0] : rows)) throw new Error("The contract already exists for this rental; its start readings can no longer be changed here");
    await tx.insert(auditEvent).values({
      tenantId: home, actorId, action: "rental.handover.readings_set", entityType: "rental", entityId: rentalId,
      intent: `Contract start readings set: odometer ${input.odometer} km, fuel ${input.fuelPercent}%`,
    });
  });
  revalidatePath(`/${tenantSlug}/rentals/${rentalId}`);
}

/**
 * Throw away an UNSIGNED contract so it can be created again from corrected data
 * (a wrong rate, a fixed name, a new layout). Any signing link for it stops working.
 * A signed contract or one already in TARS is never touched.
 */
export async function discardUnsignedContract(tenantId: string, tenantSlug: string, rentalId: string) {
  await canManageRentalsForTenant(tenantId);
  await assertNotPreviewMode(tenantId);
  const actorId = await requireAuth();
  const home = await requireFleetHomeTenantId();
  await withDrizzleTenant(home, async (tx) => {
    const rows = await tx.update(rental).set({ contractUrl: null, onboardingStage: "ocr_review", updatedAt: new Date() })
      .where(and(eq(rental.id, rentalId), isNull(rental.taqeeqSignedAt), isNull(rental.tarsDocumentNumber))).returning({ id: rental.id });
    if (!(Array.isArray(rows) ? rows[0] : rows)) throw new Error("This contract is already signed or registered in TARS and cannot be recreated");
    await tx.update(rentalSignature).set({ status: "cancelled" }).where(and(eq(rentalSignature.rentalId, rentalId), eq(rentalSignature.status, "pending")));
    await tx.insert(auditEvent).values({
      tenantId: home, actorId, action: "rental.contract.discarded", entityType: "rental", entityId: rentalId,
      intent: "Discarded the unsigned contract so it can be created again; pending signing links were cancelled",
    });
  });
  revalidatePath(`/${tenantSlug}/rentals/${rentalId}`);
}
