/**
 * Claude Code connects here (MCP over Streamable HTTP). The bearer token from
 * the user's profile decides whose sihterica the tools work on; there is no
 * cookie session, so the middleware lets this path through untouched.
 */
import { handleMcpBody } from "@/mcp/timesheetServer";
import { authenticateAgent } from "@/services/timesheet";
import { getStoreWithoutSession } from "@/store";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 256 * 1024;

const unauthorized = () =>
  Response.json(
    { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Token nije ispravan ili je ugašen. Napravite novi na Moj profil → Claude Code." } },
    { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="fh-project-lab"' } },
  );

export async function POST(request: Request): Promise<Response> {
  const auth = request.headers.get("authorization") ?? "";
  const token = /^Bearer\s+(\S+)$/i.exec(auth)?.[1];
  const store = getStoreWithoutSession();
  const user = await authenticateAgent({ store }, token);
  if (!user) return unauthorized();

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too large" } }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const result = await handleMcpBody({ store }, user, body);
  if (result === undefined) return new Response(null, { status: 202 });
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}

/** No server-initiated stream: this server only answers requests. */
export async function GET(): Promise<Response> {
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}

export async function DELETE(): Promise<Response> {
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}
