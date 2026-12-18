"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auditEvent, tenant, vehicle } from "@/platform/db/schema";
import { requireAuth } from "@/platform/auth/authorization";
import { getPilotClient } from "@/platform/integrations/pilot/client";
import { withDrizzleTenant } from "@/platform/tenancy/rls";
import { assertNotPreviewMode } from "@/platform/tenancy/guard";
import { canPerformEngineBlockForTenant } from "./policies";
import { assertEngineBlockAllowed, assertEngineBlockConfirmation } from "./engine-block";
import { getServerLang } from "@/platform/i18n/lang";

/** Russian text for the rule messages of engine-block.ts (that module stays English: it is shared and unit-tested). */
const RULE_RU: Record<string, string> = {
  "A sold vehicle cannot be blocked": "Проданную машину блокировать нельзя",
  "The engine is already blocked": "Двигатель уже заблокирован",
  "The vehicle must be parked with ignition off before blocking the engine": "Перед блокировкой машина должна стоять с выключенным зажиганием",
  "Fresh GPS confirmation (less than 5 minutes old) is required before blocking the engine": "Для блокировки нужны свежие данные GPS — не старше 5 минут",
};

function localized<T>(lang: string, check: () => T): T {
  try {
    return check();
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (lang === "ru" && RULE_RU[message]) throw new Error(RULE_RU[message]);
    if (lang === "ru" && message.startsWith("Type ")) throw new Error("Введите слово подтверждения");
    throw error;
  }
}

export async function blockVehicleEngine(
  tenantId: string,
  vehicleId: string,
  confirmation: string,
): Promise<{ commandId: number }> {
  await canPerformEngineBlockForTenant(tenantId);
  await assertNotPreviewMode(tenantId);
  const actorId = await requireAuth();
  const lang = await getServerLang();
  const tr = (en: string, ru: string) => (lang === "ru" ? ru : en);
  localized(lang, () => assertEngineBlockConfirmation(confirmation));

  const target = await withDrizzleTenant(tenantId, async (tx) => {
    const rows = await tx
      .select({ imei: vehicle.imei, plate: vehicle.plate, status: vehicle.status, slug: tenant.slug })
      .from(vehicle)
      .innerJoin(tenant, eq(tenant.id, vehicle.tenantId))
      .where(eq(vehicle.id, vehicleId))
      .limit(1);
    return rows[0];
  });
  if (!target) throw new Error(tr("Vehicle not found", "Машина не найдена"));
  if (!target.imei) throw new Error(tr("Add the vehicle IMEI before using Pilot engine block", "Сначала укажите IMEI машины — без него блокировка через Pilot не работает"));

  const pilot = getPilotClient();
  const live = await pilot.getStatus(target.imei);
  localized(lang, () => assertEngineBlockAllowed({
    vehicleStatus: target.status,
    blocked: live.blocked,
    ignition: live.ignition,
    speed: live.speed,
    lastFixAt: live.lastFixAt,
  }));

  const result = await pilot.blockEngine(target.imei);
  await withDrizzleTenant(tenantId, async (tx) => {
    await tx.insert(auditEvent).values({
      tenantId,
      actorId,
      action: "vehicle.engine_block.accepted",
      entityType: "vehicle",
      entityId: vehicleId,
      intent: `Pilot accepted engine-block command ${result.commandId} for ${target.plate} after typed confirmation`,
    });
  });

  revalidatePath(`/${target.slug}/fleet`);
  revalidatePath(`/${target.slug}/fleet/${vehicleId}`);
  return result;
}
