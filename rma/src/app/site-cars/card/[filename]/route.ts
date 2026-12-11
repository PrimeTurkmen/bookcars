import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { CARD_RENDER_VERSION, frameWindow, normalizeFrame } from "@/modules/fleet/website";
import { clientIp, rateLimit } from "@/platform/security/rate-limit";

// The framed 4:3 card picture of a public website car photo. Public by design: it only ever
// reads the sanitized files in public/site-cars (same allowlist as the plain photo route).
const FILENAME = /^[a-zA-Z0-9][a-zA-Z0-9.-]*\.(jpg|png|webp)$/;
const CARD_WIDTH = 1200;
const CARD_HEIGHT = 900;

export const dynamic = "force-dynamic";

async function renderCard(source: Buffer, frame: ReturnType<typeof normalizeFrame>): Promise<Buffer> {
  const upright = await sharp(source).rotate().toBuffer();
  const meta = await sharp(upright).metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (!width || !height) throw new Error("Unreadable image");

  const view = frameWindow(width, height, frame);
  const scale = CARD_WIDTH / view.width;
  const drawnWidth = Math.max(1, Math.round(width * scale));
  const drawnHeight = Math.max(1, Math.round(height * scale));
  const offsetX = Math.round(-view.left * scale);
  const offsetY = Math.round(-view.top * scale);

  // The visible part of the scaled photo, clipped to the card.
  const cropLeft = Math.max(0, -offsetX);
  const cropTop = Math.max(0, -offsetY);
  const cropWidth = Math.min(drawnWidth - cropLeft, CARD_WIDTH - Math.max(0, offsetX));
  const cropHeight = Math.min(drawnHeight - cropTop, CARD_HEIGHT - Math.max(0, offsetY));
  const photo = await sharp(upright)
    .resize(drawnWidth, drawnHeight, { fit: "fill" })
    .extract({ left: cropLeft, top: cropTop, width: Math.max(1, cropWidth), height: Math.max(1, cropHeight) })
    .toBuffer();

  const left = Math.max(0, offsetX);
  const top = Math.max(0, offsetY);
  const right = Math.max(0, CARD_WIDTH - left - cropWidth);
  const bottom = Math.max(0, CARD_HEIGHT - top - cropHeight);
  if (left + top + right + bottom === 0) return sharp(photo).jpeg({ quality: 84, mozjpeg: true }).toBuffer();

  // Zoomed out: the photo does not reach the card edges. Continue its own edge pixels outwards
  // and soften them, so the join is invisible. (A separate blurred copy left visible bands; a
  // mirror repeated the car roof as a ghost when the car sits close to the photo edge.)
  const extended = await sharp(photo).extend({ top, bottom, left, right, extendWith: "copy" }).toBuffer();
  const soft = await sharp(extended).blur(20).toBuffer();
  return sharp(soft)
    .composite([{ input: photo, left, top }])
    .jpeg({ quality: 84, mozjpeg: true })
    .toBuffer();
}

export async function GET(request: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  if (!FILENAME.test(filename) || filename.includes("..")) return new Response("Not found", { status: 404 });
  const limit = rateLimit({ key: `site-car-card:${clientIp(request)}`, limit: 240, windowMs: 60_000 });
  if (!limit.ok) return new Response("Too many requests", { status: 429 });

  const query = new URL(request.url).searchParams;
  const frame = normalizeFrame({ x: query.get("x") ?? undefined, y: query.get("y") ?? undefined, zoom: query.get("z") ?? undefined });
  const root = path.join(process.cwd(), "public", "site-cars");
  const cacheDir = path.join(root, ".cards");
  const key = createHash("sha256").update(`v${CARD_RENDER_VERSION}|${filename}|${frame.x}|${frame.y}|${frame.zoom}`).digest("hex").slice(0, 32);
  const cached = path.join(cacheDir, `${key}.jpg`);
  const headers = {
    "Content-Type": "image/jpeg",
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  };

  try {
    return new Response(new Uint8Array(await readFile(cached)), { headers });
  } catch {
    // not rendered yet
  }
  try {
    const card = await renderCard(await readFile(path.join(root, filename)), frame);
    await mkdir(cacheDir, { recursive: true });
    await writeFile(cached, card).catch(() => {});
    return new Response(new Uint8Array(card), { headers });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
