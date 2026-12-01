import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { pdfSafe } from "./pdf-text";

export interface ContractSignature {
  /** PNG of the customer's hand-drawn signature. */
  signaturePng: Buffer;
  signerName: string;
  signedAt: Date;
  signerIp: string | null;
  /** Shown in the footer so a printed copy can be traced back to the CRM record. */
  reference: string;
  officerName?: string | null;
}

function stampPath(): string | null {
  const candidates = [
    path.join(process.cwd(), "src", "lib", "pdf", "assets", "rma-stamp.png"),
    path.join(process.cwd(), "rma", "src", "lib", "pdf", "assets", "rma-stamp.png"),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

function dubaiStamp(value: Date): string {
  const local = new Date(value.getTime() + 4 * 3_600_000).toISOString();
  return `${local.slice(8, 10)}/${local.slice(5, 7)}/${local.slice(0, 4)} ${local.slice(11, 16)} (Dubai)`;
}

/**
 * Put the customer's signature and the company stamp on the generated RMA contract
 * (the first page of the one-page form in rma-contract-template.png) and print the
 * signing record in the footer. Coordinates are PDF points on the 594.96 × 841.92 page.
 */
export async function signRentalContractPdf(unsigned: Buffer, signature: ContractSignature): Promise<Buffer> {
  // updateMetadata:false keeps pdf-lib from replacing the dates with "now"; the signing time is set below.
  const pdf = await PDFDocument.load(unsigned, { updateMetadata: false });
  const page = pdf.getPage(0);
  const height = page.getHeight();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const ink = rgb(0.08, 0.08, 0.08);

  // Lessee block (bottom right): "Name:" line, signature in the space under it.
  page.drawText(pdfSafe(signature.signerName).slice(0, 60), { x: 330, y: height - 774.4, size: 7.5, font, color: ink, maxWidth: 240 });
  const drawn = await pdf.embedPng(signature.signaturePng);
  const box = { width: 150, height: 34 };
  const scale = Math.min(box.width / drawn.width, box.height / drawn.height);
  page.drawImage(drawn, { x: 380, y: height - 812, width: drawn.width * scale, height: drawn.height * scale });

  // Office block (bottom left): officer name and the company stamp.
  if (pdfSafe(signature.officerName)) page.drawText(pdfSafe(signature.officerName).slice(0, 50), { x: 66, y: height - 774.4, size: 7.5, font, color: ink, maxWidth: 180 });
  const stampFile = stampPath();
  if (stampFile) {
    const stamp = await pdf.embedPng(await readFile(stampFile));
    const size = 56;
    page.drawImage(stamp, { x: 150, y: height - 832, width: size, height: size * (stamp.height / stamp.width), opacity: 0.9 });
  }

  const record = `Signed electronically by ${signature.signerName} on ${dubaiStamp(signature.signedAt)}${signature.signerIp ? ` from ${signature.signerIp}` : ""} · RMA CRM ref ${signature.reference}`;
  page.drawText(pdfSafe(record).slice(0, 160), { x: 306, y: height - 834, size: 4.6, font, color: rgb(0.3, 0.3, 0.3), maxWidth: 280 });

  pdf.setModificationDate(signature.signedAt);
  pdf.setKeywords(["signed", signature.reference]);
  return Buffer.from(await pdf.save());
}
