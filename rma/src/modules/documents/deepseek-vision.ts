import "server-only";

const ENDPOINT = "https://api.deepseek.com/chat/completions";

export function deepseekVisionAvailable(): boolean {
  return Boolean(process.env.DEEPSEEK_API_KEY?.trim());
}

/**
 * Read printed fields from ONE document image with DeepSeek's vision-capable chat model
 * and return them as a flat string map. Only the requested field names are kept; the
 * caller's parser validates every value, and staff review the result before it is applied.
 */
export async function extractFieldsWithDeepseek(input: {
  mimeType: string;
  base64: string;
  prompt: string;
  fields: string[];
}): Promise<Record<string, string>> {
  const key = process.env.DEEPSEEK_API_KEY?.trim();
  if (!key) throw new Error("DEEPSEEK_API_KEY is not configured");
  if (!["image/jpeg", "image/png", "image/webp"].includes(input.mimeType)) {
    throw new Error("Automatic recognition with DeepSeek supports JPEG, PNG and WebP photos; upload a photo instead of a PDF");
  }
  const res = await fetch(ENDPOINT, {
    method: "POST",
    signal: AbortSignal.timeout(90_000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      // deepseek-flash reads images; deepseek-v4-pro silently ignores them (tested 2026-12-01).
      model: process.env.DOCUMENT_OCR_DEEPSEEK_MODEL?.trim() || "deepseek-flash",
      max_tokens: 1024,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [{
        role: "user",
        content: [
          { type: "image_url", image_url: { url: `data:${input.mimeType};base64,${input.base64}` } },
          { type: "text", text: `${input.prompt}\nAnswer with one JSON object whose keys are only from: ${input.fields.join(", ")}. Omit every field that is not clearly printed. All values are strings.` },
        ],
      }],
    }),
  });
  if (!res.ok) throw new Error(`DeepSeek recognition failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const text = body.choices?.[0]?.message?.content ?? "";
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new Error("The recognition service returned no structured data");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("The recognition service returned no structured data");
  const out: Record<string, string> = {};
  for (const field of input.fields) {
    const value = (parsed as Record<string, unknown>)[field];
    if (typeof value === "string" && value.trim()) out[field] = value.trim();
    else if (typeof value === "number") out[field] = String(value);
  }
  return out;
}
