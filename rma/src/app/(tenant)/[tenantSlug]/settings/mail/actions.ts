"use server";

import { revalidatePath } from "next/cache";
import { withDrizzleTenant } from "@/platform/tenancy/rls";
import { auditEvent } from "@/platform/db/schema";
import { requireTenantAdmin, requireAuth } from "@/platform/auth/authorization";
import { mailboxConfig } from "@/platform/integrations/mailserver/rules";
import { createMailbox, resetMailboxPassword, deleteMailbox } from "@/platform/integrations/mailserver/mailboxes";

// Company mailboxes (@rma.network). Admin of THIS tenant only, and only the
// tenant the mail server belongs to. Every change is audited; the password
// is returned once and never written anywhere by the CRM.

export type MailboxActionState = {
  ok?: boolean;
  error?: string;
  address?: string;
  password?: string;
};

async function guard(slug: string) {
  const t = await requireTenantAdmin(slug);
  const cfg = mailboxConfig();
  if (!cfg || cfg.tenantSlug !== slug) throw new Error("Mail server is not configured");
  const actorId = await requireAuth();
  return { t, cfg, actorId };
}

// audit_event.entity_id is a uuid, so the row points at the tenant and the
// address goes into the intent. The change on the mail server has already
// happened by now: a failed audit write is logged, never turned into an
// error that would hide the one-time password from the admin.
async function audit(tenantId: string, actorId: string, action: string, intent: string) {
  try {
    await withDrizzleTenant(tenantId, (tx) =>
      tx.insert(auditEvent).values({ tenantId, actorId, action, entityType: "mailbox", entityId: tenantId, intent })
    );
  } catch (e) {
    console.error("[mail] audit write failed", action, e);
  }
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : "Mail server error";
}

export async function createMailboxAction(
  slug: string,
  _prev: MailboxActionState | null,
  fd: FormData
): Promise<MailboxActionState> {
  try {
    const { t, actorId } = await guard(slug);
    const { address, password } = await createMailbox(String(fd.get("name") ?? ""));
    await audit(t.id, actorId, "mailbox_created", `Created mailbox ${address}`);
    revalidatePath(`/${slug}/settings/mail`);
    return { ok: true, address, password };
  } catch (e) {
    return { error: message(e) };
  }
}

export async function resetMailboxPasswordAction(
  slug: string,
  _prev: MailboxActionState | null,
  fd: FormData
): Promise<MailboxActionState> {
  try {
    const { t, actorId } = await guard(slug);
    const address = String(fd.get("address") ?? "").trim().toLowerCase();
    const password = await resetMailboxPassword(address);
    await audit(t.id, actorId, "mailbox_password_reset", `New password for ${address}`);
    return { ok: true, address, password };
  } catch (e) {
    return { error: message(e) };
  }
}

export async function deleteMailboxAction(
  slug: string,
  _prev: MailboxActionState | null,
  fd: FormData
): Promise<MailboxActionState> {
  try {
    const { t, actorId } = await guard(slug);
    const address = String(fd.get("address") ?? "").trim().toLowerCase();
    const typed = String(fd.get("confirm") ?? "").trim().toLowerCase();
    if (typed !== address) throw new Error("Type the full address to confirm");
    await deleteMailbox(address);
    await audit(t.id, actorId, "mailbox_deleted", `Deleted mailbox ${address} and its mail`);
    revalidatePath(`/${slug}/settings/mail`);
    return { ok: true, address };
  } catch (e) {
    return { error: message(e) };
  }
}
