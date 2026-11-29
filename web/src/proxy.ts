import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE = "loop_session";

/**
 * Optimistic redirects only: this checks that a session cookie exists, not that it is
 * valid. Every page and action still verifies the session itself (see lib/auth/dal.ts).
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = request.cookies.has(SESSION_COOKIE);

  const needsSession =
    pathname.startsWith("/dashboard") || pathname.startsWith("/onboarding") || pathname.startsWith("/admin");
  if (needsSession && !hasSession) {
    const login = new URL("/login", request.url);
    if (pathname !== "/dashboard") login.searchParams.set("next", pathname);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/onboarding/:path*", "/admin/:path*"],
};
