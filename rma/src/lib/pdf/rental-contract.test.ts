import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildBlankRentalContractPdf, buildRentalContractPdf, missingRentalContractFields, type RentalContractPdfData } from "./rental-contract";

const valid: RentalContractPdfData = {
  reference: "36ACBA19",
  companyName: "RMA Car Rental LLC S.O.C",
  customerName: "Tom Alain Daniel",
  customerPhone: "+971585613085",
  customerDob: "1990-01-02",
  customerNationality: "French",
  customerAddress: "Dubai",
  customerPassport: "P1234567",
  customerLicenseNumber: "1234567",
  customerLicenseIssue: "2022-01-01",
  customerLicenseExpiry: "2030-01-01",
  vehicleMake: "Mercedes-Benz",
  vehicleModel: "CLA250",
  vehiclePlate: "GG 31235",
  vehicleColour: "Black",
  exitOdometer: 8115,
  exitFuelPercent: 70,
  startDate: new Date("2026-11-16T14:30:00Z"),
  returnDate: new Date("2026-12-02T14:30:00Z"),
  totalDays: 16,
  dailyRate: 285,
  deposit: 1500,
  rentalSubtotal: 4560,
  dailyKmLimit: "150",
};

describe("RMA rental contract", () => {
  it("blocks generation until legal data is reviewed and complete", () => {
    expect(missingRentalContractFields({ ...valid, exitOdometer: null, customerPassport: null, customerEid: null }))
      .toEqual(expect.arrayContaining(["contract start odometer", "Emirates ID or passport"]));
    expect(missingRentalContractFields(valid)).toEqual([]);
  });

  it("uses the one-page TARS form and removes the sample signature field", async () => {
    const bytes = await buildRentalContractPdf(valid);
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getForm().getFields()).toEqual([]);
    expect(pdf.getTitle()).toBe("RMA Vehicle Rental Contract 36ACBA19");
  });

  it("creates the printable blank letterhead with fillable cells", async () => {
    const pdf = await PDFDocument.load(await buildBlankRentalContractPdf());
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getForm().getFields()).toHaveLength(31);
    expect(pdf.getTitle()).toBe("RMA Vehicle Rental Contract - Blank");
  });
});

describe("order type printed on the contract", () => {
  it("is weekly from 7 days, with the price of seven days", async () => {
    const { contractTerm } = await import("./rental-contract");
    expect(contractTerm(7, 300, 1700)).toEqual({ type: "weekly", rate: 1700 });
    expect(contractTerm(14, 300, 3400)).toEqual({ type: "weekly", rate: 1700 });
    expect(contractTerm(10, 900, 9000)).toEqual({ type: "weekly", rate: 6300 });
  });
  it("is monthly for 28 to 31 days, billed as 30 days", async () => {
    const { contractTerm } = await import("./rental-contract");
    expect(contractTerm(28, 200, 6000)).toEqual({ type: "monthly", rate: 6000 });
    expect(contractTerm(31, 200, 6000)).toEqual({ type: "monthly", rate: 6000 });
    expect(contractTerm(45, 200, 9000)).toEqual({ type: "monthly", rate: 6000 });
    expect(contractTerm(30, 283, 8500)).toEqual({ type: "monthly", rate: 8500 });
    expect(contractTerm(60, 283, 17000)).toEqual({ type: "monthly", rate: 8500 });
  });
  it("is daily below a week", async () => {
    const { contractTerm } = await import("./rental-contract");
    expect(contractTerm(3, 900, 2700)).toEqual({ type: "daily", rate: 900 });
  });
});
