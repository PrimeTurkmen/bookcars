// Money lines of a car (vehicle_money). Plain module: imported by the server
// queries/actions and by the client form alike.

export type MoneyDirection = "expense" | "income";

export const EXPENSE_CATEGORIES = [
  { key: "delivery", label: "Delivery / collection", ru: "Доставка / забор" },
  { key: "wash", label: "Wash", ru: "Мойка" },
  { key: "fuel", label: "Fuel", ru: "Заправка" },
  { key: "service", label: "Service / maintenance", ru: "Сервис / ТО" },
  { key: "repair", label: "Repair", ru: "Ремонт" },
  { key: "tyres", label: "Tyres", ru: "Шины" },
  { key: "accident", label: "Accident", ru: "ДТП" },
  { key: "damage", label: "Small damage after rental", ru: "Повреждения после аренды" },
  { key: "salik_parking", label: "Salik / parking (company)", ru: "Salik / парковки (компания)" },
  { key: "fines", label: "Fines paid by company", ru: "Штрафы за счёт компании" },
  { key: "insurance", label: "Insurance", ru: "Страховка" },
  { key: "registration", label: "Registration / Mulkiya", ru: "Регистрация" },
  { key: "commission", label: "Commission / agent", ru: "Комиссия" },
  { key: "other_expense", label: "Other expense", ru: "Прочий расход" },
] as const;

export const INCOME_CATEGORIES = [
  { key: "damage_recovery", label: "Damage paid by client", ru: "Повреждения — оплатил клиент" },
  { key: "extra_km", label: "Extra km", ru: "Перепробег" },
  { key: "fuel_charge", label: "Fuel charged", ru: "Топливо — доплата клиента" },
  { key: "late_return", label: "Late return", ru: "Поздний возврат" },
  { key: "delivery_fee", label: "Delivery fee", ru: "Оплата доставки" },
  { key: "other_income", label: "Other income", ru: "Прочий приход" },
] as const;

const ALL = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES] as const;

export function categoryLabel(key: string): string {
  const c = ALL.find((x) => x.key === key);
  return c ? `${c.label} · ${c.ru}` : key;
}

export function isCategory(direction: MoneyDirection, key: string): boolean {
  return (direction === "expense" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).some((c) => c.key === key);
}
