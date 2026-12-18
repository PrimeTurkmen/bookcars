import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/platform/security/rate-limit";
import { completeSigning } from "@/modules/rental/signing";

/** Customer signs the contract. Authorised by the link token inside completeSigning (verifySigningToken). */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const ip = clientIp(req);
  const limited = rateLimit({ key: `sign:${ip}`, limit: 10, windowMs: 60_000 });
  if (!limited.ok) return NextResponse.json({ error: "Too many attempts. Wait a minute and try again." }, { status: 429 });
  const { token } = await params;
  let body: { signature?: unknown; name?: unknown; accepted?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  try {
    const result = await completeSigning(token, {
      signatureDataUrl: typeof body.signature === "string" ? body.signature : "",
      signerName: typeof body.name === "string" ? body.name : "",
      accepted: body.accepted === true,
      ip: ip === "unknown" ? null : ip,
      userAgent: req.headers.get("user-agent"),
    });
    return NextResponse.json({ ok: true, signedAt: result.signedAt.toISOString() });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Signing failed" }, { status: 409 });
  }
}
