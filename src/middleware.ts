import { type NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/auth/cookie";
import { decide, SIGN_IN_PATH } from "@/auth/routeGuard";
import { PATH_HEADER } from "@/auth/pathHeader";
import { isDevBypassAllowed } from "@/env";

/** Passes the request on, telling server code which path it was for (pages and server actions alike). */
function next(req: NextRequest): NextResponse {
  const headers = new Headers(req.headers);
  // Always overwritten, so a client cannot claim another path.
  headers.set(PATH_HEADER, req.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

/**
 * With the local dev bypass every route is open; otherwise the signed session
 * cookie decides, exactly as in production. Server code verifies the cookie
 * again itself, checks the user against the database and checks what the user
 * may open, so this is only the first line.
 */
export default async function middleware(req: NextRequest): Promise<NextResponse> {
  if (isDevBypassAllowed()) return next(req);

  const cookie = req.cookies.get(SESSION_COOKIE)?.value;
  const isAuthenticated = Boolean(await verifySession(cookie, process.env.AUTH_SECRET ?? ""));
  if (decide(req.nextUrl.pathname, isAuthenticated, false) === "allow") return next(req);

  const url = new URL(SIGN_IN_PATH, req.nextUrl.origin);
  if (cookie) url.searchParams.set("error", "expired");
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|fonts/|favicon.ico|icon.png|apple-icon.png).*)"],
};
