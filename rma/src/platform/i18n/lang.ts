import "server-only";
import { cookies } from "next/headers";
import { DEFAULT_LANG, LANGS, LANG_COOKIE, type Lang } from "./dict";

/** Read the viewer's language from the cookie (server components). */
export async function getServerLang(): Promise<Lang> {
  const c = (await cookies()).get(LANG_COOKIE)?.value;
  return LANGS.includes(c as Lang) ? (c as Lang) : DEFAULT_LANG;
}

/** Inline RU/EN pairs for server components and actions: `const tr = await getServerTr();`. */
export async function getServerTr(): Promise<(en: string, ru: string) => string> {
  const lang = await getServerLang();
  return (en, ru) => (lang === "ru" ? ru : en);
}
