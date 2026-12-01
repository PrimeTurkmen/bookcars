/**
 * Machine-readable zone (MRZ) of identity documents. The MRZ is printed in a font made
 * for machines and carries check digits, so it is the trustworthy source for the name,
 * document number, birth date and expiry: a value whose check digit matches was read
 * correctly. Emirates ID = TD1 (three lines), passport = TD3 (two lines).
 */
export interface MrzData {
  kind: "emirates_id" | "passport";
  /** GIVEN NAMES then SURNAME, upper case, as the card prints the Latin name. */
  name: string | null;
  documentNumber: string | null;
  emiratesId: string | null;
  dateOfBirth: string | null; // yyyy-mm-dd
  expiry: string | null; // yyyy-mm-dd
  nationalityCode: string | null;
  /** Which values had a matching check digit. */
  checked: { documentNumber: boolean; dateOfBirth: boolean; expiry: boolean; emiratesId: boolean };
}

const clean = (line: string) => line.toUpperCase().replace(/\s+/g, "").replace(/[^A-Z0-9<]/g, "");

export function mrzCheckDigit(value: string): number {
  const weights = [7, 3, 1];
  let total = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    const n = ch >= "0" && ch <= "9" ? Number(ch) : ch === "<" ? 0 : ch.charCodeAt(0) - 55;
    total += n * weights[i % 3];
  }
  return total % 10;
}

/** The 15-digit Emirates ID ends in a Luhn check digit. */
export function isValidEmiratesId(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  if (!/^784\d{12}$/.test(digits)) return false;
  let total = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    total += d;
  }
  return total % 10 === 0;
}

function isoDate(yymmdd: string, kind: "birth" | "expiry", now: Date): string | null {
  if (!/^\d{6}$/.test(yymmdd)) return null;
  const yy = Number(yymmdd.slice(0, 2));
  const currentYY = now.getUTCFullYear() % 100;
  // Birth years are never in the future; expiry years are within a few decades either way.
  const century = kind === "birth" ? (yy > currentYY ? 1900 : 2000) : (yy > currentYY + 50 ? 1900 : 2000);
  const text = `${century + yy}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`;
  return Number.isNaN(Date.parse(`${text}T00:00:00Z`)) ? null : text;
}

function nameFrom(line: string): string | null {
  const match = line.match(/^([A-Z]+(?:<[A-Z]+)*)<<([A-Z]+(?:<[A-Z]+)*)/);
  if (!match) return null;
  return `${match[2].replace(/</g, " ")} ${match[1].replace(/</g, " ")}`.trim();
}

/**
 * Parse transcribed MRZ lines. Tolerant of a wrong number of `<` fillers (a reader often
 * miscounts them) because every value is located by pattern and confirmed by its own
 * check digit rather than by column position.
 */
export function parseMrz(rawLines: unknown, now = new Date()): MrzData | null {
  if (!Array.isArray(rawLines)) return null;
  const lines = rawLines.filter((line): line is string => typeof line === "string").map(clean).filter((line) => line.length >= 20);

  const td1 = lines.findIndex((line) => /^I[A-Z<][A-Z]{3}[A-Z0-9<]{9}\d/.test(line));
  if (td1 >= 0 && lines.length >= td1 + 3) {
    const [l1, l2, l3] = lines.slice(td1, td1 + 3);
    const documentNumber = l1.slice(5, 14);
    const emiratesId = l1.slice(15).match(/^(784\d{12})/)?.[1] ?? null;
    const dates = l2.match(/^(\d{6})(\d)([MF<])(\d{6})(\d)([A-Z]{3})/);
    return {
      kind: "emirates_id",
      name: nameFrom(l3),
      documentNumber: documentNumber.replace(/</g, "") || null,
      emiratesId,
      dateOfBirth: dates ? isoDate(dates[1], "birth", now) : null,
      expiry: dates ? isoDate(dates[4], "expiry", now) : null,
      nationalityCode: dates?.[6] ?? null,
      checked: {
        documentNumber: mrzCheckDigit(documentNumber) === Number(l1[14]),
        dateOfBirth: Boolean(dates) && mrzCheckDigit(dates![1]) === Number(dates![2]),
        expiry: Boolean(dates) && mrzCheckDigit(dates![4]) === Number(dates![5]),
        emiratesId: Boolean(emiratesId) && isValidEmiratesId(emiratesId!),
      },
    };
  }

  const td3 = lines.findIndex((line) => /^P[A-Z<][A-Z]{3}/.test(line));
  if (td3 >= 0 && lines.length >= td3 + 2) {
    const [l1, l2] = lines.slice(td3, td3 + 2);
    const fields = l2.match(/^([A-Z0-9<]{9})(\d)([A-Z]{3})(\d{6})(\d)([MF<])(\d{6})(\d)/);
    return {
      kind: "passport",
      name: nameFrom(l1.slice(5)),
      documentNumber: fields ? fields[1].replace(/</g, "") : null,
      emiratesId: null,
      dateOfBirth: fields ? isoDate(fields[4], "birth", now) : null,
      expiry: fields ? isoDate(fields[7], "expiry", now) : null,
      nationalityCode: fields?.[3] ?? null,
      checked: {
        documentNumber: Boolean(fields) && mrzCheckDigit(fields![1]) === Number(fields![2]),
        dateOfBirth: Boolean(fields) && mrzCheckDigit(fields![4]) === Number(fields![5]),
        expiry: Boolean(fields) && mrzCheckDigit(fields![7]) === Number(fields![8]),
        emiratesId: false,
      },
    };
  }
  return null;
}
