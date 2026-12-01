import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { claude } from "@/platform/ai/providers/claude";
import { document } from "@/platform/db/schema";
import { withDrizzleTenant } from "@/platform/tenancy/rls";
import { parseRecognizedCustomerData, parseRecognizedVehicleData } from "./recognition";
import { deepseekVisionAvailable, extractFieldsWithDeepseek, readIdentityDocument } from "./deepseek-vision";

const CUSTOMER_PROMPT = `Extract the renter's details from this Emirates ID, passport, UAE driving licence, or international driving permit. Return only fields clearly printed on the document. Use ISO YYYY-MM-DD dates. Never guess. Fields: name, phone, email, dateOfBirth, nationality, address, emiratesId, emiratesIdIssue, emiratesIdExpiry, passportNumber, passportIssue, passportExpiry, driverLicenseNumber, driverLicenseIssue, driverLicenseExpiry.`;
const VEHICLE_PROMPT = `Extract the vehicle details from this UAE registration card (Mulkiya). Return only fields clearly printed on the document. Use ISO YYYY-MM-DD dates. Never guess. Fields: vin (17-character chassis/VIN), plate, make, model, year (four digits), colour, registrationExpiry.`;
const CUSTOMER_FIELDS = [
  "name", "phone", "email", "dateOfBirth", "nationality", "address", "emiratesId",
  "emiratesIdIssue", "emiratesIdExpiry", "passportNumber", "passportIssue", "passportExpiry",
  "driverLicenseNumber", "driverLicenseIssue", "driverLicenseExpiry",
];
const VEHICLE_FIELDS = ["vin", "plate", "make", "model", "year", "colour", "registrationExpiry"];
const CUSTOMER_CATEGORIES = ["id", "license", "passport", "international_license"];

async function updateRecognition(tenantId: string, id: string, patch: {
  recognitionStatus: string;
  recognizedData?: ReturnType<typeof parseRecognizedCustomerData> | ReturnType<typeof parseRecognizedVehicleData> | null;
  recognitionError?: string | null;
  recognizedAt?: Date | null;
}) {
  await withDrizzleTenant(tenantId, (tx) => tx.update(document).set({ ...patch, updatedAt: new Date() }).where(eq(document.id, id)));
}

export async function runDocumentRecognition(tenantId: string, documentId: string): Promise<void> {
  const doc = await withDrizzleTenant(tenantId, async (tx) => {
    const [row] = await tx.select().from(document).where(eq(document.id, documentId)).limit(1);
    return row ?? null;
  });
  const isCustomer = doc?.entityType === "customer" && CUSTOMER_CATEGORIES.includes(doc.category);
  const isVehicle = doc?.entityType === "vehicle" && doc.category === "mulkiya";
  if (!doc || (!isCustomer && !isVehicle)) {
    throw new Error("Choose a customer ID, passport, licence or vehicle Mulkiya document");
  }
  if (!claude && !deepseekVisionAvailable()) {
    await updateRecognition(tenantId, documentId, {
      recognitionStatus: "manual_required",
      recognitionError: "No recognition provider is configured (ANTHROPIC_API_KEY or DEEPSEEK_API_KEY); enter the document details manually",
    });
    return;
  }

  await updateRecognition(tenantId, documentId, { recognitionStatus: "processing", recognitionError: null });
  try {
    const buffer = await readFile(path.join(process.cwd(), ".private-uploads", "documents", path.basename(doc.storageKey)));
    const data = buffer.toString("base64");
    const content = doc.mimeType === "application/pdf"
      ? [{ type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data } }]
      : ["image/jpeg", "image/png", "image/webp"].includes(doc.mimeType)
        ? [{ type: "image" as const, source: { type: "base64" as const, media_type: doc.mimeType as "image/jpeg" | "image/png" | "image/webp", data } }]
        : [];
    if (content.length === 0) throw new Error("Automatic recognition supports PDF, JPEG, PNG and WebP");

    const fields = isVehicle ? VEHICLE_FIELDS : CUSTOMER_FIELDS;
    // RMA runs on DeepSeek (owner decision 2026-12-01): its chat model reads photos. Claude
    // stays the provider wherever ANTHROPIC_API_KEY is configured.
    if (!claude) {
      let recognizedData;
      if (isVehicle) {
        recognizedData = parseRecognizedVehicleData(await extractFieldsWithDeepseek({ mimeType: doc.mimeType, base64: data, prompt: VEHICLE_PROMPT, fields }));
      } else {
        // Identity documents get the careful reading: two passes + machine-readable zone.
        const read = await readIdentityDocument({ mimeType: doc.mimeType, bytes: buffer });
        const parsed = parseRecognizedCustomerData(read.fields);
        recognizedData = { ...parsed, _verification: Object.fromEntries(Object.entries(read.checks).filter(([field]) => field in parsed)) };
      }
      await updateRecognition(tenantId, documentId, {
        recognitionStatus: "review_required",
        recognizedData,
        recognitionError: null,
        recognizedAt: new Date(),
      });
      return;
    }
    const tool = {
      name: isVehicle ? "record_vehicle_document" : "record_customer_document",
      description: "Record only fields clearly visible on the document",
      input_schema: {
        type: "object" as const,
        properties: Object.fromEntries(fields.map((field) => [field, { type: "string" }])),
      },
    };
    const response = await claude.messages.create({
      model: process.env.DOCUMENT_OCR_MODEL ?? "claude-3-5-haiku-20241022",
      max_tokens: 1024,
      tools: [tool],
      tool_choice: { type: "tool", name: tool.name },
      messages: [{ role: "user", content: [...content, { type: "text", text: isVehicle ? VEHICLE_PROMPT : CUSTOMER_PROMPT }] }],
    });
    const use = response.content.find((block) => block.type === "tool_use");
    if (!use || use.type !== "tool_use") throw new Error("The recognition service returned no structured data");
    const recognizedData = isVehicle ? parseRecognizedVehicleData(use.input) : parseRecognizedCustomerData(use.input);
    await updateRecognition(tenantId, documentId, {
      recognitionStatus: "review_required",
      recognizedData,
      recognitionError: null,
      recognizedAt: new Date(),
    });
  } catch (error) {
    await updateRecognition(tenantId, documentId, {
      recognitionStatus: "failed",
      recognitionError: error instanceof Error ? error.message.slice(0, 500) : "Recognition failed",
    });
  }
}
