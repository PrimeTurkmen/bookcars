"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Search, LogOut } from "lucide-react";
import { hostAgnosticSignOut } from "@/lib/auth/host-agnostic-sign-out";
import ThemeToggle from "@/components/theme/ThemeToggle";
import LanguageSwitcher from "@/components/layout/LanguageSwitcher";
import type { Lang } from "@/platform/i18n/dict";

/** Human titles for the first path segment under /[tenantSlug]. */
// RU titles — owner feedback 2026-07-23 (no EN/RU mix in the chrome).
const SECTION_TITLES: Record<string, { en: string; ru: string }> = {
  "": { en: "Overview", ru: "Обзор" },
  rent: { en: "Rent", ru: "Аренда" },
  my: { en: "My Day", ru: "Мой день" },
  monitor: { en: "Monitor", ru: "Монитор" },
  board: { en: "Lead board", ru: "Доска лидов" },
  crm: { en: "CRM", ru: "Воронка" },
  deals: { en: "Deals", ru: "Сделки" },
  watchers: { en: "Watchers", ru: "Наблюдатели" },
  pulse: { en: "Pulse", ru: "Пульс" },
  customers: { en: "Customers", ru: "Клиенты" },
  messages: { en: "Messages", ru: "Сообщения" },
  fleet: { en: "Fleet", ru: "Автопарк" },
  rentals: { en: "Rentals", ru: "Аренды" },
  leases: { en: "Leasing", ru: "Лизинг" },
  returns: { en: "Returns", ru: "Возвраты" },
  operations: { en: "Rental operations", ru: "Контроль аренды" },
  charges: { en: "Charges", ru: "Начисления" },
  fines: { en: "Fines & Salik", ru: "Штрафы и Salik" },
  contracts: { en: "Contracts", ru: "Договоры" },
  collections: { en: "Collections", ru: "Взыскание" },
  security: { en: "Security queue", ru: "Проверка безопасности" },
  tasks: { en: "Tasks", ru: "Задачи" },
  search: { en: "Search", ru: "Поиск" },
  settings: { en: "Settings", ru: "Настройки" },
  onboarding: { en: "Rental onboarding", ru: "Оформление аренды" },
};

export default function Topbar({ tenantSlug, lang = "ru" }: { tenantSlug: string; lang?: Lang }) {
  const pathname = usePathname();
  const { data: session } = useSession();

  const rest = pathname.replace(`/${tenantSlug}`, "").split("/").filter(Boolean);
  const tr = (en: string, ru: string) => (lang === "ru" ? ru : en);
  let title = (SECTION_TITLES[rest[0] ?? ""] ?? SECTION_TITLES[""])[lang];
  if (rest[0] === "fleet" && rest[1] === "availability") title = tr("Availability calendar", "Календарь занятости");
  if (rest[0] === "fleet" && rest[1] === "calendar") title = tr("Calendar", "Календарь");
  if (rest[0] === "onboarding" && rest[1] === "setup") title = tr("Workspace setup", "Настройка рабочего пространства");

  const user = session?.user;
  const display = user?.name || user?.email || "";
  const initial = (display || "?").slice(0, 1).toUpperCase();

  return (
    <header className="sticky top-0 z-20 flex h-[calc(3.5rem+env(safe-area-inset-top))] shrink-0 items-center gap-2 border-b border-line bg-surface/90 px-3 pl-16 pt-[env(safe-area-inset-top)] backdrop-blur sm:gap-3 lg:px-6 lg:pl-6">
      <h2 className="min-w-0 truncate text-[15px] font-semibold tracking-tight text-ink">
        {title}
      </h2>

      <div className="ml-auto flex items-center gap-2">
        <LanguageSwitcher lang={lang} compact />
        <div className="hidden sm:block"><ThemeToggle /></div>
        <Link
          href={`/${tenantSlug}/search`}
          className="flex h-11 w-11 items-center justify-center gap-2 rounded-field border border-line bg-surface px-2.5 text-sm text-ink-3 shadow-card transition-colors hover:border-brand-300 hover:text-ink-2 sm:w-56 sm:justify-start"
        >
          <Search className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden truncate sm:inline">{tr("Search: customers, plates…", "Поиск: клиенты, номера…")}</span>
        </Link>

        {user && (
          <div className="hidden items-center gap-2 pl-1 sm:flex">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white"
              title={display}
            >
              {initial}
            </span>
            <span className="hidden max-w-[140px] truncate text-sm font-medium text-ink-2 md:inline">
              {display}
            </span>
            <button
              onClick={() => hostAgnosticSignOut()}
              className="flex h-11 w-11 items-center justify-center rounded-field text-ink-3 transition-colors hover:bg-sunken hover:text-ink"
              title={tr("Sign out", "Выйти")}
              aria-label={tr("Sign out", "Выйти")}
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
