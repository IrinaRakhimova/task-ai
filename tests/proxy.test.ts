import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { proxy } from "@/proxy";
import { SESSION_COOKIE, signSession } from "@/lib/auth";

const SECRET = "test-secret-at-least-32-characters-long";
const PW = "correct horse";

function get(path: string, token?: string) {
  return new NextRequest(`http://localhost${path}`, {
    headers: token ? { cookie: `${SESSION_COOKIE}=${encodeURIComponent(token)}` } : {},
  });
}

describe("proxy gate", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    process.env.SESSION_SECRET = SECRET;
    process.env.APP_PASSWORD = PW;
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it("lets / through without a cookie: the page itself shows the example, and a login prompt instead of the form", async () => {
    const res = await proxy(get("/"));
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("redirects other pages to /login without a cookie", async () => {
    const res = await proxy(get("/some-page"));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/login");
  });

  it("returns 401 for /api/pipeline/* without a cookie", async () => {
    for (const p of ["/api/pipeline/extract", "/api/pipeline/plan"]) {
      const res = await proxy(get(p));
      expect(res.status).toBe(401);
    }
  });

  it("lets /login and /api/login through", async () => {
    for (const p of ["/login", "/api/login", "/api/logout"]) {
      const res = await proxy(get(p));
      expect(res.headers.get("x-middleware-next")).toBe("1");
    }
  });

  it("lets the favicon through without a cookie (it shows on /login)", async () => {
    const res = await proxy(get("/icon.svg"));
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("lets a valid cookie through", async () => {
    const token = await signSession(SECRET, PW, Date.now() + 60_000);
    const res = await proxy(get("/some-page", token));
    expect(res.headers.get("x-middleware-next")).toBe("1");
    const api = await proxy(get("/api/pipeline/extract", token));
    expect(api.headers.get("x-middleware-next")).toBe("1");
  });

  it("rejects expired and tampered cookies", async () => {
    const expired = await signSession(SECRET, PW, Date.now() - 1000);
    expect((await proxy(get("/api/pipeline/plan", expired))).status).toBe(401);
    const tampered = (await signSession(SECRET, PW, Date.now() + 60_000)) + "x";
    expect((await proxy(get("/api/pipeline/plan", tampered))).status).toBe(401);
  });

  it("rejects old sessions after APP_PASSWORD changes", async () => {
    const token = await signSession(SECRET, PW, Date.now() + 60_000);
    process.env.APP_PASSWORD = "rotated password";
    expect((await proxy(get("/api/pipeline/plan", token))).status).toBe(401);
    expect((await proxy(get("/some-page", token))).status).toBe(307);
  });

  it("fails closed when APP_PASSWORD is missing", async () => {
    const token = await signSession(SECRET, PW, Date.now() + 60_000);
    delete process.env.APP_PASSWORD;
    expect((await proxy(get("/api/pipeline/plan", token))).status).toBe(401);
  });

  it("fails closed when SESSION_SECRET is too short", async () => {
    process.env.SESSION_SECRET = "short";
    const token = await signSession(SECRET, PW, Date.now() + 60_000);
    expect((await proxy(get("/api/pipeline/plan", token))).status).toBe(401);
  });

  it("fails closed when SESSION_SECRET is missing", async () => {
    delete process.env.SESSION_SECRET;
    const token = await signSession(SECRET, PW, Date.now() + 60_000);
    expect((await proxy(get("/api/pipeline/plan", token))).status).toBe(401);
  });
});
