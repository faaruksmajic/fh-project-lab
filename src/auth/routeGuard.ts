export const SIGN_IN_PATH = "/prijava";
export const MCP_PATH = "/api/mcp";

function isUnder(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function isPublic(pathname: string): boolean {
  return (
    isUnder(pathname, SIGN_IN_PATH) ||
    // Claude Code: authenticated by its own bearer token, never by the cookie.
    pathname === MCP_PATH ||
    isUnder(pathname, "/_next") ||
    pathname === "/favicon.ico" ||
    // The tab icon, so the sign-in page shows it too.
    pathname === "/icon.svg" ||
    // The home-screen icon: iOS fetches it without the session cookie.
    pathname === "/apple-icon.png"
  );
}

/** Route protection decision used by the middleware. */
export function decide(
  pathname: string,
  isAuthenticated: boolean,
  devBypass: boolean,
): "allow" | "redirect" {
  if (devBypass || isAuthenticated || isPublic(pathname)) return "allow";
  return "redirect";
}
