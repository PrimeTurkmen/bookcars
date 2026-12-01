import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { signRentalContractPdf } from "./sign-contract";

describe("signing the generated contract", () => {
  it("returns a one-page PDF that carries the signature, the signer and the signing record", async () => {
    const blank = await PDFDocument.create();
    blank.addPage([594.96, 841.92]);
    const unsigned = Buffer.from(await blank.save());
    const signaturePng = await sharp({ create: { width: 300, height: 100, channels: 4, background: { r: 10, g: 20, b: 100, alpha: 1 } } }).png().toBuffer();

    const signed = await signRentalContractPdf(unsigned, { signaturePng, signerName: "TESTER SAMPLE PERSON", signedAt: new Date("2026-12-01T10:15:00Z"), signerIp: "203.0.113.7", reference: "TEST0001", officerName: "Office Manager" });

    expect(signed.subarray(0, 5).toString()).toBe("%PDF-");
    expect(signed.length).toBeGreaterThan(unsigned.length);
    const reopened = await PDFDocument.load(signed, { updateMetadata: false }); // a plain load() rewrites the dates
    expect(reopened.getPageCount()).toBe(1);
    expect(reopened.getKeywords()).toContain("signed");
    expect(reopened.getModificationDate()?.toISOString()).toBe("2026-12-01T10:15:00.000Z");
  });

  it("rejects a signature that is not a PNG", async () => {
    const blank = await PDFDocument.create();
    blank.addPage([594.96, 841.92]);
    await expect(signRentalContractPdf(Buffer.from(await blank.save()), { signaturePng: Buffer.from("not an image"), signerName: "X Y Z", signedAt: new Date(), signerIp: null, reference: "R" })).rejects.toThrow();
  });
});
