import "server-only";
import { eq } from "drizzle-orm";
import { deal, rental } from "@/platform/db/schema";
import { withDrizzleTenant } from "@/platform/tenancy/rls";
import { dealCardForRental, rentalDealRef } from "./deal-card-rules";

/**
 * Keep one Rent-board card per rental. Creates the card for rentals that have none
 * (TARS imports) and moves an existing card to the column the rental state implies.
 * Idempotent; with commit=false it only counts.
 */
export async function reconcileRentalDealCards(home: string, commit: boolean): Promise<{ rentals: number; created: number; moved: number }> {
  return withDrizzleTenant(home, async (tx) => {
    const rows = await tx.select({
      id: rental.id,
      status: rental.status,
      tarsDocumentNumber: rental.tarsDocumentNumber,
      dealId: rental.dealId,
      leadId: rental.leadId,
      customerId: rental.customerId,
      vehicleId: rental.vehicleId,
      total: rental.total,
      updatedAt: rental.updatedAt,
      dealStage: deal.stage,
      dealStatus: deal.status,
    }).from(rental).leftJoin(deal, eq(deal.id, rental.dealId));
    let created = 0;
    let moved = 0;
    for (const row of rows) {
      const target = dealCardForRental(row);
      if (!row.dealId) {
        created++;
        if (!commit) continue;
        const inserted = await tx.insert(deal).values({
          tenantId: home,
          leadId: row.leadId,
          customerId: row.customerId,
          vehicleId: row.vehicleId,
          ref: rentalDealRef(row),
          type: "rent",
          stage: target.stage,
          status: target.status,
          value: row.total,
          lastActivityAt: row.updatedAt,
        }).returning({ id: deal.id });
        const saved = Array.isArray(inserted) ? inserted[0] : inserted;
        if (!saved) throw new Error(`Deal card for rental ${row.id} could not be created`);
        await tx.update(rental).set({ dealId: saved.id }).where(eq(rental.id, row.id));
        continue;
      }
      if (row.dealStage === target.stage && row.dealStatus === target.status) continue;
      // A deal a manager already closed as lost stays lost; everything else follows the rental.
      if (row.dealStage === "closed" && row.dealStatus === "lost" && target.stage !== "closed") continue;
      moved++;
      if (!commit) continue;
      await tx.update(deal).set({ stage: target.stage, status: target.status, lastActivityAt: row.updatedAt, updatedAt: new Date() }).where(eq(deal.id, row.dealId));
    }
    return { rentals: rows.length, created, moved };
  });
}
