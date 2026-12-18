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

function dubaiStamp(value: Date): string {
  const local = new Date(value.getTime() + 4 * 3_600_000).toISOString();
  return `${local.slice(8, 10)}/${local.slice(5, 7)}/${local.slice(0, 4)} ${local.slice(11, 16)} (Dubai)`;
}

/**
 * Add only the customer's signature and signing record. The officer's signature
 * and company stamp are already printed by the contract generator.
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
  const box = { width: 150, height: 28 };
  const scale = Math.min(box.width / drawn.width, box.height / drawn.height);
  page.drawImage(drawn, { x: 380, y: height - 800, width: drawn.width * scale, height: drawn.height * scale });

  if (pdfSafe(signature.officerName)) page.drawText(pdfSafe(signature.officerName).slice(0, 50), { x: 66, y: height - 774.4, size: 7.5, font, color: ink, maxWidth: 180 });

  const record = `Signed electronically by ${signature.signerName} on ${dubaiStamp(signature.signedAt)}${signature.signerIp ? ` from ${signature.signerIp}` : ""} · RMA CRM ref ${signature.reference}`;
  page.drawText(pdfSafe(record).slice(0, 160), { x: 306, y: height - 810, size: 4.6, font, color: rgb(0.3, 0.3, 0.3), maxWidth: 280 });

  pdf.setModificationDate(signature.signedAt);
  pdf.setKeywords(["signed", signature.reference]);
  return Buffer.from(await pdf.save());
}
