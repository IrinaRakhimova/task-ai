import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, isValidSession } from "@/lib/auth";

// Gate: everything except the home page, /login, /api/login, /api/logout and the favicon needs a
// valid session cookie. The home page is public so anyone can see the example plan; it shows the
// form only to logged-in users, and every /api/pipeline/* route stays behind this gate.
// (Next.js 16 calls this file "proxy"; it was "middleware" before.)
const PUBLIC_PATHS = new Set(["/", "/login", "/api/login", "/api/logout", "/icon.svg"]);

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PATHS.has(pathname)) return NextResponse.next();

  if (await isValidSession(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
