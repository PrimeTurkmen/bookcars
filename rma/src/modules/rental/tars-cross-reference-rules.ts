/**
 * TARS is the legal record of who holds which car (owner decision 2026-11-30). A rental that
 * exists only in the CRM while TARS has an ACTIVE contract on the same car is the same hire:
 * the TARS contract is the rental, the CRM-only row carries the money and the real driver.
 */
export interface OpenRentalRow {
  id: string;
  vehicleId: string;
  customerId: string;
  status: string;
  tarsDocumentNumber: string | null;
  tarsStatus: string | null;
  startDate: Date;
}

export interface CrossReferenceMerge {
  /** The TARS contract that stays. */
  keepId: string;
  /** The CRM-only rental folded into it. */
  mergeId: string;
  /** True when the CRM customer is not the TARS contract holder: they become the actual renter. */
  actualRenter: boolean;
}

export function planTarsCrossReference(rows: OpenRentalRow[]): { merges: CrossReferenceMerge[]; ambiguous: string[] } {
  const merges: CrossReferenceMerge[] = [];
  const ambiguous: string[] = [];
  const byVehicle = new Map<string, OpenRentalRow[]>();
  for (const row of rows) {
    if (row.status !== "active" && row.status !== "reserved") continue;
    byVehicle.set(row.vehicleId, [...(byVehicle.get(row.vehicleId) ?? []), row]);
  }
  for (const [vehicleId, list] of byVehicle) {
    const tars = list.filter((row) => row.tarsDocumentNumber && row.tarsStatus === "ACTIVE");
    const crmOnly = list.filter((row) => !row.tarsDocumentNumber);
    if (crmOnly.length === 0 || tars.length === 0) continue;
    // More than one candidate on either side cannot be paired without a person deciding.
    if (tars.length > 1 || crmOnly.length > 1) {
      ambiguous.push(vehicleId);
      continue;
    }
    merges.push({ keepId: tars[0].id, mergeId: crmOnly[0].id, actualRenter: crmOnly[0].customerId !== tars[0].customerId });
  }
  return { merges, ambiguous };
}

/** A car is on rent exactly when it has an active rental; sold / in-service cars are left alone. */
export function vehicleStatusFromRentals(current: string, hasActiveRental: boolean): string | null {
  if (current === "on_rent" && !hasActiveRental) return "available";
  if (current === "available" && hasActiveRental) return "on_rent";
  return null;
}
