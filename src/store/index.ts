/**
 * Picks the store for a request: in-memory in local dev/test mode, otherwise
 * Postgres. The Postgres store is created once per process so the schema
 * check runs once, not per request.
 */
import type { AppSession } from "@/auth/session";
import { env } from "@/env";
import { createMemoryStore } from "./memory";
import { createNeonSql } from "./postgres/neon";
import { createPostgresStore } from "./postgres/store";
import type { Store } from "./types";

export type { Store, UploadedPdf, UploadPdfInput } from "./types";
export { StoreError } from "./types";

let postgresStore: Store | undefined;

/** Takes the session so a caller cannot open the store without having passed the session gate. */
export function getStore(_session: AppSession): Store {
  return openStore();
}

/**
 * For callers that authenticate on their own before there is a session: the
 * sign-in form (e-mail and password) and the Claude Code endpoint (its token).
 */
export function getStoreWithoutSession(): Store {
  return openStore();
}

function openStore(): Store {
  const config = env();
  if (config.store === "memory") return createMemoryStore();
  if (!config.DATABASE_URL) throw new Error("DATABASE_URL is required for the Postgres store");
  postgresStore ??= createPostgresStore(createNeonSql(config.DATABASE_URL));
  return postgresStore;
}
