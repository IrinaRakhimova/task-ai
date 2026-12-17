// Reads a request body with a size limit, before any JSON parsing. Server only.
// The limit is in characters (what the input caps count). The body is read as a
// stream and reading stops once it passes maxChars * 4 bytes (UTF-8 is at most
// 4 bytes per character), whether or not the client sent a Content-Length.
export async function readLimitedText(request: Request, maxChars: number): Promise<{ ok: true; text: string } | { ok: false }> {
  const maxBytes = maxChars * 4;
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return { ok: false };
  if (!request.body) return { ok: true, text: "" };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel();
      return { ok: false };
    }
    chunks.push(value);
  }
  const all = new Uint8Array(bytes);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  const text = new TextDecoder().decode(all);
  return text.length > maxChars ? { ok: false } : { ok: true, text };
}

// Request size limits per route, in characters. The form caps the brief at
// 60k + 30k + 5k characters; later steps also carry the brief and the plan as JSON.
export const BODY_LIMITS = {
  login: 1_000,
  extract: 120_000,
  pipeline: 1_000_000,
} as const;
