/** How one photo sits inside the website's 4:3 car card. */
export interface PhotoFrame {
  /** Horizontal position, 0 = left edge of the photo, 100 = right edge. */
  x: number;
  /** Vertical position, 0 = top, 100 = bottom. */
  y: number;
  /** 1 = the photo just fills the card; above 1 zooms in, below 1 shows more of the photo. */
  zoom: number;
}

export interface WebsiteCarPhoto {
  url: string;
  name: string;
  frame?: PhotoFrame;
}

export const CARD_ASPECT = 4 / 3;
export const CENTERED_FRAME: PhotoFrame = { x: 50, y: 50, zoom: 1 };
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 3;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Any stored or submitted value → a safe frame; anything unusable falls back to centred. */
export function normalizeFrame(input: unknown): PhotoFrame {
  const raw = (input ?? {}) as Partial<Record<keyof PhotoFrame, unknown>>;
  const number = (value: unknown, fallback: number) => {
    const n = typeof value === "string" ? Number(value) : value;
    return typeof n === "number" && Number.isFinite(n) ? n : fallback;
  };
  return {
    x: Math.round(clamp(number(raw.x, 50), 0, 100) * 10) / 10,
    y: Math.round(clamp(number(raw.y, 50), 0, 100) * 10) / 10,
    zoom: Math.round(clamp(number(raw.zoom, 1), MIN_ZOOM, MAX_ZOOM) * 100) / 100,
  };
}

export function isCentered(frame: PhotoFrame): boolean {
  return frame.x === 50 && frame.y === 50 && frame.zoom === 1;
}

/**
 * The part of the photo the card shows, in the photo's own pixels. The CRM preview and
 * the server-made card image both use this, so what the manager sets is what the website shows.
 * With zoom below 1 the window is larger than the photo; the rest is filled by the backdrop.
 */
export function frameWindow(width: number, height: number, frame: PhotoFrame) {
  const cover = width / height > CARD_ASPECT
    ? { w: height * CARD_ASPECT, h: height }
    : { w: width, h: width / CARD_ASPECT };
  const w = cover.w / frame.zoom;
  const h = cover.h / frame.zoom;
  return { left: (width - w) * frame.x / 100, top: (height - h) * frame.y / 100, width: w, height: h };
}

/** Bump when the card rendering changes: browsers keep card pictures for a year by address. */
export const CARD_RENDER_VERSION = 3;

const MANAGED = /^\/site-cars\/([a-zA-Z0-9][a-zA-Z0-9.-]*\.(?:jpg|png|webp))$/;

/** The framed 4:3 card image for a managed photo; other URLs are returned unchanged. */
export function cardPhotoUrl(photo: WebsiteCarPhoto, origin = ""): string | null {
  const managed = MANAGED.exec(photo.url);
  if (!managed) return publicPhotoUrl(photo.url);
  const frame = normalizeFrame(photo.frame);
  return `${origin}/site-cars/card/${managed[1]}?x=${frame.x}&y=${frame.y}&z=${frame.zoom}&v=${CARD_RENDER_VERSION}`;
}

export function publicPhotoUrl(url: string, origin = "https://crm.rma.network"): string | null {
  if (/^https:\/\//.test(url) || /^data:image\/(png|jpeg|webp);base64,/.test(url)) return url;
  if (/^\/site-cars\/[a-zA-Z0-9.-]+$/.test(url)) return `${origin}${url}`;
  return null;
}
