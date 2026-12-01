"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireAuth } from "@/platform/auth/authorization";
import { assertNotPreviewMode } from "@/platform/tenancy/guard";
import { canManageRentalsForTenant } from "@/modules/rental/policies";
import { requireFleetHomeTenantId } from "@/modules/fleet/fleet-home";
import { createSigningRequest, signatureStatus } from "./signing";

export async function requestContractSignature(tenantId: string, tenantSlug: string, rentalId: string) {
  await canManageRentalsForTenant(tenantId);
  await assertNotPreviewMode(tenantId);
  const actorId = await requireAuth();
  const { token, expiresAt } = await createSigningRequest(await requireFleetHomeTenantId(), actorId, rentalId);
  const h = await headers();
  const origin = process.env.AUTH_URL?.trim().replace(/\/$/, "") || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  revalidatePath(`/${tenantSlug}/rentals/${rentalId}`);
  return { url: `${origin}/sign/${token}`, expiresAt };
}

export async function getContractSignatureStatus(tenantId: string, rentalId: string) {
  await canManageRentalsForTenant(tenantId);
  return signatureStatus(await requireFleetHomeTenantId(), rentalId);
}
