// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE, signSession } from "@/lib/auth";

const SECRET = "test-secret-at-least-32-characters-long";
const PW = "correct horse";
let token: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === SESSION_COOKIE && token ? { value: token } : undefined) }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const { default: Home } = await import("@/app/page");

describe("home page", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    process.env.SESSION_SECRET = SECRET;
    process.env.APP_PASSWORD = PW;
    token = undefined;
  });
  afterEach(() => {
    cleanup();
    process.env = { ...saved };
  });

  it("shows the example and a login prompt, not the form, without a session", async () => {
    render(await Home());
    expect(screen.getByRole("button", { name: "Load example" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Generate plan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Log out" })).toBeNull();
    const links = screen.getAllByRole("link", { name: "Log in" });
    expect(links.length).toBeGreaterThan(0);
    for (const a of links) expect(a.getAttribute("href")).toBe("/login");
  });

  it("treats an expired session as logged out", async () => {
    token = await signSession(SECRET, PW, Date.now() - 1000);
    render(await Home());
    expect(screen.queryByRole("button", { name: "Generate plan" })).toBeNull();
  });

  it("shows the form and Log out with a valid session", async () => {
    token = await signSession(SECRET, PW, Date.now() + 60_000);
    render(await Home());
    expect(screen.getByRole("button", { name: "Generate plan" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Log out" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Load example" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Log in" })).toBeNull();
  });
});
