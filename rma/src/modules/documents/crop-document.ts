import "server-only";
import sharp from "sharp";

/**
 * Cut a document photo down to the card itself. Customers usually send a phone
 * screenshot: a light card (or both faces, stacked) on a dark viewer background with
 * app chrome above and below. The card is found as the block of bright rows and
 * columns. When there is no clear dark surround (a photo on a desk, a scan) the image
 * is returned unchanged, so a wrong guess can never cut part of the document away.
 */
export async function cropToDocument(bytes: Buffer): Promise<{ bytes: Buffer; cropped: boolean }> {
  const base = sharp(bytes).rotate();
  const meta = await base.clone().metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (width < 200 || height < 200) return { bytes, cropped: false };

  const W = 160;
  const H = Math.max(40, Math.round((height / width) * W));
  const grey = await base.clone().resize(W, H, { fit: "fill" }).greyscale().raw().toBuffer();
  const rowMean = Array.from({ length: H }, (_, y) => {
    let total = 0;
    for (let x = 0; x < W; x++) total += grey[y * W + x];
    return total / W;
  });
  const bright = (value: number) => value > 135;
  // First to last bright row, bridging thin dark gaps (the gutter between two card faces).
  const band = longestRun(rowMean.map(bright), Math.round(H * 0.04));
  if (!band) return { bytes, cropped: false };
  const colMean = Array.from({ length: W }, (_, x) => {
    let total = 0;
    for (let y = band.from; y <= band.to; y++) total += grey[y * W + x];
    return total / (band.to - band.from + 1);
  });
  const cols = longestRun(colMean.map(bright), Math.round(W * 0.03));
  if (!cols) return { bytes, cropped: false };

  const area = ((band.to - band.from + 1) * (cols.to - cols.from + 1)) / (W * H);
  const darkSurround = rowMean.filter((value) => !bright(value)).length / H;
  if (area < 0.12 || area > 0.9 || darkSurround < 0.15) return { bytes, cropped: false };

  const pad = 0.012;
  const left = Math.max(0, Math.floor((cols.from / W - pad) * width));
  const top = Math.max(0, Math.floor((band.from / H - pad) * height));
  const right = Math.min(width, Math.ceil(((cols.to + 1) / W + pad) * width));
  const bottom = Math.min(height, Math.ceil(((band.to + 1) / H + pad) * height));
  const out = await base.clone().extract({ left, top, width: right - left, height: bottom - top }).jpeg({ quality: 92 }).toBuffer();
  return { bytes: out, cropped: true };
}

function longestRun(flags: boolean[], maxGap: number): { from: number; to: number } | null {
  let best: { from: number; to: number } | null = null;
  let start = -1;
  let last = -1;
  const close = () => {
    if (start >= 0 && (!best || last - start > best.to - best.from)) best = { from: start, to: last };
  };
  for (let i = 0; i < flags.length; i++) {
    if (!flags[i]) continue;
    if (start < 0 || i - last - 1 > maxGap) {
      close();
      start = i;
    }
    last = i;
  }
  close();
  return best;
}
