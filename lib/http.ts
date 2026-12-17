// Reads a request body with a size limit, before any JSON parsing. Server only.
// The limit is in characters (what the input caps count); the byte check up front
// rejects a huge upload without reading it (UTF-8 is at most 4 bytes per character).
export async function readLimitedText(request: Request, maxChars: number): Promise<{ ok: true; text: string } | { ok: false }> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxChars * 4) return { ok: false };
  const text = await request.text();
  return text.length > maxChars ? { ok: false } : { ok: true, text };
}

// Request size limits per route, in characters. The form caps the brief at
// 60k + 30k + 5k characters; later steps also carry the brief and the plan as JSON.
export const BODY_LIMITS = {
  login: 1_000,
  extract: 120_000,
  pipeline: 1_000_000,
} as const;
