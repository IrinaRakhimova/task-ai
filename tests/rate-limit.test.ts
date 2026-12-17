import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIp, createLoginLimiter, getLoginLimiter } from "@/lib/rate-limit";

const req = (headers: Record<string, string>) => new Request("http://localhost/api/login", { headers });

describe("clientIp", () => {
  it("prefers x-real-ip, which the platform sets, over x-forwarded-for, which a client can fake", () => {
    expect(clientIp(req({ "x-real-ip": "198.51.100.2", "x-forwarded-for": "1.1.1.1" }))).toBe("198.51.100.2");
  });

  it("without x-real-ip, uses the last x-forwarded-for entry (added by the nearest proxy), not the client's first", () => {
    expect(clientIp(req({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("10.0.0.1");
    expect(clientIp(req({}))).toBe("unknown");
  });
});

describe("createLoginLimiter", () => {
  it("allows a request while the window has room", async () => {
    const limit = vi.fn(async () => ({ success: true, reset: Date.now() + 60_000 }));
    expect(await createLoginLimiter({ limit })("1.2.3.4")).toEqual({ allowed: true });
    expect(limit).toHaveBeenCalledWith("1.2.3.4");
  });

  it("blocks with the seconds until the window resets", async () => {
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now);
    const limit = vi.fn(async () => ({ success: false, reset: now + 90_500 }));
    expect(await createLoginLimiter({ limit })("1.2.3.4")).toEqual({ allowed: false, retryAfterSec: 91 });
    vi.restoreAllMocks();
  });

  it("lets logins through (and logs) when the limiter's storage fails", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const limit = vi.fn(async () => Promise.reject(new Error("ECONNRESET")));
    expect(await createLoginLimiter({ limit })("1.2.3.4")).toEqual({ allowed: true });
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});

describe("getLoginLimiter", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it("allows everything when Upstash is not configured (local development)", async () => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    expect(await getLoginLimiter()("1.2.3.4")).toEqual({ allowed: true });
  });
});
