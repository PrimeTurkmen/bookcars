"use client";

import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_LANG, type Lang } from "./dict";

/**
 * Inline RU/EN pairs for client components: `const tr = useTr();` then
 * `tr("Save", "Сохранить")`. The language comes from the tenant layout (cookie),
 * so the whole staff UI flips with the switcher. Use this for screen text; keep
 * the keyed DICT for strings shared by several screens (navigation).
 */
const LangContext = createContext<Lang>(DEFAULT_LANG);

export function LangProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

export function useLang(): Lang {
  return useContext(LangContext);
}

export type Tr = (en: string, ru: string) => string;

export function useTr(): Tr {
  const lang = useContext(LangContext);
  return (en, ru) => (lang === "ru" ? ru : en);
}
