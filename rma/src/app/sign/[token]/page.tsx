import type { Metadata } from "next";
import { verifySigningToken } from "@/modules/rental/signing";
import { SignContract } from "./SignContract";

export const metadata: Metadata = { title: "RMA Car Rental — sign your contract", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const dubai = (value: Date) => new Date(value.getTime() + 4 * 3_600_000).toISOString().slice(0, 16).replace("T", " ");
const dubaiDay = (value: Date) => { const [y, m, d] = new Date(value.getTime() + 4 * 3_600_000).toISOString().slice(0, 10).split("-"); return `${d}.${m}.${y}`; };

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-slate-100 px-4 py-6 text-slate-900">
      <div className="mx-auto w-full max-w-2xl">
        <p className="mb-4 text-center text-lg font-semibold tracking-tight">RMA Car Rental</p>
        <div className="rounded-2xl bg-white p-5 shadow-sm">{children}</div>
        <p className="mt-4 text-center text-xs text-slate-500">RMA Car Rental L.L.C S.O.C · Dubai</p>
      </div>
    </main>
  );
}

export default async function SignPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = await verifySigningToken(token);

  if (view.state === "signed") {
    return <Shell><h1 className="text-lg font-semibold">Contract signed</h1><p className="mt-2 text-sm text-slate-600">This contract was signed{view.signerName ? ` by ${view.signerName}` : ""}{view.signedAt ? ` on ${dubai(view.signedAt)} (Dubai time)` : ""}. Nothing more is needed from you.</p></Shell>;
  }
  if (view.state !== "pending") {
    return <Shell><h1 className="text-lg font-semibold">{view.state === "expired" ? "This link has expired" : "This link is not valid"}</h1><p className="mt-2 text-sm text-slate-600">Please ask RMA Car Rental to send you a new signing link.</p></Shell>;
  }
  return (
    <Shell>
      <h1 className="text-lg font-semibold">Rental contract</h1>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <div><dt className="text-slate-500">Renter</dt><dd className="font-medium">{view.customerName}</dd></div>
        <div><dt className="text-slate-500">Car</dt><dd className="font-medium">{view.car} · {view.plate}</dd></div>
        <div><dt className="text-slate-500">From</dt><dd className="font-medium tabular-nums">{dubaiDay(view.startDate)}</dd></div>
        <div><dt className="text-slate-500">To</dt><dd className="font-medium tabular-nums">{dubaiDay(view.returnDate)}</dd></div>
        <div><dt className="text-slate-500">Total</dt><dd className="font-medium tabular-nums">{view.total.toLocaleString("en-US")} AED</dd></div>
        <div><dt className="text-slate-500">Deposit</dt><dd className="font-medium tabular-nums">{view.deposit.toLocaleString("en-US")} AED</dd></div>
      </dl>
      <SignContract token={token} customerName={view.customerName} />
    </Shell>
  );
}
