"use client";

import { useEffect, useRef, useState } from "react";

/** Contract viewer, signature pad and consent for the customer. Works with a finger on a phone. */
export function SignContract({ token, customerName }: { token: string; customerName: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);
  const [name, setName] = useState(customerName);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = Math.max(2, window.devicePixelRatio || 1);
    canvas.width = canvas.clientWidth * ratio;
    canvas.height = canvas.clientHeight * ratio;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0b1f6b";
  }, []);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  function start(event: React.PointerEvent<HTMLCanvasElement>) {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    const p = point(event);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  }
  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const p = point(event);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    setHasInk(true);
  }
  function end() {
    drawing.current = false;
  }
  function clear() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    setHasInk(false);
  }

  async function sign() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/sign/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signature: canvas.toDataURL("image/png"), name, accepted }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error ?? "Signing failed");
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Signing failed");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return <div className="mt-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800"><p className="font-semibold">Thank you — the contract is signed.</p><p className="mt-1">RMA Car Rental has received your signed contract. You can close this page.</p></div>;
  }

  return (
    <div className="mt-5 space-y-4">
      <div>
        <div className="mb-1 flex items-center justify-between text-sm">
          <span className="font-medium">Your contract</span>
          <a href={`/api/sign/${token}/contract`} target="_blank" rel="noreferrer" className="font-medium text-blue-700 underline">Open PDF</a>
        </div>
        {/* An image of the exact PDF: phones do not render a PDF inside a page. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- token-authorised, never cached */}
        <a href={`/api/sign/${token}/contract`} target="_blank" rel="noreferrer"><img src={`/api/sign/${token}/contract?as=image`} alt="Your rental contract" className="w-full rounded-xl border border-slate-200 bg-white" /></a>
        <p className="mt-1 text-xs text-slate-500">Tap the contract to open the PDF and zoom in.</p>
      </div>
      <div>
        <label htmlFor="signer-name" className="mb-1 block text-sm font-medium">Full name, as in your ID</label>
        <input id="signer-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base" />
      </div>
      <div>
        <div className="mb-1 flex items-center justify-between text-sm">
          <span className="font-medium">Sign here with your finger</span>
          <button type="button" onClick={clear} className="font-medium text-blue-700 underline">Clear</button>
        </div>
        <canvas ref={canvasRef} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} className="h-44 w-full touch-none rounded-xl border-2 border-dashed border-slate-300 bg-white" />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-1 h-4 w-4" />
        <span>I have read the contract above, the details are correct, and I agree to its terms and conditions.</span>
      </label>
      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <button type="button" onClick={sign} disabled={busy || !hasInk || !accepted || name.trim().length < 3} className="w-full rounded-xl bg-blue-700 px-4 py-3 text-base font-semibold text-white disabled:opacity-40">
        {busy ? "Signing…" : "Sign contract"}
      </button>
    </div>
  );
}
