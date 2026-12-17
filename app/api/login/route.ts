import { NextResponse } from "next/server";
import { isStrongSecret, passwordMatches, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, signSession } from "@/lib/auth";
import { BODY_LIMITS, readLimitedText } from "@/lib/http";
import { clientIp, getLoginLimiter } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const expected = process.env.APP_PASSWORD;
  const secret = process.env.SESSION_SECRET;
  if (!expected || !isStrongSecret(secret)) {
    // Name the problem (never the value) so a bad Vercel config is visible in the logs.
    console.error(
      !expected
        ? "Login disabled: APP_PASSWORD is not set."
        : "Login disabled: SESSION_SECRET is missing or shorter than 32 characters.",
    );
    return NextResponse.json({ error: "Server is not configured." }, { status: 500 });
  }

  // Every attempt counts, so guessing the password is slow even across instances.
  const limit = await getLoginLimiter()(clientIp(request));
  if (!limit.allowed) {
    const minutes = Math.ceil(limit.retryAfterSec / 60);
    return NextResponse.json(
      { error: `Too many login attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.` },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSec) } },
    );
  }

  const body = await readLimitedText(request, BODY_LIMITS.login);
  if (!body.ok) return NextResponse.json({ error: "Request too large." }, { status: 413 });
  let password: unknown;
  try {
    ({ password } = JSON.parse(body.text));
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (typeof password !== "string") {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (!(await passwordMatches(password, expected))) {
    return NextResponse.json({ error: "Wrong password." }, { status: 401 });
  }

  const token = await signSession(secret, expected, Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return res;
}
