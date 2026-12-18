import { eq } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import { KeyRound, UserRound } from "lucide-react";
import { db } from "@/platform/db/client";
import { user } from "@/platform/db/schema";
import { auth } from "@/platform/auth";
import { Card, PageHeader } from "@/components/ui";
import { PLATFORM_NAME } from "@/platform/brand";
import { getServerLang } from "@/platform/i18n/lang";
import { t } from "@/platform/i18n/dict";
import ProfileForm from "./ProfileForm";

export const dynamic = "force-dynamic";

// Outside [tenantSlug], like /account/password: a person's own details are not tenant data.
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  const lang = await getServerLang();
  const [u] = await db.select({ name: user.name, email: user.email, phone: user.phone, password: user.password }).from(user).where(eq(user.id, session.user.id)).limit(1);
  if (!u) redirect("/login");

  return (
    <main className="flex min-h-screen flex-col bg-gradient-to-br from-canvas to-brand-50">
      <header className="flex items-center justify-between px-6 py-4">
        <span className="text-sm font-semibold tracking-wide text-ink">{PLATFORM_NAME}</span>
        <Link href={safeNext} className="text-sm text-ink-3 transition-colors hover:text-ink">{t(lang, "account.back")}</Link>
      </header>
      <div className="flex flex-1 items-start justify-center px-4 py-8">
        <div className="w-full max-w-md">
          <PageHeader title={t(lang, "account.title")} subtitle={t(lang, "account.subtitle")} icon={<UserRound className="h-4.5 w-4.5" />} />
          <Card className="p-6">
            <ProfileForm
              name={u.name ?? ""}
              email={u.email}
              phone={u.phone ?? ""}
              hasPassword={Boolean(u.password)}
              labels={{
                name: t(lang, "account.name"), email: t(lang, "account.email"), phone: t(lang, "account.phone"),
                currentPassword: t(lang, "account.currentPassword"), save: t(lang, "account.save"), saving: t(lang, "account.saving"),
                saved: t(lang, "account.saved"), emailNote: t(lang, "account.emailNote"),
              }}
            />
          </Card>
          <Link href={`/account/password?next=${encodeURIComponent("/account")}`} className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-brand-700 hover:underline">
            <KeyRound className="h-4 w-4" /> {t(lang, u.password ? "account.changePassword" : "account.setPassword")}
          </Link>
        </div>
      </div>
    </main>
  );
}
