import { describe, expect, it } from "vitest";
import { readLimitedText } from "@/lib/http";

// A body sent in chunks, with no Content-Length, that counts how much was pulled.
function chunked(chunks: number, size: number) {
  let pulled = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (pulled >= chunks) return controller.close();
      pulled += 1;
      controller.enqueue(new Uint8Array(size).fill(120));
    },
  });
  const request = new Request("http://localhost/x", { method: "POST", body, duplex: "half" } as RequestInit);
  return { request, pulled: () => pulled };
}

describe("readLimitedText", () => {
  it("returns the text when it is within the limit", async () => {
    const r = await readLimitedText(new Request("http://localhost/x", { method: "POST", body: "hello" }), 10);
    expect(r).toEqual({ ok: true, text: "hello" });
  });

  it("rejects too many characters", async () => {
    expect((await readLimitedText(new Request("http://localhost/x", { method: "POST", body: "x".repeat(11) }), 10)).ok).toBe(false);
  });

  it("stops reading a chunked body with no Content-Length once it passes the limit", async () => {
    const { request, pulled } = chunked(10_000, 1_000); // 10 MB offered
    const r = await readLimitedText(request, 1_000); // at most 4,000 bytes allowed
    expect(r.ok).toBe(false);
    expect(pulled()).toBeLessThan(20);
  });

  it("rejects early on a declared Content-Length that is too big", async () => {
    const req = new Request("http://localhost/x", { method: "POST", body: "x", headers: { "content-length": "999999" } });
    expect((await readLimitedText(req, 10)).ok).toBe(false);
  });
});
