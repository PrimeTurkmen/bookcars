import { describe, expect, it } from "vitest";
import { tarsState } from "./tars-state";

describe("rental colour state against TARS", () => {
  const doc = "2026-11-01-01";
  it("is red while the contract is open", () => {
    expect(tarsState({ status: "active", tarsDocumentNumber: doc, tarsStatus: "ACTIVE" })).toBe("open");
    expect(tarsState({ status: "reserved", tarsDocumentNumber: doc, tarsStatus: null })).toBe("open");
  });
  it("is purple when the CRM closed it but TARS has not confirmed", () => {
    expect(tarsState({ status: "returned", tarsDocumentNumber: doc, tarsStatus: "ACTIVE" })).toBe("closed_unverified");
    expect(tarsState({ status: "completed", tarsDocumentNumber: doc, tarsStatus: null })).toBe("closed_unverified");
  });
  it("is green only when TARS itself says CLOSED", () => {
    expect(tarsState({ status: "returned", tarsDocumentNumber: doc, tarsStatus: "CLOSED" })).toBe("closed_in_tars");
    expect(tarsState({ status: "active", tarsDocumentNumber: doc, tarsStatus: "CLOSED" })).toBe("closed_in_tars");
  });
  it("shows nothing for rentals without a TARS contract or cancelled ones", () => {
    expect(tarsState({ status: "active", tarsDocumentNumber: null, tarsStatus: null })).toBeNull();
    expect(tarsState({ status: "cancelled", tarsDocumentNumber: doc, tarsStatus: "ACTIVE" })).toBeNull();
  });
});
