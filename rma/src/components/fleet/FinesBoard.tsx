"use client";

import { useState } from "react";
import { Siren, RefreshCw, CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";
import { checkVehicleFines, type FinesCheckResult } from "@/app/(tenant)/[tenantSlug]/fines/actions";
import type { RtaFine } from "@/platform/integrations/rta/client";
import { useTr } from "@/platform/i18n/client";

function ruPlural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

type VehicleRow = { id: string; plate: string; label: string; checkable: boolean };
type State = { status: "idle" | "loading" | "done" | "error"; data?: FinesCheckResult };

export function FinesBoard({ tenantId, vehicles }: { tenantId: string; vehicles: VehicleRow[] }) {
  const [states, setStates] = useState<Record<string, State>>({});
  const [checkingAll, setCheckingAll] = useState(false);
  const tr = useTr();
  const finesWord = (n: number) => tr(`fine${n === 1 ? "" : "s"}`, ruPlural(n, "штраф", "штрафа", "штрафов"));

  async function check(id: string) {
    setStates((s) => ({ ...s, [id]: { status: "loading" } }));
    try {
      const data = await checkVehicleFines(tenantId, id);
      setStates((s) => ({ ...s, [id]: { status: data.ok ? "done" : "error", data } }));
    } catch (e) {
      setStates((s) => ({
        ...s,
        [id]: { status: "error", data: { ok: false, error: e instanceof Error ? e.message : tr("failed", "не удалось проверить") } },
      }));
    }
  }

  async function checkAll() {
    setCheckingAll(true);
    for (const v of vehicles.filter((x) => x.checkable)) {
      await check(v.id); // sequential — be polite to the RTA gateway
    }
    setCheckingAll(false);
  }

  const totalFines = Object.values(states).reduce((n, s) => {
    return n + (s.data?.ok ? s.data.result.fines.length : 0);
  }, 0);
  const totalAed = Object.values(states).reduce((n, s) => {
    return n + (s.data?.ok ? s.data.result.totalAmount : 0);
  }, 0);

  return (
    <div className="space-y-4">
      {/* Salik strip — honest status, not a dead page */}
      <div className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 text-sm">
        <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
          <Siren className="h-4 w-4 text-brand-600" /> {tr("Salik tolls", "Проезды Salik")}
        </span>
        <span className="text-ink-2">
          {tr(
            "Use Charges for assigned Salik records, payments and statements. The Salik feed needs the account configured on the server; the RTA lookup below checks real plates.",
            "Проезды Salik, оплаты и отчёты — в разделе «Начисления». Для загрузки Salik на сервере нужен аккаунт Salik. Проверка RTA ниже работает по настоящим номерам машин.",
          )}
        </span>
        <button
          type="button"
          onClick={checkAll}
          disabled={checkingAll}
          className="ml-auto inline-flex items-center gap-1.5 rounded-field bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
        >
          {checkingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          {tr("Check all cars (RTA)", "Проверить все машины (RTA)")}
        </button>
      </div>

      {totalFines > 0 && (
        <div className="rounded-card border border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {totalFines} {tr(`open fine${totalFines === 1 ? "" : "s"}`, ruPlural(totalFines, "неоплаченный штраф", "неоплаченных штрафа", "неоплаченных штрафов"))} · {tr(`${totalAed.toLocaleString("en-AE")} AED total`, `всего ${totalAed.toLocaleString("en-AE")} AED`)}
        </div>
      )}

      <div className="space-y-3">
        {vehicles.map((v) => {
          const st = states[v.id] ?? { status: "idle" as const };
          return (
            <div key={v.id} className="rounded-card border border-line bg-surface">
              <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink tnum">{v.plate}</div>
                  <div className="text-xs text-ink-3">{v.label}</div>
                </div>
                <div className="ml-auto flex items-center gap-2">
                  {st.status === "done" && st.data?.ok && (
                    st.data.result.fines.length === 0 ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700">
                        <CheckCircle2 className="h-4 w-4" /> {tr("No open fines", "Штрафов нет")}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600">
                        <AlertTriangle className="h-4 w-4" />
                        {st.data.result.fines.length} {finesWord(st.data.result.fines.length)} ·{" "}
                        {st.data.result.totalAmount.toLocaleString("en-AE")} AED
                      </span>
                    )
                  )}
                  {st.status === "error" && (
                    <span className="text-xs text-amber-700">{st.data && !st.data.ok ? st.data.error : tr("failed", "не удалось проверить")}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => check(v.id)}
                    disabled={!v.checkable || st.status === "loading"}
                    className="inline-flex items-center gap-1.5 rounded-field border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-2 hover:bg-sunken hover:text-ink disabled:opacity-40"
                    title={v.checkable ? tr("Check RTA payable fines", "Проверить штрафы RTA к оплате") : tr("Plate format not checkable via RTA", "Номер такого формата в RTA проверить нельзя")}
                  >
                    {st.status === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                    {tr("Check RTA", "Проверить RTA")}
                  </button>
                </div>
              </div>
              {st.status === "done" && st.data?.ok && st.data.result.fines.length > 0 && (
                <table className="w-full border-t border-line-soft text-xs">
                  <thead>
                    <tr className="text-left text-ink-3">
                      <th className="px-4 py-2 font-medium">{tr("Date", "Дата")}</th>
                      <th className="px-4 py-2 font-medium">{tr("Description", "Описание")}</th>
                      <th className="px-4 py-2 font-medium">{tr("Source", "Источник")}</th>
                      <th className="px-4 py-2 font-medium">{tr("Ref №", "Номер")}</th>
                      <th className="px-4 py-2 text-right font-medium">AED</th>
                      <th className="px-4 py-2 text-right font-medium">{tr("Points", "Баллы")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {st.data.result.fines.map((f: RtaFine) => (
                      <tr key={f.referenceNo} className="border-t border-line-soft text-ink-2">
                        <td className="px-4 py-2 tnum">{f.ticketDate.slice(0, 10)}</td>
                        <td className="px-4 py-2">{f.description}</td>
                        <td className="px-4 py-2">{f.source}</td>
                        <td className="px-4 py-2 tnum">{f.referenceNo}</td>
                        <td className="px-4 py-2 text-right font-semibold text-red-600 tnum">{f.amount.toLocaleString("en-AE")}</td>
                        <td className="px-4 py-2 text-right tnum">{f.blackPoints}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
