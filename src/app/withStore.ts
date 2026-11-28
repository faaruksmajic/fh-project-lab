/**
 * Session gate for server actions, route handlers and pages. Each caller
 * verifies the session itself (middleware alone is not trusted): the cookie
 * must be genuine, its user must exist, be active and still be on the same
 * session version, and the path being opened must be one the user may open.
 * The store handed back is limited to the user's sections as well.
 */
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { PATH_HEADER } from "@/auth/pathHeader";
import { SIGN_IN_PATH } from "@/auth/routeGuard";
import { ForbiddenError, requireSession, UnauthorizedError } from "@/auth/session";
import { homePath, mayOpen, ruleForPath, type PathRule, type User } from "@/domain/users";
import { consolidateClients } from "@/services/clients";
import { getStore } from "@/store";
import { guardStore } from "@/store/guard";
import type { Store } from "@/store/types";
import type { ActionState } from "./actionState";

/** Who is signed in while the local dev bypass is on. */
export const DEV_ADMIN: User = {
  id: "dev-admin",
  email: "dev@localhost",
  name: "Lokalni admin",
  role: "admin",
  access: [],
  passwordHash: "",
  sessionVersion: 1,
  active: true,
  createdAt: "2026-01-01T00:00:00.000Z",
};

let consolidated: Promise<unknown> | undefined;

/** The path the middleware says this request is for; undefined outside a request (tests). */
async function requestPath(): Promise<string | undefined> {
  try {
    return (await headers()).get(PATH_HEADER) ?? undefined;
  } catch {
    return undefined;
  }
}

export interface Signed {
  user: User;
  /** Limited to the user's sections. */
  store: Store;
  /** The whole store, for user management and the user's own account; check the actor yourself. */
  rawStore: Store;
}

/**
 * Once per server process, merges client records that are spellings of the same
 * company. It is idempotent, so running again on another instance is harmless;
 * a failure is logged and retried on the next request instead of blocking the page.
 */
async function open(rule?: PathRule): Promise<Signed> {
  const session = await requireSession();
  const rawStore = getStore(session);
  consolidated ??= consolidateClients(rawStore).catch((e) => {
    consolidated = undefined;
    console.error("Spajanje klijenata nije uspjelo:", e);
  });
  await consolidated;

  const user = session.devBypass ? DEV_ADMIN : await rawStore.getUser(session.userId);
  if (!user || !user.active || (!session.devBypass && user.sessionVersion !== session.version)) {
    throw new UnauthorizedError("expired");
  }

  const path = await requestPath();
  const effective = rule ?? (path ? ruleForPath(path) : "admin");
  if (!mayOpen(user, effective)) throw new ForbiddenError(homePath(user));
  const stamped = withActor(rawStore, user);
  return { user, rawStore: stamped, store: guardStore(stamped, user) };
}

/** The store with every logged change signed by the user who made it. */
export function withActor(store: Store, user: Pick<User, "id" | "name">): Store {
  const actor = { id: user.id, name: user.name };
  return new Proxy(store, {
    get(target, prop, receiver) {
      if (prop === "appendActivity") {
        return (event: Parameters<Store["appendActivity"]>[0]) => target.appendActivity(event.actor ? event : { ...event, actor });
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function toState(e: unknown): ActionState {
  if (e instanceof UnauthorizedError) return { error: e.message, sessionExpired: true };
  return { error: errorMessage(e) };
}

/** Runs a server action body with the session's store; errors become inline action state. */
export async function withStore(fn: (store: Store) => Promise<ActionState>): Promise<ActionState> {
  return withUser(({ store }) => fn(store));
}

/** Like `withStore`, with the signed-in user too; `rule` overrides the check by path. */
export async function withUser(fn: (signed: Signed) => Promise<ActionState>, rule?: PathRule): Promise<ActionState> {
  let signed: Signed;
  try {
    signed = await open(rule);
  } catch (e) {
    return toState(e);
  }
  try {
    return await fn(signed);
  } catch (e) {
    return toState(e);
  }
}

/** Opens the store for a route handler; the caller turns the errors into a 401 or 403 (see `errorResponse`). */
export async function storeForRequest(): Promise<Store> {
  return (await open()).store;
}

/** Like `storeForRequest`, with the signed-in user too; `rule` overrides the check by path. */
export async function signedForRequest(rule?: PathRule): Promise<Signed> {
  return open(rule);
}

/** A 401 or 403 for the session errors a route handler can meet; undefined for anything else. */
export function errorResponse(e: unknown): Response | undefined {
  if (e instanceof UnauthorizedError) return new Response(e.message, { status: 401 });
  if (e instanceof ForbiddenError) return new Response(e.message, { status: 403 });
  return undefined;
}

/** Opens the store for a page; without a session it redirects to sign-in, without access to the user's home. */
export async function storeForPage(): Promise<Store> {
  return (await signedForPage()).store;
}

export async function signedForPage(rule?: PathRule): Promise<Signed> {
  try {
    return await open(rule);
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      redirect(e.reason === "expired" ? `${SIGN_IN_PATH}?error=expired` : SIGN_IN_PATH);
    }
    if (e instanceof ForbiddenError) redirect(e.home);
    throw e;
  }
}

/** The signed-in user for the app frame, or undefined (the sign-in page, an ended session). */
export async function currentUser(): Promise<User | undefined> {
  return (await currentSigned())?.user;
}

/** Like `currentUser`, with the store too, for what the app frame shows (logo, setup checklist). */
export async function currentSigned(): Promise<Signed | undefined> {
  try {
    return await open("any");
  } catch {
    return undefined;
  }
}
