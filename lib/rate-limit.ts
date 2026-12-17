// Per-IP throttle for /api/login, shared across Vercel instances through Upstash Redis.
// Server only. Counts every login attempt in a sliding window.
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

export const LOGIN_ATTEMPTS = 10;
export const LOGIN_WINDOW = "10 m";

export type LimitResult = { allowed: true } | { allowed: false; retryAfterSec: number };
export type LoginLimiter = (ip: string) => Promise<LimitResult>;

// The client's address, as the rate-limit key. x-real-ip is set by the platform
// (Vercel) and can't be chosen by the client. Without it, use the last
// x-forwarded-for entry, which the nearest proxy appended; the first entry is
// whatever the client sent, so trusting it would let anyone pick a fresh key.
export function clientIp(request: Request): string {
  const real = request.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const hops = (request.headers.get("x-forwarded-for") ?? "").split(",").map((h) => h.trim()).filter(Boolean);
  return hops.at(-1) ?? "unknown";
}

// Fails open: if Redis can't be reached, logins still work (the password still
// protects the app) and the error is logged, instead of locking the owner out.
export function createLoginLimiter(rl: { limit(id: string): Promise<{ success: boolean; reset: number }> }): LoginLimiter {
  return async (ip) => {
    try {
      const { success, reset } = await rl.limit(ip);
      if (success) return { allowed: true };
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((reset - Date.now()) / 1000)) };
    } catch (e) {
      console.error("login rate limit: storage error, allowing the request", e instanceof Error ? e.message : e);
      return { allowed: true };
    }
  };
}

let limiter: LoginLimiter | undefined;

// Upstash env vars: UPSTASH_REDIS_REST_URL/TOKEN, or KV_REST_API_URL/TOKEN as the
// Vercel Marketplace names them. Without them (local development) nothing is limited.
export function getLoginLimiter(): LoginLimiter {
  if (limiter) return limiter;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) {
    if (process.env.NODE_ENV === "production") console.error("login rate limit: Upstash is not configured, logins are not limited");
    return async () => ({ allowed: true });
  }
  limiter = createLoginLimiter(
    new Ratelimit({
      redis: new Redis({ url, token }),
      limiter: Ratelimit.slidingWindow(LOGIN_ATTEMPTS, LOGIN_WINDOW),
      prefix: "taskplanner:login",
    }),
  );
  return limiter;
}
