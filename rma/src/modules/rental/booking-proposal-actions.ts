"use server";

import { canManageRentalsForTenant } from "@/modules/rental/policies";
import { requireFleetHomeTenantId } from "@/modules/fleet/fleet-home";
import { proposeBookingFromChat } from "./booking-proposal";

export async function getBookingProposal(tenantId: string, customerId: string) {
  await canManageRentalsForTenant(tenantId);
  return proposeBookingFromChat(await requireFleetHomeTenantId(), customerId);
}
