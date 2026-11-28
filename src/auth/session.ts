import { cookies } from "next/headers";
import { isDevBypassAllowed } from "@/env";
import { SESSION_COOKIE, verifySession } from "./cookie";

export type UnauthorizedReason = "no_session" | "expired";

export class UnauthorizedError extends Error {
  readonly reason: UnauthorizedReason;

  constructor(reason: UnauthorizedReason) {
    super(
      reason === "expired"
        ? "Sesija je istekla. Prijavite se ponovo."
        : "Niste prijavljeni ili nemate pristup.",
    );
    this.name = "UnauthorizedError";
    this.reason = reason;
  }
}

/** Signed in, but this page or data is not among what the admin allowed the user. */
export class ForbiddenError extends Error {
  /** Where the user may go instead. */
  readonly home: string;

  constructor(home = "/profil") {
    super("Nemate pristup ovom dijelu aplikacije.");
    this.name = "ForbiddenError";
    this.home = home;
  }
}

export type AppSession = { devBypass: true } | { devBypass: false; userId: string; version: number };

/**
 * Every server action, route handler and page calls this itself; middleware
 * alone is not trusted. This only proves the cookie is genuine; the caller
 * then loads the user and checks the session version (see `app/withStore`).
 */
export async function requireSession(): Promise<AppSession> {
  if (isDevBypassAllowed()) return { devBypass: true };

  const cookie = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!cookie) throw new UnauthorizedError("no_session");
  const claims = await verifySession(cookie, process.env.AUTH_SECRET ?? "");
  if (!claims) throw new UnauthorizedError("expired");
  return { devBypass: false, userId: claims.userId, version: claims.version };
}
