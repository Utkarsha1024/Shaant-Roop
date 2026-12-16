import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Protects all /admin/* routes at the edge.
 *
 * Strategy:
 *  1. Check for the frontend-domain routing cookie (`shaantroop_admin=1`),
 *     set by AuthContext only when an authenticated ADMIN logs in.
 *     (Using a Vercel-domain flag avoids cross-site cookie loss between
 *     *.vercel.app and *.onrender.com.)
 *  2. If missing or not "1" → redirect to /login and attach the original URL
 *     as ?redirect= so the login page can send the user back after auth.
 *  3. If present → allow the request through. Spring Boot still enforces the
 *     real cryptographic JWT + ROLE_ADMIN check on every /api/admin/** call,
 *     so this middleware acts purely as a UX and routing guard.
 *
 * Public routes (/, /api/*, /login, /register, /checkout, static assets)
 * are outside the matcher and are never touched by this middleware.
 */
export function middleware(request: NextRequest) {
  const isAdminSession = request.cookies.get("shaantroop_admin")?.value === "1";

  if (!isAdminSession) {
    const loginUrl = new URL("/login", request.url);
    // Attach the original destination so login can redirect back
    loginUrl.searchParams.set("redirect", request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Admin flag present — allow through and prevent search-engine indexing
  const response = NextResponse.next();
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  // ONLY intercept /admin and its sub-paths.
  // Nothing else is affected — storefront, auth pages, and API routes are public.
  matcher: ["/admin/:path*"],
};