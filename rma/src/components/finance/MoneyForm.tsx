"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Label, Select } from "@/components/ui";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, type MoneyDirection } from "@/modules/finance/categories";
import { addVehicleMoney, deleteVehicleMoney } from "@/modules/finance/actions";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });

/** Add an expense / income line to a car (car picker hidden on the car card). */
export function MoneyForm({
  tenantSlug,
  vehicles,
  vehicleId,
}: {
  tenantSlug: string;
  vehicles?: { id: string; label: string }[];
  vehicleId?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [direction, setDirection] = useState<MoneyDirection>("expense");
  const [car, setCar] = useState(vehicleId ?? "");
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const cats = direction === "expense" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    start(async () => {
      const res = await addVehicleMoney(tenantSlug, { vehicleId: car, direction, category, amount: Number(amount), occurredOn: date, note });
      if (!res.ok) { setMsg({ ok: false, text: res.error }); return; }
      setMsg({ ok: true, text: "Saved" });
      setAmount(""); setNote(""); setCategory("");
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6">
      <div className="col-span-2 sm:col-span-3 lg:col-span-6 flex gap-2">
        {(["expense", "income"] as const).map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => { setDirection(d); setCategory(""); }}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${direction === d
              ? d === "expense" ? "border-danger bg-danger/10 text-danger" : "border-success bg-success/10 text-success"
              : "border-line text-ink-2"}`}
          >
            {d === "expense" ? "− Expense · Расход" : "+ Income · Приход"}
          </button>
        ))}
      </div>
      {!vehicleId && (
        <div className="col-span-2">
          <Label htmlFor="mf-car">Car</Label>
          <Select id="mf-car" value={car} onChange={(e) => setCar(e.target.value)} className="w-full" required>
            <option value="">— choose —</option>
            {vehicles?.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
          </Select>
        </div>
      )}
      <div className="col-span-2 sm:col-span-1 lg:col-span-1">
        <Label htmlFor="mf-cat">Category</Label>
        <Select id="mf-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="w-full" required>
          <option value="">— choose —</option>
          {cats.map((c) => <option key={c.key} value={c.key}>{c.label} · {c.ru}</option>)}
        </Select>
      </div>
      <div>
        <Label htmlFor="mf-amt">Amount, AED</Label>
        <Input id="mf-amt" type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full" required />
      </div>
      <div>
        <Label htmlFor="mf-date">Date</Label>
        <Input id="mf-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full" required />
      </div>
      <div className={vehicleId ? "col-span-2 sm:col-span-3 lg:col-span-2" : "col-span-2 sm:col-span-3 lg:col-span-1"}>
        <Label htmlFor="mf-note">Note</Label>
        <Input id="mf-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. after rental of …" className="w-full" />
      </div>
      <div className="col-span-2 sm:col-span-3 lg:col-span-6 flex items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Add"}</Button>
        {msg && <span className={`text-xs ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</span>}
      </div>
    </form>
  );
}

export function DeleteMoneyButton({ tenantSlug, id }: { tenantSlug: string; id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!confirm("Delete this line?")) return;
        start(async () => { await deleteVehicleMoney(tenantSlug, id); router.refresh(); });
      }}
      className="text-xs text-ink-3 hover:text-danger"
      title="Delete"
    >
      {pending ? "…" : "✕"}
    </button>
  );
}
