import { PDFDocument, StandardFonts, TextAlignment, rgb, type PDFPage } from "pdf-lib";
import { pdfSafe } from "./pdf-text";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

export interface RentalContractPdfData {
  reference: string;
  companyName: string;
  companySlug?: string | null;
  customerName: string;
  customerPhone?: string | null;
  customerDob?: Date | string | null;
  customerNationality?: string | null;
  customerAddress?: string | null;
  customerEid?: string | null;
  customerEidIssue?: Date | string | null;
  customerEidExpiry?: Date | string | null;
  customerPassport?: string | null;
  customerPassportIssue?: Date | string | null;
  customerPassportExpiry?: Date | string | null;
  customerLicenseNumber?: string | null;
  customerLicenseIssue?: Date | string | null;
  customerLicenseExpiry?: Date | string | null;
  vehicleMake: string;
  vehicleModel: string;
  vehiclePlate: string;
  vehicleYear?: number | null;
  vehicleColour?: string | null;
  exitOdometer?: number | null;
  exitFuelPercent?: number | null;
  returnOdometer?: number | null;
  returnFuelPercent?: number | null;
  startDate: Date | null;
  returnDate: Date | null;
  actualReturnDate?: Date | null;
  totalDays: number | null;
  dailyRate: number | null;
  deposit: number | null;
  rentalSubtotal: number | null;
  address?: string | null;
  dailyKmLimit?: string | null;
  extraKmFee?: string | null;
  tollGate?: string | null;
  additionalGps?: string | null;
  childSeat?: string | null;
  recoveryFee?: string | null;
  exitRemarks?: string | null;
  returnRemarks?: string | null;
}

export function missingRentalContractFields(data: RentalContractPdfData): string[] {
  const missing: string[] = [];
  if (!data.customerName.trim()) missing.push("customer name");
  if (!data.customerPhone?.trim()) missing.push("customer phone");
  if (!data.customerDob) missing.push("date of birth");
  if (!data.customerNationality?.trim()) missing.push("nationality");
  if (!data.customerEid?.trim() && !data.customerPassport?.trim()) missing.push("Emirates ID or passport");
  if (!data.customerLicenseNumber?.trim()) missing.push("driving licence number");
  if (!data.customerLicenseExpiry) missing.push("driving licence expiry");
  if (!data.vehicleMake.trim() || !data.vehicleModel.trim() || !data.vehiclePlate.trim()) missing.push("vehicle identity");
  if (data.exitOdometer == null) missing.push("contract start odometer");
  if (!data.startDate || !data.returnDate || !data.totalDays || !data.dailyRate) missing.push("rental dates and rate");
  if (!data.dailyKmLimit?.trim()) missing.push("daily mileage limit");
  return missing;
}

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dubaiDateParts(value: Date | string | null | undefined) {
  const parsed = toDate(value);
  if (!parsed) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(parsed);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute") };
}

function date(value: Date | string | null | undefined): string {
  const parts = dubaiDateParts(value);
  return parts ? `${parts.year}-${parts.month}-${parts.day}` : "";
}

function time(value: Date | string | null | undefined): string {
  const parts = dubaiDateParts(value);
  return parts ? `${parts.hour}:${parts.minute}` : "";
}

function text(value: string | number | null | undefined): string {
  return value == null ? "" : String(value).trim();
}

function emiratesId(value: string | null | undefined): string {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits.length === 15 ? `784-${digits.slice(3, 7)}-${digits.slice(7, 14)}-${digits.slice(14)}` : text(value);
}

function assetPath(filename: string): string {
  const candidates = [
    path.join(process.cwd(), "src", "lib", "pdf", "assets", filename),
    path.join(process.cwd(), "rma", "src", "lib", "pdf", "assets", filename),
  ];
  const resolved = candidates.find((candidate) => existsSync(candidate));
  if (!resolved) throw new Error(`RMA contract asset is missing: ${filename}`);
  return resolved;
}

function fitText(page: PDFPage, raw: string, options: { center: number; baseline: number; width: number; size?: number; font: PDFFontLike }) {
  const value = pdfSafe(raw);
  if (!value) return;
  const size = options.size ?? VALUE_SIZE;
  const natural = options.font.widthOfTextAtSize(value, size);
  const actualSize = natural > options.width ? size * options.width / natural : size;
  const drawn = options.font.widthOfTextAtSize(value, actualSize);
  page.drawText(value, {
    x: options.center - drawn / 2,
    y: page.getHeight() - options.baseline,
    size: actualSize,
    font: options.font,
    color: rgb(0.08, 0.08, 0.08),
  });
}

const VALUE_SIZE = 8;
const ROW_BASELINE_ABOVE_RULE = 3.8;
const VEHICLE_RULES = [182.53, 192.52, 203.12, 213.11, 223.11, 232.91, 242.9, 252.9, 263.69, 273.69, 283.69, 293.68, 303.68];
const LESSEE_RULES = [183.33, 193.12, 203.72, 213.71, 223.71, 233.71, 243.7, 253.7, 264.49, 274.49, 284.29, 294.28, 304.28, 314.87, 324.87];
const VEHICLE_COLUMN = { center: 170, width: 104 };
const LESSEE_COLUMN = { center: 448, width: 110 };
const HEADER_RULE = 154.1;
const HEADER_BASELINE = 151.3;

export function contractTerm(totalDays: number | null | undefined, dailyRate: number | null | undefined, rentalSubtotal: number | null | undefined): { type: "daily" | "weekly" | "monthly"; rate: number | null } {
  const days = totalDays ?? 0;
  if (days >= 28 && days <= 31) return { type: "monthly", rate: rentalSubtotal ?? null };
  // Whole months: the agreed amount split by month, so 17,000 for 60 days prints 8,500, not 283 × 30.
  if (days > 31 && days % 30 === 0 && rentalSubtotal != null) return { type: "monthly", rate: rentalSubtotal / (days / 30) };
  if (days > 31) return { type: "monthly", rate: dailyRate == null ? null : dailyRate * 30 };
  if (days >= 7 && days % 7 === 0 && rentalSubtotal != null) return { type: "weekly", rate: rentalSubtotal / (days / 7) };
  if (days >= 7) return { type: "weekly", rate: dailyRate == null ? null : dailyRate * 7 };
  return { type: "daily", rate: dailyRate ?? null };
}

type PDFFontLike = Awaited<ReturnType<PDFDocument["embedFont"]>>;

export async function buildRentalContractPdf(data: RentalContractPdfData, blank = false): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([594.96, 841.92]);
  const background = await pdf.embedPng(await readFile(assetPath("rma-contract-template.png")));
  page.drawImage(background, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
  const officerSignature = await pdf.embedPng(await readFile(assetPath("rma-officer-signature.png")));
  const stamp = await pdf.embedPng(await readFile(assetPath("rma-stamp.png")));
  page.drawImage(officerSignature, { x: 55, y: page.getHeight() - 790, width: 155, height: 51 });
  page.drawImage(stamp, { x: 220, y: page.getHeight() - 804, width: 50, height: 50 * (stamp.height / stamp.width), opacity: 0.9 });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const horizontal = (left: number, right: number, top: number) => page.drawLine({
    start: { x: left, y: page.getHeight() - top },
    end: { x: right, y: page.getHeight() - top },
    thickness: 0.5,
    color: rgb(0.18, 0.18, 0.18),
  });
  for (const top of VEHICLE_RULES) horizontal(112, 228, top);
  for (const top of LESSEE_RULES) horizontal(389, 507, top);
  horizontal(43, 108, HEADER_RULE);
  horizontal(112, 183, HEADER_RULE);
  horizontal(400, 505, HEADER_RULE);

  if (blank) {
    const form = pdf.getForm();
    const addField = (name: string, left: number, right: number, top: number, bottom: number) => {
      const field = form.createTextField(name);
      field.setAlignment(TextAlignment.Center);
      field.addToPage(page, {
        x: left + 2, y: page.getHeight() - bottom + 2, width: right - left - 4, height: bottom - top - 5,
        font, borderWidth: 0, backgroundColor: rgb(245 / 255, 243 / 255, 238 / 255),
      });
      field.setFontSize(8);
    };
    const rows = (names: string[], rules: number[], top: number, left: number, right: number) => {
      let rowTop = top;
      names.forEach((name, index) => {
        addField(name, left, right, rowTop, rules[index]);
        rowTop = rules[index];
      });
    };
    rows(["make", "model", "colour", "plate", "exit_odometer", "daily_km_limit", "extra_km_fee", "exit_fuel", "order_type", "rate", "start_date", "agreed_return", "actual_return"], VEHICLE_RULES, 172.53, 112, 228);
    rows(["customer_name", "nationality", "date_of_birth", "mobile", "home_address", "license_number", "license_issued_by", "license_issue_date", "license_expiry_date", "passport_number", "passport_issue_date", "passport_expiry_date", "emirates_id", "eid_issue_date", "eid_expiry_date"], LESSEE_RULES, 173.33, 389, 507);
    addField("contract_date", 43, 108, 141.3, HEADER_RULE);
    addField("contract_time", 112, 183, 141.3, HEADER_RULE);
    addField("agreement_number", 400, 505, 141.3, HEADER_RULE);
    form.updateFieldAppearances(font);
  }

  const at = (input: string | null | undefined, center: number, baseline: number, width: number, size?: number) =>
    fitText(page, blank ? "" : input ?? "", { center, baseline, width, size, font });
  const vehicle = (row: number, input: string | null | undefined) =>
    at(input, VEHICLE_COLUMN.center, VEHICLE_RULES[row] - ROW_BASELINE_ABOVE_RULE, VEHICLE_COLUMN.width);
  const lessee = (row: number, input: string | null | undefined) =>
    at(input, LESSEE_COLUMN.center, LESSEE_RULES[row] - ROW_BASELINE_ABOVE_RULE, LESSEE_COLUMN.width);
  const dateTime = (input: Date | string | null | undefined) => `${date(input)}   ${time(input)}`.trim();

  at(date(data.startDate), 64, HEADER_BASELINE, 62);
  at(time(data.startDate), 136, HEADER_BASELINE, 60);
  at(data.reference, 462, HEADER_BASELINE, 170);

  const term = contractTerm(data.totalDays, data.dailyRate, data.rentalSubtotal);
  vehicle(0, data.vehicleMake);
  vehicle(1, data.vehicleModel);
  vehicle(2, data.vehicleColour);
  vehicle(3, data.vehiclePlate);
  vehicle(4, data.exitOdometer == null ? "" : String(Math.round(data.exitOdometer)));
  vehicle(5, data.dailyKmLimit ?? "");
  vehicle(6, data.extraKmFee ?? "3 /km");
  vehicle(7, data.exitFuelPercent == null ? "" : `${Math.round(data.exitFuelPercent)} %`);
  vehicle(8, term.type);
  vehicle(9, term.rate == null ? "" : `${term.rate.toLocaleString("en-US")} AED`);
  vehicle(10, dateTime(data.startDate));
  vehicle(11, dateTime(data.returnDate));
  vehicle(12, dateTime(data.actualReturnDate));

  lessee(0, data.customerName);
  lessee(1, data.customerNationality);
  lessee(2, date(data.customerDob));
  lessee(3, data.customerPhone);
  lessee(4, data.customerAddress?.trim() || data.address?.trim() || "Dubai");
  lessee(5, data.customerLicenseNumber);
  lessee(7, date(data.customerLicenseIssue));
  lessee(8, date(data.customerLicenseExpiry));
  lessee(9, data.customerPassport);
  lessee(10, date(data.customerPassportIssue));
  lessee(11, date(data.customerPassportExpiry));
  lessee(12, emiratesId(data.customerEid));
  lessee(13, date(data.customerEidIssue));
  lessee(14, date(data.customerEidExpiry));

  pdf.setTitle(blank ? "RMA Vehicle Rental Contract - Blank" : `RMA Vehicle Rental Contract ${data.reference}`);
  pdf.setAuthor("RMA Car Rental LLC S.O.C");
  pdf.setCreator("RMA CRM");
  pdf.setProducer("RMA CRM");
  pdf.setCreationDate(new Date());
  pdf.setModificationDate(new Date());
  return Buffer.from(await pdf.save());
}

export async function buildBlankRentalContractPdf(): Promise<Buffer> {
  return buildRentalContractPdf({
    reference: "",
    companyName: "RMA Car Rental LLC S.O.C",
    customerName: "",
    vehicleMake: "",
    vehicleModel: "",
    vehiclePlate: "",
    startDate: null,
    returnDate: null,
    totalDays: null,
    dailyRate: null,
    deposit: null,
    rentalSubtotal: null,
  }, true);
}
