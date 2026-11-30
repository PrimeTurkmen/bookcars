"use server";

import { revalidatePath } from "next/cache";
import { withTenant } from "@/platform/tenancy/rls";
import { getTenantBySlug } from "@/platform/auth/tenant";
import { requireAuth, requireRoleForTenant } from "@/platform/auth/authorization";
import { isCategory, type MoneyDirection } from "./categories";

// Who may write car money lines: finance (the accountant), fleet/technical
// (wash, fuel, service on the ground), security. tenant_admin is implicit.
const MONEY_ROLES = ["finance", "fleet", "technical", "security"] as const;

export interface MoneyInput {
  vehicleId: string;
  direction: MoneyDirection;
  category: string;
  amount: number;
  occurredOn: string;
  note?: string;
}

export async function addVehicleMoney(tenantSlug: string, input: MoneyInput): Promise<{ ok: true } | { ok: false; error: string }> {
  const t = await getTenantBySlug(tenantSlug);
  if (!t) return { ok: false, error: "Tenant not found" };
  await requireRoleForTenant(t.id, [...MONEY_ROLES]);
  const actorId = await requireAuth();

  const direction: MoneyDirection = input.direction === "income" ? "income" : "expense";
  if (!isCategory(direction, input.category)) return { ok: false, error: "Choose a category" };
  const amount = Math.round(Number(input.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) return { ok: false, error: "Amount must be a positive number" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.occurredOn ?? "")) return { ok: false, error: "Pick a date" };
  if (!/^[0-9a-f-]{36}$/i.test(input.vehicleId ?? "")) return { ok: false, error: "Pick a car" };

  await withTenant(t.id, async (client) => {
    const v = await client.query(`SELECT id FROM vehicle WHERE id = $1 AND tenant_id = $2`, [input.vehicleId, t.id]);
    if (!v.rowCount) throw new Error("Car not found");
    await client.query(
      `INSERT INTO vehicle_money (tenant_id, vehicle_id, direction, category, amount, occurred_on, note, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [t.id, input.vehicleId, direction, input.category, amount, input.occurredOn, input.note?.trim().slice(0, 1000) || null, actorId]);
  });
  revalidatePath(`/${tenantSlug}/finance`);
  revalidatePath(`/${tenantSlug}/fleet/${input.vehicleId}`);
  return { ok: true };
}

export async function deleteVehicleMoney(tenantSlug: string, id: string): Promise<void> {
  const t = await getTenantBySlug(tenantSlug);
  if (!t) throw new Error("Tenant not found");
  await requireRoleForTenant(t.id, [...MONEY_ROLES]);
  const actorId = await requireAuth();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  const vehicleId = await withTenant(t.id, async (client) => {
    const { rows } = await client.query(
      `UPDATE vehicle_money SET deleted_at = now(), deleted_by = $3 WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL RETURNING vehicle_id`,
      [id, t.id, actorId]);
    return rows[0]?.vehicle_id as string | undefined;
  });
  revalidatePath(`/${tenantSlug}/finance`);
  if (vehicleId) revalidatePath(`/${tenantSlug}/fleet/${vehicleId}`);
}
