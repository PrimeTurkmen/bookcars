import Link from "next/link";
import { Table, TH, TD } from "@/components/ui";
import { categoryLabel } from "@/modules/finance/categories";
import type { MoneyLine } from "@/modules/finance/queries";
import { DeleteMoneyButton } from "./MoneyForm";

export const aed = (n: number) => `${Math.round(n).toLocaleString("en-US")} AED`;
const day = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" });

export function MoneyLines({ lines, tenantSlug, showCar }: { lines: MoneyLine[]; tenantSlug: string; showCar: boolean }) {
  if (!lines.length) return <p className="p-4 text-sm text-ink-3">No lines yet.</p>;
  return (
    <div className="overflow-x-auto">
      <Table>
        <thead>
          <tr>
            <TH>Date</TH>
            {showCar && <TH>Car</TH>}
            <TH>Category</TH>
            <TH className="text-right">Amount</TH>
            <TH>Note</TH>
            <TH>By</TH>
            <TH />
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id} className="transition-colors hover:bg-sunken/50">
              <TD className="whitespace-nowrap tnum">{day(l.occurredOn)}</TD>
              {showCar && (
                <TD className="whitespace-nowrap">
                  <Link href={`/${tenantSlug}/fleet/${l.vehicleId}`} className="hover:text-brand-700 hover:underline">
                    <span className="font-mono text-xs">{l.plate}</span> {l.car}
                  </Link>
                </TD>
              )}
              <TD className="whitespace-nowrap text-xs">{categoryLabel(l.category)}</TD>
              <TD className={`whitespace-nowrap text-right font-semibold tnum ${l.direction === "expense" ? "text-danger" : "text-success"}`}>
                {l.direction === "expense" ? "−" : "+"}{aed(l.amount)}
              </TD>
              <TD className="max-w-[280px] truncate text-xs text-ink-2" title={l.note ?? undefined}>{l.note ?? "—"}</TD>
              <TD className="whitespace-nowrap text-xs text-ink-3">{l.createdBy ?? l.source}</TD>
              <TD><DeleteMoneyButton tenantSlug={tenantSlug} id={l.id} /></TD>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
