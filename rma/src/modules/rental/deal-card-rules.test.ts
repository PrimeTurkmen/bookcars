import { describe, expect, it } from "vitest";
import { dealCardForRental, rentalDealRef } from "./deal-card-rules";

describe("rental → Rent board card", () => {
  it("places each rental state in its board column", () => {
    expect(dealCardForRental({ status: "reserved", tarsDocumentNumber: null })).toEqual({ stage: "contract", status: "open" });
    expect(dealCardForRental({ status: "reserved", tarsDocumentNumber: "55606-1" })).toEqual({ stage: "tars", status: "open" });
    expect(dealCardForRental({ status: "active", tarsDocumentNumber: "55606-1" })).toEqual({ stage: "handover", status: "open" });
    expect(dealCardForRental({ status: "returned", tarsDocumentNumber: "55606-1" })).toEqual({ stage: "closed", status: "won" });
    expect(dealCardForRental({ status: "completed", tarsDocumentNumber: null })).toEqual({ stage: "closed", status: "won" });
    expect(dealCardForRental({ status: "cancelled", tarsDocumentNumber: null })).toEqual({ stage: "closed", status: "lost" });
  });

  it("uses the TARS number as the card reference when there is one", () => {
    expect(rentalDealRef({ id: "abcdef12-0000", tarsDocumentNumber: "55606-3350" })).toBe("TARS 55606-3350");
    expect(rentalDealRef({ id: "abcdef12-0000", tarsDocumentNumber: null })).toBe("RNT-ABCDEF12");
  });
});
