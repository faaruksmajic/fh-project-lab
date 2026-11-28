/**
 * Neon's HTTP driver: one request per query, no connection to keep alive,
 * which suits serverless functions. A transaction is sent as one batch.
 */
import { neon } from "@neondatabase/serverless";
import type { SqlClient, SqlRow } from "./sql";

export function createNeonSql(connectionString: string): SqlClient {
  const sql = neon(connectionString);
  return {
    async query(text, params = []) {
      return (await sql.query(text, params)) as SqlRow[];
    },
    async transaction(statements) {
      await sql.transaction(statements.map((s) => sql.query(s.text, s.params ?? [])));
    },
  };
}
