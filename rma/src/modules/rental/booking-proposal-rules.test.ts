import { describe, expect, it } from "vitest";
import { matchVehicles, parseChatBookingFacts } from "./booking-proposal-rules";

const fleet = [
  { id: "1", make: "MERCEDES", model: "GLS450" },
  { id: "2", make: "MERCEDES", model: "GLE 350" },
  { id: "3", make: "BMW", model: "X5" },
  { id: "4", make: "BMW", model: "X5" },
];

describe("booking proposal from chat", () => {
  it("turns a start date and a length into an end date", () => {
    expect(parseChatBookingFacts({ car: "gls450", startDate: "2026-12-01", days: 7 })).toMatchObject({ startDate: "2026-12-01", endDate: "2026-12-08", days: 7 });
    expect(parseChatBookingFacts({ startDate: "2026-12-01", endDate: "2026-12-04" }).days).toBe(3);
    // the reader answered an inclusive end date for "one week": the stated length wins
    expect(parseChatBookingFacts({ startDate: "2026-12-01", endDate: "2026-12-07", days: 7 })).toMatchObject({ endDate: "2026-12-08", days: 7 });
  });

  it("drops malformed or impossible values instead of guessing", () => {
    expect(parseChatBookingFacts({ car: "", startDate: "1 Dec", endDate: "2026-13-40", days: -2, dailyRateAed: "abc" }))
      .toEqual({ car: null, startDate: null, endDate: null, days: null, dailyRateAed: null, totalAed: null });
    expect(parseChatBookingFacts({ startDate: "2026-12-05", endDate: "2026-12-01" }).endDate).toBeNull();
    expect(parseChatBookingFacts(null).car).toBeNull();
  });

  it("matches the customer's wording to fleet cars", () => {
    expect(matchVehicles("gls450", fleet).map((v) => v.id)).toEqual(["1"]);
    expect(matchVehicles("GLS 450", fleet).map((v) => v.id)).toEqual(["1"]);
    expect(matchVehicles("mercedes gle", fleet).map((v) => v.id)).toEqual(["2"]);
    expect(matchVehicles("bmw x5", fleet).map((v) => v.id)).toEqual(["3", "4"]);
    expect(matchVehicles("ferrari", fleet)).toEqual([]);
    expect(matchVehicles(null, fleet)).toEqual([]);
  });
});
