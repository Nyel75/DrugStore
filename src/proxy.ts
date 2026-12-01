import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "kingds_session";

const PROTECTED_PREFIXES = [
  "/pos",
  "/inventory",
  "/returns",
  "/pharmacist",
  "/admin",
  "/audit",
];

/**
 * Next.js 16 optimistic cookie check only (no DB hit in proxy).
 * Real session & role enforcement happens inside Server Components and API Route Handlers.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasCookie = Boolean(request.cookies.get(SESSION_COOKIE_NAME)?.value);

  if (pathname === "/") {
    if (!hasCookie) {
      return NextResponse.redirect(new URL("/login", request.url));
    }
    return NextResponse.next();
  }

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (isProtected && !hasCookie) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/pos/:path*",
    "/inventory/:path*",
    "/returns/:path*",
    "/pharmacist/:path*",
    "/admin/:path*",
    "/audit/:path*",
  ],
};
