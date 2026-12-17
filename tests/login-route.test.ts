import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/login/route";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";

const SECRET = "test-secret-at-least-32-characters-long";

function req(body: unknown, raw = false) {
  return new Request("http://localhost/api/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: raw ? (body as string) : JSON.stringify(body),
  });
}

describe("POST /api/login", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    process.env.APP_PASSWORD = "correct horse";
    process.env.SESSION_SECRET = SECRET;
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it("rejects a wrong password with 401 and no cookie", async () => {
    const res = await POST(req({ password: "nope" }));
    expect(res.status).toBe(401);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect((await res.json()).error).toBeTruthy();
  });

  it("rejects malformed bodies with 400", async () => {
    expect((await POST(req("not json", true))).status).toBe(400);
    expect((await POST(req({}))).status).toBe(400);
    expect((await POST(req({ password: 5 }))).status).toBe(400);
  });

  it("sets an HttpOnly signed cookie with an expiry on success", async () => {
    const res = await POST(req({ password: "correct horse" }));
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toContain(`${SESSION_COOKIE}=`);
    expect(cookie.toLowerCase()).toContain("httponly");
    expect(cookie.toLowerCase()).toContain("samesite=lax");
    expect(cookie.toLowerCase()).toContain("path=/");
    expect(cookie.toLowerCase()).toMatch(/max-age=\d+/);
    const token = decodeURIComponent(cookie.split(";")[0].split("=")[1]);
    expect(await verifySession(SECRET, "correct horse", token)).toBe(true);
  });

  it("fails closed with 500 when env vars are missing", async () => {
    delete process.env.APP_PASSWORD;
    expect((await POST(req({ password: "x" }))).status).toBe(500);
    process.env.APP_PASSWORD = "x";
    delete process.env.SESSION_SECRET;
    expect((await POST(req({ password: "x" }))).status).toBe(500);
  });

  it("fails closed with 500 when SESSION_SECRET is too short", async () => {
    process.env.SESSION_SECRET = "short";
    const res = await POST(req({ password: "correct horse" }));
    expect(res.status).toBe(500);
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});
