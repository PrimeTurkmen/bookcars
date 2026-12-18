import type { ReactNode } from "react";
import { LangProvider } from "@/platform/i18n/client";
import { getServerLang } from "@/platform/i18n/lang";

// The login doors sit outside the tenant layout, so they get the viewer's
// language (cookie, Russian by default) here.
export default async function LoginLayout({ children }: { children: ReactNode }) {
  const lang = await getServerLang();
  return <LangProvider lang={lang}>{children}</LangProvider>;
}
