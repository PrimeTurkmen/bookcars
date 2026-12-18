import "server-only";
import sharp from "sharp";
import { isValidEmiratesId, parseMrz, type MrzData } from "./mrz";

const ENDPOINT = "https://api.deepseek.com/chat/completions";
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** How far a recognised value can be trusted; shown to staff next to each field. */
export type FieldCheck = "mrz" | "consistent" | "uncertain";

export function deepseekVisionAvailable(): boolean {
  return Boolean(process.env.DEEPSEEK_API_KEY?.trim());
}

/**
 * One reading of one image. `thinking` is switched off: with it on, deepseek-flash spends
 * the whole token budget reasoning and returns an empty answer (seen 2026-12-01), and it
 * was no more accurate.
 */
async function readOnce(image: Buffer, mimeType: string, instruction: string): Promise<Record<string, unknown>> {
  const key = process.env.DEEPSEEK_API_KEY?.trim();
  if (!key) throw new Error("DEEPSEEK_API_KEY is not configured");
  const res = await fetch(ENDPOINT, {
    method: "POST",
    signal: AbortSignal.timeout(90_000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      // deepseek-flash reads images; deepseek-v4-pro silently ignores them (tested 2026-12-01).
      model: process.env.DOCUMENT_OCR_DEEPSEEK_MODEL?.trim() || "deepseek-flash",
      max_tokens: 1200,
      temperature: 0,
      thinking: { type: "disabled" },
      response_format: { type: "json_object" },
      messages: [{
        role: "user",
        content: [
          { type: "image_url", image_url: { url: `data:${mimeType};base64,${image.toString("base64")}` } },
          { type: "text", text: instruction },
        ],
      }],
    }),
  });
  if (!res.ok) throw new Error(`DeepSeek recognition failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const text = body.choices?.[0]?.message?.content ?? "";
  try {
    const parsed: unknown = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    /* fall through */
  }
  throw new Error("The recognition service returned no structured data");
}

/** Enlarge and sharpen: phone screenshots of cards are small, and at 1x the reader swaps look-alike characters (t/d, 6/8). */
async function enlarged(bytes: Buffer, factor: number, extraContrast = false): Promise<Buffer> {
  const meta = await sharp(bytes).metadata();
  const width = Math.max(1, Math.round((meta.width ?? 1000) * factor));
  let image = sharp(bytes).rotate().resize({ width, kernel: "lanczos3" }).sharpen();
  if (extraContrast) image = image.normalise();
  return image.png().toBuffer();
}

function pick(raw: Record<string, unknown>, fields: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const field of fields) {
    const value = raw[field];
    if (typeof value === "string" && value.trim() && value.trim().toLowerCase() !== "null") out[field] = value.trim();
    else if (typeof value === "number") out[field] = String(value);
  }
  return out;
}

/** Single-pass reading for documents without a cross-check (vehicle registration cards). */
export async function extractFieldsWithDeepseek(input: { mimeType: string; base64: string; prompt: string; fields: string[] }): Promise<Record<string, string>> {
  if (!IMAGE_TYPES.includes(input.mimeType)) {
    throw new Error("Automatic recognition with DeepSeek supports JPEG, PNG and WebP photos; upload a photo instead of a PDF");
  }
  const bytes = Buffer.from(input.base64, "base64");
  const meta = await sharp(bytes).metadata();
  const image = await enlarged(bytes, Math.max(1, Math.min(2, 2400 / (meta.width ?? 1200))));
  const raw = await readOnce(image, "image/png", `${input.prompt}\nAnswer with one JSON object whose keys are only from: ${input.fields.join(", ")}. Omit every field that is not clearly printed. All values are strings.`);
  return pick(raw, input.fields);
}

const IDENTITY_FIELDS = [
  "name", "dateOfBirth", "nationality", "address", "emiratesId", "emiratesIdIssue", "emiratesIdExpiry",
  "passportNumber", "passportIssue", "passportExpiry", "driverLicenseNumber", "driverLicenseIssue", "driverLicenseExpiry",
];
const NUMBER_FIELDS = new Set(["emiratesId", "passportNumber", "driverLicenseNumber"]);
const IDENTITY_PROMPT = `Read the identity document in this image: an Emirates ID, a passport, a UAE driving licence or an international driving permit. Copy every value character by character exactly as printed; never correct, translate or normalise a spelling, and leave a field out rather than guess a character you cannot see. Dates as YYYY-MM-DD. Return ONE JSON object with keys only from: ${IDENTITY_FIELDS.join(", ")}, mrz. "name" is the Latin-script name exactly as printed. "mrz" is the list of the long bottom lines made of capital letters, digits and the < character, exactly as printed (empty list when there are none). If the image is not such a document, return {}.`;

const same = (field: string, a: string, b: string) => NUMBER_FIELDS.has(field)
  ? a.replace(/[^A-Za-z0-9]/g, "").toUpperCase() === b.replace(/[^A-Za-z0-9]/g, "").toUpperCase()
  : a.replace(/\s+/g, " ").trim().toUpperCase() === b.replace(/\s+/g, " ").trim().toUpperCase();

/**
 * Combine several independent readings and the machine-readable zone into values plus a
 * trust level per field. Pure, so the rule is unit-tested without the network.
 *   mrz        — from the machine-readable zone: check digit matched and every reading of the zone agrees
 *   consistent — every reading gave the same value
 *   uncertain  — readings disagree, some missed it, or a check digit failed (majority value is shown)
 * A value must never be wrong AND unflagged, so any disagreement at all means "uncertain".
 */
export function reconcileIdentityReadings(readings: Array<Record<string, string>>, zones: Array<MrzData | null>): { fields: Record<string, string>; checks: Record<string, FieldCheck> } {
  const fields: Record<string, string> = {};
  const checks: Record<string, FieldCheck> = {};
  const majority = (field: string, values: string[]): string => {
    let best = values[0];
    let bestCount = 0;
    for (const candidate of values) {
      const count = values.filter((other) => same(field, candidate, other)).length;
      if (count > bestCount) {
        best = candidate;
        bestCount = count;
      }
    }
    return best;
  };
  for (const field of IDENTITY_FIELDS) {
    const values = readings.map((reading) => reading[field]).filter((value): value is string => Boolean(value));
    if (values.length === 0) continue;
    fields[field] = majority(field, values);
    checks[field] = values.length === readings.length && values.every((value) => same(field, value, values[0])) ? "consistent" : "uncertain";
  }

  const valid = zones.filter((zone): zone is MrzData => zone !== null);
  const agreed = <T,>(get: (zone: MrzData) => T | null): T | null => {
    const values = valid.map(get).filter((value): value is T => value !== null);
    return values.length === valid.length && values.length > 0 && values.every((value) => value === values[0]) ? values[0] : null;
  };
  if (valid.length > 0) {
    const names = valid.map((zone) => zone.name).filter((name): name is string => Boolean(name));
    if (names.length > 0) {
      const zoneName = agreed((zone) => zone.name);
      const printed = readings.map((reading) => reading.name).filter((value): value is string => Boolean(value));
      fields.name = zoneName ?? majority("name", names);
      checks.name = zoneName && valid.length >= 2 ? "mrz"
        : zoneName && printed.length === readings.length && printed.every((value) => same("name", value, zoneName)) ? "consistent"
        : "uncertain";
    }
    const take = (target: string, get: (zone: MrzData) => string | null, checked: (zone: MrzData) => boolean) => {
      const value = agreed(get);
      if (value && valid.every(checked)) {
        fields[target] = value;
        checks[target] = "mrz";
      } else if (valid.some((zone) => get(zone)) && fields[target]) {
        checks[target] = "uncertain"; // the zone was seen but could not confirm the value
      }
    };
    take("dateOfBirth", (zone) => zone.dateOfBirth, (zone) => zone.checked.dateOfBirth);
    if (valid.every((zone) => zone.kind === "emirates_id")) {
      take("emiratesId", (zone) => zone.emiratesId, (zone) => zone.checked.emiratesId);
      take("emiratesIdExpiry", (zone) => zone.expiry, (zone) => zone.checked.expiry);
    } else if (valid.every((zone) => zone.kind === "passport")) {
      take("passportNumber", (zone) => zone.documentNumber, (zone) => zone.checked.documentNumber);
      take("passportExpiry", (zone) => zone.expiry, (zone) => zone.checked.expiry);
    }
  }

  // An Emirates ID number that fails its own check digit was misread, whatever the readings say.
  if (fields.emiratesId && checks.emiratesId !== "mrz" && !isValidEmiratesId(fields.emiratesId)) checks.emiratesId = "uncertain";
  if (fields.name) fields.name = fields.name.replace(/\s+/g, " ").trim().toUpperCase();
  return { fields, checks };
}

/**
 * Read an identity document the careful way: three readings at different enlargements,
 * reconciled with the machine-readable zone. A wrong letter in a name or a wrong digit
 * in a number reaches TARS and is fined, so disagreement is surfaced, never hidden.
 */
export async function readIdentityDocument(input: { mimeType: string; bytes: Buffer }): Promise<{ fields: Record<string, string>; checks: Record<string, FieldCheck> }> {
  if (!IMAGE_TYPES.includes(input.mimeType)) {
    throw new Error("Automatic recognition with DeepSeek supports JPEG, PNG and WebP photos; upload a photo instead of a PDF");
  }
  const meta = await sharp(input.bytes).metadata();
  const width = meta.width ?? 1200;
  // Three readings at different enlargements; the third also stretches contrast so it is not a repeat.
  const clamp = (factor: number, target: number) => Math.max(1, Math.min(factor, target / width));
  const images = await Promise.all([
    enlarged(input.bytes, clamp(2, 2400)),
    enlarged(input.bytes, clamp(3, 3400)),
    enlarged(input.bytes, clamp(2.5, 2900), true),
  ]);
  const raws = await Promise.all(images.map((image) => readOnce(image, "image/png", IDENTITY_PROMPT)));
  return reconcileIdentityReadings(raws.map((raw) => pick(raw, IDENTITY_FIELDS)), raws.map((raw) => parseMrz(raw.mrz)));
}
