import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/platform/security/rate-limit";
import { unsignedContractForToken } from "@/modules/rental/signing";
import { renderPdfFirstPage } from "@/lib/pdf/render-pdf";

/** The unsigned contract, shown inside the signing page. Authorised by the link token (verifySigningToken). */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const limited = rateLimit({ key: `sign-pdf:${clientIp(req)}`, limit: 30, windowMs: 60_000 });
  if (!limited.ok) return new NextResponse("Too many requests", { status: 429 });
  const { token } = await params;
  const bytes = await unsignedContractForToken(token).catch(() => null);
  if (!bytes) return new NextResponse("Not found", { status: 404 });
  if (new URL(req.url).searchParams.get("as") === "image") {
    const png = await renderPdfFirstPage(bytes);
    if (!png) return new NextResponse("Preview unavailable", { status: 503 });
    return new NextResponse(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
  }
  return new NextResponse(new Uint8Array(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="rma-rental-contract.pdf"', "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
  });
}
