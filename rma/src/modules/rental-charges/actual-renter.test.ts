import { describe, expect, it } from "vitest";
import { assertActualRenterPeriod, responsibleCustomerId } from "./actual-renter";

const d = (value: string) => new Date(value);
const periods = [
  { customerId: "friend", startAt: d("2026-12-05T10:00:00Z"), endAt: d("2026-12-10T10:00:00Z") },
  { customerId: "cousin", startAt: d("2026-12-10T10:00:00Z"), endAt: null },
];

describe("actual renter inside one TARS contract", () => {
  it("falls back to the contract holder when nobody else had the car", () => {
    expect(responsibleCustomerId("holder", periods, d("2026-12-02T08:00:00Z"))).toBe("holder");
    expect(responsibleCustomerId("holder", [], d("2026-12-07T08:00:00Z"))).toBe("holder");
  });

  it("assigns by event timestamp, with the handover instant belonging to the next renter", () => {
    expect(responsibleCustomerId("holder", periods, d("2026-12-07T08:00:00Z"))).toBe("friend");
    expect(responsibleCustomerId("holder", periods, d("2026-12-10T10:00:00Z"))).toBe("cousin");
    expect(responsibleCustomerId("holder", periods, d("2027-01-20T00:00:00Z"))).toBe("cousin");
  });

  it("rejects overlapping, inverted and pre-rental periods", () => {
    const start = d("2026-12-01T00:00:00Z");
    expect(() => assertActualRenterPeriod({ startAt: d("2026-12-08T00:00:00Z"), endAt: d("2026-12-09T00:00:00Z") }, start, periods)).toThrow("overlaps");
    expect(() => assertActualRenterPeriod({ startAt: d("2026-12-20T00:00:00Z"), endAt: null }, start, periods)).toThrow("overlaps");
    expect(() => assertActualRenterPeriod({ startAt: d("2026-12-03T00:00:00Z"), endAt: d("2026-12-02T00:00:00Z") }, start, [])).toThrow("end after");
    expect(() => assertActualRenterPeriod({ startAt: d("2026-11-30T00:00:00Z"), endAt: null }, start, [])).toThrow("before the rental");
    expect(() => assertActualRenterPeriod({ startAt: d("2026-12-01T00:00:00Z"), endAt: d("2026-12-05T10:00:00Z") }, start, periods)).not.toThrow();
  });
});
