import { describe, expect, it } from "vitest";
import { isValidEmiratesId, mrzCheckDigit, parseMrz } from "./mrz";

// Synthetic specimen data with valid check digits; no real person.
const EID = ["ILARE1234567897784199012345676", "9003141M2705011UTO<<<<<<<<<<<6", "SAMPLE<<TESTER<PERSON<<<<<<<<<"];
const PASSPORT = ["P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<", "L898902C36UTO7408122F1204159ZE184226B<<<<<10"];
const now = new Date("2026-12-01T00:00:00Z");

describe("machine-readable zone", () => {
  it("computes ICAO check digits", () => {
    expect(mrzCheckDigit("123456789")).toBe(7);
    expect(mrzCheckDigit("L898902C3")).toBe(6);
  });

  it("validates the Emirates ID check digit", () => {
    expect(isValidEmiratesId("784-1990-1234567-6")).toBe(true);
    expect(isValidEmiratesId("784199012345671")).toBe(false); // one wrong digit
    expect(isValidEmiratesId("123456789012345")).toBe(false);
  });

  it("reads an Emirates ID zone and confirms every check digit", () => {
    expect(parseMrz(EID, now)).toEqual({
      kind: "emirates_id",
      name: "TESTER PERSON SAMPLE",
      documentNumber: "123456789",
      emiratesId: "784199012345676",
      dateOfBirth: "1990-03-14",
      expiry: "2027-05-01",
      nationalityCode: "UTO",
      checked: { documentNumber: true, dateOfBirth: true, expiry: true, emiratesId: true },
    });
  });

  it("tolerates a miscounted number of fillers", () => {
    const sloppy = [EID[0], "9003141M2705011UTO<<<<<<<<<<<<<<6", "SAMPLE<<TESTER<PERSON<<<<"];
    const parsed = parseMrz(sloppy, now);
    expect(parsed?.name).toBe("TESTER PERSON SAMPLE");
    expect(parsed?.checked.dateOfBirth).toBe(true);
  });

  it("reports a misread digit through its check digit instead of trusting it", () => {
    const misread = ["ILARE1234567897784199012345671", "9003147M2705011UTO<<<<<<<<<<<6", EID[2]];
    const parsed = parseMrz(misread, now);
    expect(parsed?.checked.emiratesId).toBe(false);
    expect(parsed?.checked.dateOfBirth).toBe(false);
    expect(parsed?.checked.expiry).toBe(true);
  });

  it("reads a passport zone", () => {
    const parsed = parseMrz(PASSPORT, now);
    expect(parsed).toMatchObject({ kind: "passport", name: "ANNA MARIA ERIKSSON", documentNumber: "L898902C3", dateOfBirth: "1974-08-12", expiry: "2012-04-15" });
    expect(parsed?.checked).toMatchObject({ documentNumber: true, dateOfBirth: true, expiry: true });
  });

  it("returns null when there is no zone", () => {
    expect(parseMrz([], now)).toBeNull();
    expect(parseMrz(["Driving License", "No. 1234567"], now)).toBeNull();
    expect(parseMrz(null, now)).toBeNull();
  });
});
