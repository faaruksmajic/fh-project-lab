import { cookies } from "next/headers";
import type { User } from "@/domain/users";
import { SESSION_COOKIE, sessionExpiry, signSession } from "./cookie";

/**
 * Sets the session cookie for the user; also used after a password change,
 * which ends older sessions. Deliberately not in a "use server" file: every
 * export there is callable from the browser.
 */
export async function startSession(user: User): Promise<void> {
  const secret = process.env.AUTH_SECRET ?? "";
  if (!secret) throw new Error("AUTH_SECRET is not set.");
  const expiry = sessionExpiry();
  (await cookies()).set(SESSION_COOKIE, await signSession({ userId: user.id, version: user.sessionVersion, expiry }, secret), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(expiry * 1000),
  });
}
