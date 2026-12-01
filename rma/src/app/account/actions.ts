"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { db } from "@/platform/db/client";
import { user } from "@/platform/db/schema";
import { requireAuth } from "@/platform/auth/authorization";
import { rateLimit } from "@/platform/security/rate-limit";

export type ProfileActionState = { error?: string; success?: boolean };

/**
 * A signed-in person edits their OWN name, email and phone. The session is the only
 * proof of identity: the action never takes a user id. The email is the sign-in name,
 * so changing it needs the current password (when one is set) and must stay unique.
 */
export async function updateOwnProfile(_prev: ProfileActionState | null, formData: FormData): Promise<ProfileActionState> {
  const userId = await requireAuth();
  const limited = rateLimit({ key: `account-profile:${userId}`, limit: 15, windowMs: 15 * 60 * 1000 });
  if (!limited.ok) return { error: "Too many attempts. Try again in a few minutes." };

  const name = String(formData.get("name") ?? "").replace(/\s+/g, " ").trim();
  const email = String(formData.get("email") ?? "").trim();
  const phoneRaw = String(formData.get("phone") ?? "").trim();
  const currentPassword = String(formData.get("currentPassword") ?? "");
  if (name.length < 2 || name.length > 80) return { error: "Enter your name (2 to 80 characters)." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return { error: "Enter a valid email address." };
  const phoneDigits = phoneRaw.replace(/\D/g, "");
  if (phoneRaw && (phoneDigits.length < 9 || phoneDigits.length > 15)) return { error: "Enter the phone with country code, digits only (for example +971501234567)." };

  const [current] = await db.select({ email: user.email, password: user.password }).from(user).where(eq(user.id, userId)).limit(1);
  if (!current) return { error: "Account not found." };
  const emailChanged = current.email.toLowerCase() !== email.toLowerCase();
  if (emailChanged) {
    if (current.password && !(await bcrypt.compare(currentPassword, current.password))) {
      return { error: "Enter your current password to change the email." };
    }
    const [taken] = await db.select({ id: user.id }).from(user).where(and(sql`lower(${user.email}) = ${email.toLowerCase()}`, ne(user.id, userId))).limit(1);
    if (taken) return { error: "This email already belongs to another account." };
  }

  await db.update(user).set({ name, email, phone: phoneRaw ? `+${phoneDigits}` : null, updatedAt: new Date() }).where(eq(user.id, userId));
  return { success: true };
}
