import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { pdfSafe } from "./pdf-text";

describe("text that the contract PDF font can draw", () => {
  it("transliterates Cyrillic names instead of failing", () => {
    expect(pdfSafe("Руслан Ананьев (Owner)")).toBe("Ruslan Ananev (Owner)");
    expect(pdfSafe("Елена Щукина")).toBe("Elena Shchukina");
  });
  it("keeps Latin text exactly and marks other scripts", () => {
    expect(pdfSafe("MUHAMMETMYRAT CHARYYEV")).toBe("MUHAMMETMYRAT CHARYYEV");
    expect(pdfSafe("José Müller")).toBe("José Müller");
    expect(pdfSafe("محمد")).toBe("????");
    expect(pdfSafe(null)).toBe("");
  });
  it("always produces text Helvetica can measure", async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    for (const sample of ["Руслан Ананьев", "محمد علي", "日本語", "A B — ‘quoted’", "Line\nbreak\ttab"]) {
      expect(() => font.widthOfTextAtSize(pdfSafe(sample), 7)).not.toThrow();
    }
  });
});
