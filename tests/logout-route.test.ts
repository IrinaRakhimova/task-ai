import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/logout/route";
import { SESSION_COOKIE } from "@/lib/auth";

describe("POST /api/logout", () => {
  it("clears the session cookie", async () => {
    const res = await POST();
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie")!.toLowerCase();
    expect(cookie).toContain(`${SESSION_COOKIE}=;`);
    expect(cookie).toContain("httponly");
    expect(cookie).toContain("path=/");
    expect(cookie).toMatch(/max-age=0|expires=thu, 01 jan 1970/);
  });
});
