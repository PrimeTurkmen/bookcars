"use server";

import { revalidatePath } from "next/cache";
import { requireAuth } from "@/platform/auth/authorization";
import { assertNotPreviewMode } from "@/platform/tenancy/guard";
import { canManageRentalsForTenant } from "@/modules/rental/policies";
import { requireFleetHomeTenantId } from "@/modules/fleet/fleet-home";
import { addActualRenter, listActualRenters, removeActualRenter } from "./core";

export async function getActualRenters(tenantId: string, rentalId: string) {
  await canManageRentalsForTenant(tenantId);
  return listActualRenters(await requireFleetHomeTenantId(), rentalId);
}

export async function addRentalActualRenter(tenantId: string, tenantSlug: string, input: { rentalId: string; customerId: string; startAt: string; endAt: string | null; note?: string }) {
  await canManageRentalsForTenant(tenantId);
  await assertNotPreviewMode(tenantId);
  const actorId = await requireAuth();
  const home = await requireFleetHomeTenantId();
  if (!input.customerId) throw new Error("Select the person who actually had the car");
  const result = await addActualRenter(home, actorId, {
    rentalId: input.rentalId,
    customerId: input.customerId,
    startAt: new Date(input.startAt),
    endAt: input.endAt ? new Date(input.endAt) : null,
    note: input.note,
  });
  revalidatePath(`/${tenantSlug}/rentals/${input.rentalId}`);
  revalidatePath(`/${tenantSlug}/charges`);
  return result;
}

export async function removeRentalActualRenter(tenantId: string, tenantSlug: string, periodId: string) {
  await canManageRentalsForTenant(tenantId);
  await assertNotPreviewMode(tenantId);
  const actorId = await requireAuth();
  const home = await requireFleetHomeTenantId();
  const result = await removeActualRenter(home, actorId, periodId);
  revalidatePath(`/${tenantSlug}/rentals/${result.rentalId}`);
  revalidatePath(`/${tenantSlug}/charges`);
  return { moved: result.moved };
}
