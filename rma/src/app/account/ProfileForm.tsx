"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Button, Input, Label } from "@/components/ui";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { updateOwnProfile, type ProfileActionState } from "./actions";

export default function ProfileForm({ name, email, phone, hasPassword, labels }: {
  name: string;
  email: string;
  phone: string;
  hasPassword: boolean;
  labels: Record<"name" | "email" | "phone" | "currentPassword" | "save" | "saving" | "saved" | "emailNote", string>;
}) {
  const [state, action, pending] = useActionState<ProfileActionState | null, FormData>(updateOwnProfile, null);
  const [emailValue, setEmailValue] = useState(email);
  const { update } = useSession();
  const router = useRouter();
  // After a save React resets the form to its initial values, so re-read the saved ones
  // from the server (otherwise the old name reappears next to "Saved."), and refresh the
  // session so the new name shows in the header without signing in again.
  useEffect(() => {
    if (!state?.success) return;
    void update();
    router.refresh();
  }, [state, update, router]);
  const emailChanged = emailValue.trim().toLowerCase() !== email.toLowerCase();

  return (
    <form action={action} className="space-y-4">
      <div><Label htmlFor="profile-name">{labels.name} *</Label><Input key={name} id="profile-name" name="name" required minLength={2} maxLength={80} defaultValue={name} autoComplete="name" className="w-full" /></div>
      <div>
        <Label htmlFor="profile-email">{labels.email} *</Label>
        <Input id="profile-email" name="email" type="email" required maxLength={200} value={emailValue} onChange={(e) => setEmailValue(e.target.value)} autoComplete="email" className="w-full" />
        <p className="mt-1 text-xs text-ink-3">{labels.emailNote}</p>
      </div>
      {hasPassword && emailChanged && (
        <div><Label htmlFor="profile-password">{labels.currentPassword} *</Label><PasswordInput id="profile-password" name="currentPassword" required autoComplete="current-password" /></div>
      )}
      <div><Label htmlFor="profile-phone">{labels.phone}</Label><Input key={phone} id="profile-phone" name="phone" type="tel" defaultValue={phone} placeholder="+971501234567" autoComplete="tel" className="w-full" /></div>
      {state?.error && <p role="alert" className="rounded-field bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      {state?.success && <p role="status" className="rounded-field bg-success-soft px-3 py-2 text-sm text-success">{labels.saved}</p>}
      <Button type="submit" disabled={pending} className="w-full">{pending ? labels.saving : labels.save}</Button>
    </form>
  );
}
