// HMAC-signed session cookie using Web Crypto only (works in proxy and route handlers).
// Token format: "<expiresAtMs>.<base64url HMAC-SHA256 of "<expiresAtMs>|<password>">".
// The password is bound into the signature (never stored in the token), so changing
// APP_PASSWORD invalidates every existing session.

export const SESSION_COOKIE = "session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
export const MIN_SECRET_LENGTH = 32;

export function isStrongSecret(secret: string | undefined): secret is string {
  return typeof secret === "string" && secret.length >= MIN_SECRET_LENGTH;
}

const enc = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(str)) return null;
  try {
    const b64 = str.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function hmacKey(secret: string, usage: "sign" | "verify") {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [usage]);
}

export async function signSession(secret: string, password: string, expiresAtMs: number): Promise<string> {
  if (!isStrongSecret(secret)) throw new Error(`SESSION_SECRET must be at least ${MIN_SECRET_LENGTH} characters.`);
  const payload = String(Math.floor(expiresAtMs));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret, "sign"), enc.encode(`${payload}|${password}`));
  return `${payload}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function verifySession(
  secret: string | undefined,
  password: string | undefined,
  token: string | undefined,
  nowMs: number = Date.now(),
): Promise<boolean> {
  if (!token || !password || !isStrongSecret(secret)) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, sigPart] = parts;
  if (!/^\d+$/.test(payload)) return false;
  const sig = fromBase64Url(sigPart);
  if (!sig) return false;
  const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret, "verify"), sig as BufferSource, enc.encode(`${payload}|${password}`));
  return ok && Number(payload) > nowMs;
}

// Constant-time password comparison: compare SHA-256 digests so length is not leaked.
export async function passwordMatches(input: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all(
    [input, expected].map(async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))),
  );
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// Checks a session token against this deployment's SESSION_SECRET and APP_PASSWORD.
// The one check used by the proxy and by pages that show more to logged-in users.
export function isValidSession(token: string | undefined): Promise<boolean> {
  return verifySession(process.env.SESSION_SECRET, process.env.APP_PASSWORD, token);
}
