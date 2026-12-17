"use client";

import { useLang } from "@/platform/i18n/client";
import { authText, type AuthText } from "./ru";

/** Client hook: auth / shared chrome strings in the viewer's language. */
export function useAuthText(): AuthText {
  return authText(useLang());
}
