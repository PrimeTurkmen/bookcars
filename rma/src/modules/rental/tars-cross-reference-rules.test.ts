import { describe, expect, it } from "vitest";
import { planTarsCrossReference, vehicleStatusFromRentals, type OpenRentalRow } from "./tars-cross-reference-rules";
import { mapTarsReturn } from "@/platform/integrations/tars/sync";

const row = (over: Partial<OpenRentalRow>): OpenRentalRow => ({ id: "r", vehicleId: "car", customerId: "holder", status: "active", tarsDocumentNumber: null, tarsStatus: null, startDate: new Date("2026-11-17T00:00:00Z"), ...over });

describe("TARS is the legal record", () => {
  it("folds a CRM-only rental into the ACTIVE TARS contract on the same car", () => {
    const plan = planTarsCrossReference([
      row({ id: "tars", tarsDocumentNumber: "2026-1025-1", tarsStatus: "ACTIVE", customerId: "holder" }),
      row({ id: "crm", customerId: "driver" }),
      row({ id: "other", vehicleId: "car2", tarsDocumentNumber: "X-1", tarsStatus: "ACTIVE" }),
    ]);
    expect(plan.merges).toEqual([{ keepId: "tars", mergeId: "crm", actualRenter: true }]);
    expect(plan.ambiguous).toEqual([]);
  });

  it("does not invent an actual renter when the customer is the contract holder", () => {
    expect(planTarsCrossReference([row({ id: "tars", tarsDocumentNumber: "A-1", tarsStatus: "ACTIVE" }), row({ id: "crm" })]).merges[0].actualRenter).toBe(false);
  });

  it("leaves closed contracts, lone CRM bookings and unclear pairs alone", () => {
    expect(planTarsCrossReference([row({ id: "tars", tarsDocumentNumber: "A-1", tarsStatus: "CLOSED" }), row({ id: "crm" })]).merges).toEqual([]);
    expect(planTarsCrossReference([row({ id: "crm" })]).merges).toEqual([]);
    const unclear = planTarsCrossReference([row({ id: "t", tarsDocumentNumber: "A-1", tarsStatus: "ACTIVE" }), row({ id: "c1" }), row({ id: "c2" })]);
    expect(unclear.merges).toEqual([]);
    expect(unclear.ambiguous).toEqual(["car"]);
  });

  it("derives the car status from its rentals without touching sold cars", () => {
    expect(vehicleStatusFromRentals("on_rent", false)).toBe("available");
    expect(vehicleStatusFromRentals("available", true)).toBe("on_rent");
    expect(vehicleStatusFromRentals("sold", true)).toBeNull();
    expect(vehicleStatusFromRentals("on_rent", true)).toBeNull();
  });

  it("reads the return facts from the TARS close form", () => {
    const ret = { rentalCounter: "palm", returnedDate: "2026-11-30T11:58:00Z", readings: [{ fuelLevel: { value: 100 }, odometer: { value: 32900 } }] };
    expect(mapTarsReturn({ returns: [ret] })).toEqual({ returnedAt: new Date("2026-11-30T11:58:00Z"), finalOdometer: 32900, returnFuel: 100 });
    expect(mapTarsReturn({ returns: [{ details: ret }] }).finalOdometer).toBe(32900);
    expect(mapTarsReturn({})).toEqual({ returnedAt: null, finalOdometer: null, returnFuel: null });
  });
});
