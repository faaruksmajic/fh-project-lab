/**
 * The smallest SQL surface the Postgres store needs, so production can run on
 * the Neon HTTP driver and tests on an in-process PGlite database.
 */

export type SqlRow = Record<string, unknown>;

export interface SqlStatement {
  text: string;
  params?: unknown[];
}

export interface SqlClient {
  query(text: string, params?: unknown[]): Promise<SqlRow[]>;
  /** Runs the statements in order inside one transaction; any failure rolls everything back. */
  transaction(statements: SqlStatement[]): Promise<void>;
}

/** SQLSTATE of a unique index or constraint violation. */
export const UNIQUE_VIOLATION = "23505";

/** SQLSTATE of a foreign key violation, e.g. an entry for a partner that no longer exists. */
export const FOREIGN_KEY_VIOLATION = "23503";

/** SQLSTATE of an ON DELETE RESTRICT violation, e.g. removing a person who still holds contracts. */
export const RESTRICT_VIOLATION = "23001";

/** SQLSTATE carried by the driver error, when it is a Postgres error. */
export function sqlStateOf(e: unknown): string | undefined {
  if (typeof e !== "object" || e === null) return undefined;
  const code = (e as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}
