import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/platform/auth";
import { getTenantBySlug } from "@/platform/auth/tenant";
import { requireRoleForTenant } from "@/platform/auth/authorization";
import { getFleetPnl, getMoneyLines, getMoneyVehicles, type Period } from "@/modules/finance/queries";
import { EXPENSE_CATEGORIES, categoryLabel } from "@/modules/finance/categories";
import { MoneyForm } from "@/components/finance/MoneyForm";
import { MoneyLines, aed } from "@/components/finance/MoneyLines";
import { Card, CardHeader, PageHeader, StatCard, Table, TH, TD, cx } from "@/components/ui";

export const dynamic = "force-dynamic";

// Per-car accounting (Artem, 2026-11-19): every car's income and expenses —
// delivery, wash, fuel, service, accidents, damage after rentals — and the
// company total for the period.

const FIN_ROLES = ["finance", "fleet", "technical", "security", "general_manager", "sales_manager"] as const;

/** Column groups of the per-car table. */
const GROUPS: { label: string; keys: string[] }[] = [
  { label: "Delivery", keys: ["delivery"] },
  { label: "Wash", keys: ["wash"] },
  { label: "Fuel", keys: ["fuel"] },
  { label: "Service / repair", keys: ["service", "repair", "tyres"] },
  { label: "Accident / damage", keys: ["accident", "damage"] },
];
const GROUPED = new Set(GROUPS.flatMap((g) => g.keys));

function dubaiToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });
}

function periodOf(sp: { p?: string; from?: string; to?: string }): Period & { key: string; label: string } {
  const today = dubaiToday();
  const [y, m] = today.split("-").map(Number);
  const iso = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, "0")}-01`;
  const valid = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
  if (valid(sp.from) || valid(sp.to)) return { key: "custom", label: "Custom", from: valid(sp.from), to: valid(sp.to) };
  switch (sp.p) {
    case "last": {
      const ly = m === 1 ? y - 1 : y, lm = m === 1 ? 12 : m - 1;
      return { key: "last", label: "Last month", from: iso(ly, lm), to: iso(y, m) };
    }
    case "year": return { key: "year", label: `${y}`, from: `${y}-01-01`, to: `${y + 1}-01-01` };
    case "all": return { key: "all", label: "All time", from: null, to: null };
    default: return { key: "month", label: "This month", from: iso(y, m), to: m === 12 ? iso(y + 1, 1) : iso(y, m + 1) };
  }
}

export default async function FinancePage({
  params,
  searchParams,
}: {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ p?: string; from?: string; to?: string; sort?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { tenantSlug } = await params;
  const sp = await searchParams;
  const t = await getTenantBySlug(tenantSlug);
  if (!t) notFound();
  try {
    await requireRoleForTenant(t.id, [...FIN_ROLES]);
  } catch {
    return <main className="p-6 text-sm text-ink-2">Finance is available to the accountant, fleet and managers.</main>;
  }

  const period = periodOf(sp);
  const [{ cars, totals }, lines, vehicles] = await Promise.all([
    getFleetPnl(t.id, period),
    getMoneyLines(t.id, period),
    getMoneyVehicles(t.id),
  ]);
  const sort = sp.sort === "profit" || sp.sort === "expenses" || sp.sort === "income" ? sp.sort : "car";
  const shown = [...cars].filter((c) => c.rentalIncome || c.otherIncome || c.expenses || c.status !== "sold");
  if (sort === "profit") shown.sort((a, b) => a.profit - b.profit);
  if (sort === "expenses") shown.sort((a, b) => b.expenses - a.expenses);
  if (sort === "income") shown.sort((a, b) => b.rentalIncome + b.otherIncome - (a.rentalIncome + a.otherIncome));
  const income = totals.rentalIncome + totals.otherIncome;
  const q = (extra: Record<string, string>) => {
    const u = new URLSearchParams();
    if (period.key === "custom") { if (period.from) u.set("from", period.from); if (period.to) u.set("to", period.to); }
    else if (period.key !== "month") u.set("p", period.key);
    for (const [k, v] of Object.entries(extra)) u.set(k, v);
    const s = u.toString();
    return `/${tenantSlug}/finance${s ? `?${s}` : ""}`;
  };
  const other = (byCat: Record<string, number>) => Object.entries(byCat).filter(([k]) => !GROUPED.has(k)).reduce((s, [, v]) => s + v, 0);
  const grp = (byCat: Record<string, number>, keys: string[]) => keys.reduce((s, k) => s + (byCat[k] ?? 0), 0);

  return (
    <main className="p-6">
      <PageHeader title="Finance — cars income & expenses" subtitle="Приход и расход по каждой машине и итог по компании" />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {[["month", "This month"], ["last", "Last month"], ["year", "This year"], ["all", "All time"]].map(([k, l]) => (
          <Link
            key={k}
            href={`/${tenantSlug}/finance${k === "month" ? "" : `?p=${k}`}`}
            className={cx("rounded-full border px-3 py-1 text-xs font-semibold",
              period.key === k ? "border-brand-500 bg-brand-500/10 text-brand-700" : "border-line text-ink-2 hover:border-brand-300")}
          >
            {l}
          </Link>
        ))}
        <form className="ml-auto flex items-center gap-2 text-xs" action={`/${tenantSlug}/finance`}>
          <input type="date" name="from" defaultValue={period.from ?? ""} className="h-8 rounded-field border border-line bg-surface px-2" />
          <span className="text-ink-3">→</span>
          <input type="date" name="to" defaultValue={period.to ?? ""} className="h-8 rounded-field border border-line bg-surface px-2" />
          <button className="h-8 rounded-field border border-line px-3 font-semibold text-ink-2 hover:border-brand-300">Apply</button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Income" value={aed(income)} hint={`Rentals ${aed(totals.rentalIncome)} · other ${aed(totals.otherIncome)}`} tone="emerald" />
        <StatCard label="Expenses" value={aed(totals.expenses)} hint={`${lines.filter((l) => l.direction === "expense").length} lines`} tone="rose" />
        <StatCard label="Profit" value={aed(totals.profit)} hint={income ? `Margin ${Math.round((totals.profit / income) * 100)}%` : undefined} tone={totals.profit >= 0 ? "emerald" : "rose"} />
        <StatCard label="Days on rent" value={totals.rentalDays.toLocaleString("en-US")} hint={`${shown.length} cars · ${period.label}`} />
      </div>

      <Card className="mt-6">
        <CardHeader title="Add expense / income · Добавить расход / приход" />
        <MoneyForm tenantSlug={tenantSlug} vehicles={vehicles} />
      </Card>

      <Card className="mt-6 overflow-hidden">
        <CardHeader
          title={`By car — ${period.label}`}
          count={shown.length}
          action={
            <div className="flex gap-2 text-xs">
              {[["car", "Car"], ["profit", "Lowest profit"], ["expenses", "Most expenses"], ["income", "Most income"]].map(([k, l]) => (
                <Link key={k} href={q(k === "car" ? {} : { sort: k })} className={cx(sort === k ? "font-semibold text-brand-700" : "text-ink-3 hover:text-ink")}>{l}</Link>
              ))}
            </div>
          }
        />
        <div className="overflow-x-auto">
          <Table>
            <thead>
              <tr>
                <TH>Car</TH>
                <TH className="text-right">Days</TH>
                <TH className="text-right">Rental income</TH>
                <TH className="text-right">Other income</TH>
                {GROUPS.map((g) => <TH key={g.label} className="text-right">{g.label}</TH>)}
                <TH className="text-right">Other exp.</TH>
                <TH className="text-right">Expenses</TH>
                <TH className="text-right">Profit</TH>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.vehicleId} className="transition-colors hover:bg-sunken/50">
                  <TD className="whitespace-nowrap">
                    <Link href={`/${tenantSlug}/fleet/${c.vehicleId}`} className="hover:text-brand-700 hover:underline">
                      <span className="font-mono text-xs">{c.plate}</span> {c.car}
                    </Link>
                    {c.company && <span className="block text-[11px] text-ink-3">{c.company}</span>}
                  </TD>
                  <TD className="text-right tnum">{c.rentalDays || "—"}</TD>
                  <TD className="whitespace-nowrap text-right tnum">{c.rentalIncome ? aed(c.rentalIncome) : "—"}</TD>
                  <TD className="whitespace-nowrap text-right tnum">{c.otherIncome ? aed(c.otherIncome) : "—"}</TD>
                  {GROUPS.map((g) => {
                    const v = grp(c.byCategory, g.keys);
                    return <TD key={g.label} className="whitespace-nowrap text-right tnum text-ink-2">{v ? aed(v) : "—"}</TD>;
                  })}
                  <TD className="whitespace-nowrap text-right tnum text-ink-2">{other(c.byCategory) ? aed(other(c.byCategory)) : "—"}</TD>
                  <TD className="whitespace-nowrap text-right font-medium tnum text-danger">{c.expenses ? aed(c.expenses) : "—"}</TD>
                  <TD className={cx("whitespace-nowrap text-right font-semibold tnum", c.profit < 0 ? "text-danger" : "text-success")}>{aed(c.profit)}</TD>
                </tr>
              ))}
              <tr className="border-t-2 border-line bg-sunken/40 font-semibold">
                <TD>Total</TD>
                <TD className="text-right tnum">{totals.rentalDays}</TD>
                <TD className="whitespace-nowrap text-right tnum">{aed(totals.rentalIncome)}</TD>
                <TD className="whitespace-nowrap text-right tnum">{aed(totals.otherIncome)}</TD>
                {GROUPS.map((g) => <TD key={g.label} className="whitespace-nowrap text-right tnum">{aed(grp(totals.byCategory, g.keys))}</TD>)}
                <TD className="whitespace-nowrap text-right tnum">{aed(other(totals.byCategory))}</TD>
                <TD className="whitespace-nowrap text-right tnum text-danger">{aed(totals.expenses)}</TD>
                <TD className={cx("whitespace-nowrap text-right tnum", totals.profit < 0 ? "text-danger" : "text-success")}>{aed(totals.profit)}</TD>
              </tr>
            </tbody>
          </Table>
        </div>
      </Card>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[320px_1fr]">
        <Card className="overflow-hidden">
          <CardHeader title="Expenses by category" />
          <ul className="divide-y divide-line-soft text-sm">
            {EXPENSE_CATEGORIES.filter((c) => totals.byCategory[c.key]).map((c) => (
              <li key={c.key} className="flex justify-between gap-3 px-4 py-2">
                <span className="text-ink-2">{categoryLabel(c.key)}</span>
                <span className="font-medium tnum">{aed(totals.byCategory[c.key])}</span>
              </li>
            ))}
            {!Object.keys(totals.byCategory).length && <li className="px-4 py-3 text-ink-3">No expenses in this period.</li>}
          </ul>
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title={`Journal — ${period.label}`} count={lines.length} />
          <MoneyLines lines={lines} tenantSlug={tenantSlug} showCar />
        </Card>
      </div>
      <p className="mt-3 text-xs text-ink-3">
        Rental income is counted by days on rent inside the period (a rental crossing months is split). Fines and Salik paid by clients are not income.
      </p>
    </main>
  );
}
