import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, gte, isNotNull, sql } from "drizzle-orm";
import { auditEvent, customer, document, message } from "@/platform/db/schema";
import { mediaContentType, mediaFilePath } from "@/platform/media/token";
import { withDrizzleTenant } from "@/platform/tenancy/rls";
import { deepseekVisionAvailable, extractFieldsWithDeepseek } from "./deepseek-vision";
import { parseRecognizedCustomerData } from "./recognition";
import { documentCategoryFromFields, intakeCustomerName, senderPhoneDigits } from "./whatsapp-intake-rules";

const PROMPT = `Extract the renter's details from this Emirates ID, passport, UAE driving licence, or international driving permit. Return only fields clearly printed on the document. Use ISO YYYY-MM-DD dates. Never guess. If the photo is not one of these documents, return an empty object.`;
const FIELDS = [
  "name", "dateOfBirth", "nationality", "address", "emiratesId", "emiratesIdIssue", "emiratesIdExpiry",
  "passportNumber", "passportIssue", "passportExpiry", "driverLicenseNumber", "driverLicenseIssue", "driverLicenseExpiry",
];
const MAX_BYTES = 10 * 1024 * 1024;

export interface WhatsAppIntakeResult {
  looked: number;
  attached: number;
  customersCreated: number;
  notDocuments: number;
  skipped: string[];
}

/**
 * Turn identity photos customers send on WhatsApp into a pre-filled customer card
 * (owner request 2026-12-01): each new inbound photo is read once; an ID, licence or
 * passport is filed on the sender's card — created when the phone is new — with the
 * recognised fields waiting for one staff confirmation. Nothing is applied to the
 * customer record without that review. Every message is marked so it is never read twice.
 */
export async function intakeWhatsAppDocuments(tenantId: string, opts: { commit: boolean; sinceHours?: number; limit?: number }): Promise<WhatsAppIntakeResult> {
  const result: WhatsAppIntakeResult = { looked: 0, attached: 0, customersCreated: 0, notDocuments: 0, skipped: [] };
  if (!deepseekVisionAvailable()) {
    result.skipped.push("DEEPSEEK_API_KEY is not configured");
    return result;
  }
  const since = new Date(Date.now() - (opts.sinceHours ?? 72) * 3_600_000);
  const pending = await withDrizzleTenant(tenantId, (tx) => tx.select({
    id: message.id,
    from: message.from,
    fromPn: message.fromPn,
    pushName: message.customerName,
    mediaPath: message.mediaPath,
  }).from(message).where(and(
    eq(message.channel, "whatsapp"),
    eq(message.direction, "inbound"),
    isNotNull(message.mediaPath),
    gte(message.createdAt, since),
    sql`${message.mediaPath} ~* '^wa/[^.]+\\.(jpe?g|png|webp)$'`,
    sql`coalesce(${message.sourceMeta} ->> 'documentIntake', '') = ''`,
  )).orderBy(message.createdAt).limit(opts.limit ?? 20));

  for (const row of pending) {
    result.looked++;
    const mediaPath = row.mediaPath as string;
    const mark = (value: string, customerId?: string) => withDrizzleTenant(tenantId, (tx) => tx.update(message).set({
      sourceMeta: sql`coalesce(${message.sourceMeta}, '{}'::jsonb) || ${JSON.stringify({ documentIntake: value })}::jsonb`,
      ...(customerId ? { customerId } : {}),
    }).where(eq(message.id, row.id)));
    try {
      const digits = senderPhoneDigits({ from: row.from, fromPn: row.fromPn });
      if (!digits) {
        result.skipped.push(`${path.basename(mediaPath)}: sender has no phone number yet`);
        continue; // not marked: the phone can appear later through the lid→phone map
      }
      const filePath = mediaFilePath(mediaPath);
      const info = filePath ? await stat(filePath) : null;
      if (!filePath || !info?.isFile() || info.size === 0 || info.size > MAX_BYTES) {
        result.skipped.push(`${path.basename(mediaPath)}: file missing or larger than 10 MB`);
        if (opts.commit) await mark("unreadable");
        continue;
      }
      const bytes = await readFile(filePath);
      const mimeType = mediaContentType(mediaPath);
      const recognized = parseRecognizedCustomerData(await extractFieldsWithDeepseek({ mimeType, base64: bytes.toString("base64"), prompt: PROMPT, fields: FIELDS }));
      const category = documentCategoryFromFields(recognized);
      if (!category) {
        result.notDocuments++;
        if (opts.commit) await mark("not_a_document");
        continue;
      }
      if (!opts.commit) {
        result.attached++;
        continue;
      }

      const key = `${randomUUID()}-${path.basename(mediaPath).replace(/[^a-zA-Z0-9.-]/g, "_")}`;
      const dir = path.join(process.cwd(), ".private-uploads", "documents");
      await mkdir(dir, { recursive: true });
      await writeFile(path.join(dir, key), bytes, { mode: 0o600 });

      const saved = await withDrizzleTenant(tenantId, async (tx) => {
        const tail = digits.slice(-9);
        const [existing] = await tx.select({ id: customer.id }).from(customer)
          .where(sql`right(regexp_replace(coalesce(${customer.phone}, ''), '\\D', '', 'g'), 9) = ${tail}`).limit(1);
        let customerId = existing?.id;
        let created = false;
        if (!customerId) {
          const rows = await tx.insert(customer).values({
            tenantId,
            name: intakeCustomerName(recognized.name, row.pushName, digits),
            phone: `+${digits}`,
            source: "whatsapp",
            notes: "Card created automatically from documents sent on WhatsApp. Review the recognised fields before use.",
          }).returning({ id: customer.id });
          const inserted = Array.isArray(rows) ? rows[0] : rows;
          if (!inserted) throw new Error("Customer could not be created");
          customerId = inserted.id;
          created = true;
        }
        const docs = await tx.insert(document).values({
          tenantId,
          entityType: "customer",
          entityId: customerId,
          category,
          filename: `whatsapp-${path.basename(mediaPath)}`,
          mimeType,
          sizeBytes: bytes.length,
          storageKey: key,
          publicUrl: "pending",
          recognitionStatus: "review_required",
          recognizedData: recognized,
          recognizedAt: new Date(),
        }).returning({ id: document.id });
        const doc = Array.isArray(docs) ? docs[0] : docs;
        if (!doc) throw new Error("Document could not be saved");
        await tx.update(document).set({ publicUrl: `/api/files/${doc.id}` }).where(eq(document.id, doc.id));
        await tx.insert(auditEvent).values({
          tenantId,
          action: "customer.document.whatsapp_intake",
          entityType: "customer",
          entityId: customerId,
          intent: `WhatsApp photo filed as ${category}${created ? " on a NEW customer card" : ""}; ${Object.keys(recognized).length} recognised field(s) await staff review (document ${doc.id})`,
        });
        return { customerId, created, documentId: doc.id };
      });
      await mark(saved.documentId, saved.customerId);
      result.attached++;
      if (saved.created) result.customersCreated++;
    } catch (error) {
      result.skipped.push(`${path.basename(mediaPath)}: ${error instanceof Error ? error.message.slice(0, 160) : "failed"}`);
    }
  }
  return result;
}
