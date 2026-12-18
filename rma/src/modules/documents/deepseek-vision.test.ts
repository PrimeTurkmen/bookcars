import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { reconcileIdentityReadings } from "./deepseek-vision";
import { parseMrz } from "./mrz";

const EID_MRZ = parseMrz(["ILARE1234567897784199012345676", "9003141M2705011UTO<<<<<<<<<<<6", "SAMPLE<<TESTER<PERSON<<<<<<<<<"], new Date("2026-12-01T00:00:00Z"));

describe("reconciling readings of an identity document", () => {
  it("marks unanimous values consistent and any disagreement uncertain, showing the majority", () => {
    const { fields, checks } = reconcileIdentityReadings([
      { name: "Tester Persom", driverLicenseNumber: "1960811", driverLicenseExpiry: "2030-12-03" },
      { name: "Tester Person", driverLicenseNumber: "1960811", driverLicenseExpiry: "2030-12-03" },
      { name: "Tester Person", driverLicenseNumber: "196-0811", driverLicenseExpiry: "2030-12-03" },
    ], [null, null, null]);
    expect(checks).toEqual({ name: "uncertain", driverLicenseNumber: "consistent", driverLicenseExpiry: "consistent" });
    expect(fields.name).toBe("TESTER PERSON");
  });

  it("flags a value some readings missed", () => {
    expect(reconcileIdentityReadings([{ nationality: "Testland" }, {}, { nationality: "Testland" }], [null, null, null]).checks.nationality).toBe("uncertain");
  });

  it("prefers the machine-readable zone over a misread printed name and number", () => {
    const printed = { name: "Tester Persan Sample", emiratesId: "784-1990-1234567-1", dateOfBirth: "1990-03-14" };
    const { fields, checks } = reconcileIdentityReadings([printed, printed, printed], [EID_MRZ, EID_MRZ, EID_MRZ]);
    expect(fields).toMatchObject({ name: "TESTER PERSON SAMPLE", emiratesId: "784199012345676", dateOfBirth: "1990-03-14", emiratesIdExpiry: "2027-05-01" });
    expect(checks).toMatchObject({ name: "mrz", emiratesId: "mrz", dateOfBirth: "mrz", emiratesIdExpiry: "mrz" });
  });

  it("never calls a name verified when the zone was read differently by two readings", () => {
    const other = parseMrz(["ILARE1234567897784199012345676", "9003141M2705011UTO<<<<<<<<<<<6", "SAMPLE<<TESTER<PERSAN<<<<<<<<<"], new Date("2026-12-01T00:00:00Z"));
    const printed = { name: "Tester Persan Sample" };
    const { checks } = reconcileIdentityReadings([printed, printed, printed], [EID_MRZ, other, null]);
    expect(checks.name).toBe("uncertain");
  });

  it("does not call a zone name verified from a single reading of the zone unless every printed reading matches it", () => {
    expect(reconcileIdentityReadings([{ name: "Other Name" }, { name: "Other Name" }], [EID_MRZ, null]).checks.name).toBe("uncertain");
    const match = { name: "Tester Person Sample" };
    expect(reconcileIdentityReadings([match, match], [EID_MRZ, null]).checks.name).toBe("consistent");
  });

  it("distrusts an Emirates ID number that fails its check digit even when every reading agrees", () => {
    const wrong = { emiratesId: "784199012345671" };
    expect(reconcileIdentityReadings([wrong, wrong, wrong], [null, null, null]).checks.emiratesId).toBe("uncertain");
  });
});
