import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/platform/db/client";
import { auditEvent, customer, document, rental, rentalSignature, user, vehicle } from "@/platform/db/schema";
import { withDrizzleTenant } from "@/platform/tenancy/rls";
import { signRentalContractPdf } from "@/lib/pdf/sign-contract";
import { storeRentalContract } from "./contract-documents";

const LINK_TTL_MS = 7 * 86_400_000;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_SIGNATURE_BYTES = 400 * 1024;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const validToken = (token: string) => /^[A-Za-z0-9_-]{40,64}$/.test(token);

async function contractBytes(tenantId: string, contractUrl: string): Promise<Buffer> {
  const documentId = contractUrl.match(/^\/api\/files\/([0-9a-f-]{36})$/)?.[1];
  if (!documentId) throw new Error("The contract for this rental is not a CRM-generated PDF");
  const [doc] = await withDrizzleTenant(tenantId, (tx) => tx.select({ storageKey: document.storageKey, mimeType: document.mimeType })
    .from(document).where(and(eq(document.id, documentId), eq(document.entityType, "rental"))).limit(1));
  if (!doc || doc.mimeType !== "application/pdf") throw new Error("Contract PDF not found");
  return readFile(path.join(process.cwd(), ".private-uploads", "documents", path.basename(doc.storageKey)));
}

/**
 * Create a private signing link for the rental's generated contract. Any earlier
 * unsigned link is cancelled, so only the newest link works. The token is returned
 * once and never stored; the database keeps its SHA-256.
 */
export async function createSigningRequest(tenantId: string, actorId: string, rentalId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + LINK_TTL_MS);
  await withDrizzleTenant(tenantId, async (tx) => {
    const [row] = await tx.select({ r: rental, reviewed: customer.documentsReviewedAt }).from(rental)
      .innerJoin(customer, eq(customer.id, rental.customerId)).where(eq(rental.id, rentalId)).for("update", { of: rental }).limit(1);
    if (!row) throw new Error("Rental not found");
    if (!["reserved", "active"].includes(row.r.status)) throw new Error("Only a reserved or active rental can be sent for signature");
    if (!row.reviewed) throw new Error("Confirm the customer's documents before sending the contract");
    if (!row.r.contractUrl) throw new Error("Generate the RMA contract PDF first");
    if (row.r.tarsDocumentNumber) throw new Error("This rental already has a TARS contract");
    if (row.r.taqeeqSignedAt) throw new Error("This contract is already signed");
    await tx.update(rentalSignature).set({ status: "cancelled" })
      .where(and(eq(rentalSignature.rentalId, rentalId), eq(rentalSignature.status, "pending")));
    await tx.insert(rentalSignature).values({
      tenantId, rentalId, tokenHash: hashToken(token), unsignedContractUrl: row.r.contractUrl, expiresAt, createdBy: actorId,
    });
    await tx.update(rental).set({ onboardingStage: "contract_sent", updatedAt: new Date() }).where(eq(rental.id, rentalId));
    await tx.insert(auditEvent).values({
      tenantId, actorId, action: "rental.onboarding.contract_sent", entityType: "rental", entityId: rentalId,
      intent: `Created an in-CRM signing link for the contract; valid until ${expiresAt.toISOString()}`,
    });
  });
  return { token, expiresAt };
}

export async function signatureStatus(tenantId: string, rentalId: string) {
  const [row] = await withDrizzleTenant(tenantId, (tx) => tx.select({
    status: rentalSignature.status, expiresAt: rentalSignature.expiresAt, signedAt: rentalSignature.signedAt,
    signerName: rentalSignature.signerName, createdAt: rentalSignature.createdAt,
  }).from(rentalSignature).where(eq(rentalSignature.rentalId, rentalId)).orderBy(desc(rentalSignature.createdAt)).limit(1));
  return row ?? null;
}

export type SigningView =
  | { state: "invalid" }
  | { state: "expired" }
  | { state: "signed"; signerName: string | null; signedAt: Date | null }
  | { state: "pending"; tenantId: string; signatureId: string; rentalId: string; customerName: string; car: string; plate: string; startDate: Date; returnDate: Date; total: number; deposit: number; unsignedContractUrl: string; agreementNumber: string | null };

/**
 * Resolve a link token. The token is the only credential, so this is the authorisation
 * step for every public signing endpoint: unknown, cancelled and expired links all stop here.
 */
export async function verifySigningToken(token: string): Promise<SigningView> {
  if (!validToken(token)) return { state: "invalid" };
  const [sig] = await db.select().from(rentalSignature).where(eq(rentalSignature.tokenHash, hashToken(token))).limit(1);
  if (!sig || sig.status === "cancelled") return { state: "invalid" };
  if (sig.status === "signed") return { state: "signed", signerName: sig.signerName, signedAt: sig.signedAt };
  if (sig.expiresAt.getTime() < Date.now()) return { state: "expired" };
  const [row] = await withDrizzleTenant(sig.tenantId, (tx) => tx.select({ r: rental, customerName: customer.name, make: vehicle.make, model: vehicle.model, plate: vehicle.plate })
    .from(rental).innerJoin(customer, eq(customer.id, rental.customerId)).innerJoin(vehicle, eq(vehicle.id, rental.vehicleId))
    .where(eq(rental.id, sig.rentalId)).limit(1));
  if (!row || !["reserved", "active"].includes(row.r.status)) return { state: "invalid" };
  return {
    state: "pending", tenantId: sig.tenantId, signatureId: sig.id, rentalId: sig.rentalId, customerName: row.customerName,
    car: `${row.make} ${row.model}`, plate: row.plate, startDate: row.r.startDate, returnDate: row.r.returnDate,
    total: row.r.total, deposit: row.r.deposit, unsignedContractUrl: sig.unsignedContractUrl, agreementNumber: row.r.agreementNumber,
  };
}

export async function unsignedContractForToken(token: string): Promise<Buffer | null> {
  const view = await verifySigningToken(token);
  if (view.state !== "pending") return null;
  return contractBytes(view.tenantId, view.unsignedContractUrl);
}

export async function completeSigning(token: string, input: { signatureDataUrl: string; signerName: string; accepted: boolean; ip: string | null; userAgent: string | null }): Promise<{ signedAt: Date }> {
  const view = await verifySigningToken(token);
  if (view.state === "signed") throw new Error("This contract has already been signed");
  if (view.state !== "pending") throw new Error("This signing link is no longer valid. Ask RMA for a new link.");
  if (!input.accepted) throw new Error("Confirm that you have read and accept the contract");
  const signerName = input.signerName.replace(/\s+/g, " ").trim();
  if (signerName.length < 3 || signerName.length > 80) throw new Error("Type your full name as in your ID");
  const base64 = input.signatureDataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/)?.[1];
  const signaturePng = base64 ? Buffer.from(base64, "base64") : null;
  if (!signaturePng || signaturePng.length < 800 || signaturePng.length > MAX_SIGNATURE_BYTES || !signaturePng.subarray(0, 8).equals(PNG_MAGIC)) {
    throw new Error("Draw your signature in the box before signing");
  }

  const signedAt = new Date();
  // Claim the request first: two taps or two devices can never both sign.
  const claimed = await withDrizzleTenant(view.tenantId, async (tx) => {
    const rows = await tx.update(rentalSignature).set({
      status: "signed", signedAt, signerName, signaturePng: base64, signerIp: input.ip?.slice(0, 64) ?? null, signerUserAgent: input.userAgent?.slice(0, 300) ?? null,
    }).where(and(eq(rentalSignature.id, view.signatureId), eq(rentalSignature.status, "pending"))).returning({ id: rentalSignature.id, createdBy: rentalSignature.createdBy });
    return Array.isArray(rows) ? rows[0] : rows;
  });
  if (!claimed) throw new Error("This contract has already been signed");

  try {
    const officer = claimed.createdBy ? (await db.select({ name: user.name }).from(user).where(eq(user.id, claimed.createdBy)).limit(1))[0]?.name : null;
    const signed = await signRentalContractPdf(await contractBytes(view.tenantId, view.unsignedContractUrl), {
      signaturePng, signerName, signedAt, signerIp: input.ip, reference: view.agreementNumber ?? view.rentalId.slice(0, 8).toUpperCase(), officerName: officer,
    });
    const stored = await storeRentalContract({
      tenantId: view.tenantId, rentalId: view.rentalId, bytes: signed, actorId: null, source: "signed", replaceExisting: true,
      filename: `rma-rental-contract-signed-${view.agreementNumber ?? view.rentalId.slice(0, 8)}.pdf`,
    });
    await withDrizzleTenant(view.tenantId, async (tx) => {
      await tx.update(rentalSignature).set({ signedContractUrl: stored.url }).where(eq(rentalSignature.id, view.signatureId));
      await tx.update(rental).set({ onboardingStage: "signed", taqeeqSignedAt: signedAt, updatedAt: new Date() }).where(eq(rental.id, view.rentalId));
      await tx.insert(auditEvent).values({
        tenantId: view.tenantId, action: "rental.onboarding.signed", entityType: "rental", entityId: view.rentalId,
        intent: `Customer signed the contract in the CRM signing page as "${signerName}"${input.ip ? ` from ${input.ip}` : ""}; signed PDF ${stored.url}`,
      });
    });
  } catch (error) {
    // The PDF could not be produced: release the request so the customer can try again.
    await withDrizzleTenant(view.tenantId, (tx) => tx.update(rentalSignature).set({ status: "pending", signedAt: null, signaturePng: null })
      .where(eq(rentalSignature.id, view.signatureId)));
    throw error;
  }
  return { signedAt };
}
