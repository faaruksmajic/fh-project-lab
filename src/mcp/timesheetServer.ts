/**
 * MCP server for Claude Code: the user's own sihterica as tools. It speaks the
 * Streamable HTTP transport statelessly (every POST carries its JSON-RPC
 * messages and gets JSON back; no sessions, no server-sent events), which is
 * all a tools-only server needs. The caller has already turned the bearer
 * token into a user; every tool works on that user's rows alone.
 */
import { formatMoney } from "@/domain/money";
import { formatDate, formatHours, monthLabel, MONTH_RE, monthOf, weekdayShort, entryAmountMinor, type TimeEntry } from "@/domain/timesheet";
import type { User } from "@/domain/users";
import { logActivity } from "@/services/activity";
import { deleteEntry, monthSheet, saveEntry, type TimesheetDeps } from "@/services/timesheet";

const SUPPORTED_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER_INFO = { name: "fh-timesheet", title: "FH Project Lab sihterica", version: "1.0.0" };

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

interface JsonRpcMessage {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

type JsonRpcResponse =
  | { jsonrpc: "2.0"; id: string | number | null; result: unknown }
  | { jsonrpc: "2.0"; id: string | number | null; error: { code: number; message: string } };

/** Today in Sarajevo, `YYYY-MM-DD`. */
export function sarajevoToday(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sarajevo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

const DATE_PROP = { type: "string", description: "Day of work, YYYY-MM-DD." };
const HOURS_PROP = { type: "number", description: "Hours worked that day, e.g. 4 or 7.5 (more than 0, at most 24)." };
const ACTIVITY_PROP = {
  type: "string",
  description:
    "What was done that day. Match the style of the user's existing rows: items separated by '; ', meetings with their start time in parentheses, e.g. 'DVA Markets - Daily Standup (11:30); Sign up testing'.",
};

const TOOLS = [
  {
    name: "get_timesheet",
    title: "Read the sihterica",
    description:
      "Returns the user's sihterica (Record of work) for a month: every row with its id, date, hours and activity, the month's total hours and, when the user set a satnica, the amounts. Read it before adding rows so you do not add a day twice.",
    inputSchema: {
      type: "object",
      properties: { month: { type: "string", description: "YYYY-MM; defaults to the current month." } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "add_entry",
    title: "Add a row",
    description: "Adds one row (one day of work) to the user's sihterica.",
    inputSchema: {
      type: "object",
      properties: { date: DATE_PROP, hours: HOURS_PROP, activity: ACTIVITY_PROP },
      required: ["date", "hours", "activity"],
      additionalProperties: false,
    },
  },
  {
    name: "update_entry",
    title: "Change a row",
    description: "Changes a row by its id (from get_timesheet). Fields left out stay as they are.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, date: DATE_PROP, hours: HOURS_PROP, activity: ACTIVITY_PROP },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "delete_entry",
    title: "Delete a row",
    description: "Deletes a row by its id (from get_timesheet).",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
    annotations: { destructiveHint: true },
  },
];

const text = (s: string, isError = false) => ({ content: [{ type: "text", text: s }], ...(isError && { isError: true }) });

function describeRow(e: TimeEntry, rates: Parameters<typeof entryAmountMinor>[1]): string {
  const amount = entryAmountMinor(e, rates);
  return `- id ${e.id} · ${formatDate(e.date)} (${weekdayShort(e.date)}) · ${formatHours(e.hours)} h${amount ? ` · ${formatMoney(amount.minor)} ${amount.currency}` : ""} · ${e.activity || "(bez opisa)"}`;
}

async function callTool(deps: TimesheetDeps, user: User, name: string, args: Record<string, unknown>) {
  const now = (deps.now ?? (() => new Date()))();
  const str = (k: string) => (typeof args[k] === "string" ? (args[k] as string) : undefined);
  const log = (action: string, e: TimeEntry) =>
    logActivity(deps, { area: "timesheet", action, subject: user.name, actor: { id: user.id, name: user.name }, detail: `${formatDate(e.date)} · ${formatHours(e.hours)} h · Claude Code`, href: `/timesheet?korisnik=${user.id}&mjesec=${monthOf(e.date)}` });

  switch (name) {
    case "get_timesheet": {
      const month = str("month") ?? monthOf(sarajevoToday(now));
      if (!MONTH_RE.test(month)) return text("month must be YYYY-MM.", true);
      const sheet = await monthSheet(deps.store, user.id, month);
      const amounts = Object.entries(sheet.totals.amounts).map(([c, m]) => `${formatMoney(m as number)} ${c}`);
      return text(
        [
          `Sihterica: ${user.name} · ${monthLabel(month)} · danas je ${sarajevoToday(now)}`,
          sheet.entries.length ? sheet.entries.map((e) => describeRow(e, sheet.rates)).join("\n") : "(nema redova u ovom mjesecu)",
          `Ukupno: ${formatHours(sheet.totals.hours)} h${amounts.length ? ` · ${amounts.join(" + ")}` : ""}`,
        ].join("\n"),
      );
    }
    case "add_entry": {
      const r = await saveEntry(deps, user.id, { date: str("date") ?? "", hours: args.hours as number, activity: str("activity") ?? "" }, { source: "claude" });
      if (!r.ok) return text(errorText(r.error), true);
      await log("Unos dodan", r.value);
      return text(`Dodano: ${describeRow(r.value, [])}`);
    }
    case "update_entry": {
      const id = str("id") ?? "";
      const before = await deps.store.getTimeEntry(id);
      if (!before || before.userId !== user.id) return text("Red nije pronađen.", true);
      const r = await saveEntry(
        deps,
        user.id,
        { date: str("date") ?? before.date, hours: (args.hours as number | undefined) ?? before.hours, activity: str("activity") ?? before.activity },
        { id, source: "claude" },
      );
      if (!r.ok) return text(errorText(r.error), true);
      return text(`Izmijenjeno: ${describeRow(r.value, [])}`);
    }
    case "delete_entry": {
      const r = await deleteEntry(deps, user.id, str("id") ?? "");
      if (!r.ok) return text(r.error.message, true);
      await log("Unos obrisan", r.value);
      return text(`Obrisano: ${formatDate(r.value.date)} · ${formatHours(r.value.hours)} h`);
    }
    default:
      return text(`Nepoznat alat: ${name}`, true);
  }
}

function errorText(error: { message: string; fieldErrors?: Record<string, string> }): string {
  const fields = error.fieldErrors ? Object.entries(error.fieldErrors).map(([k, v]) => `${k}: ${v}`) : [];
  return [error.message, ...fields].join(" ");
}

async function handleOne(deps: TimesheetDeps, user: User, msg: JsonRpcMessage): Promise<JsonRpcResponse | undefined> {
  const id = msg.id ?? null;
  // Notifications (no id) get no answer.
  if (msg.id === undefined) return undefined;
  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return { jsonrpc: "2.0", id, error: { code: -32600, message: "Invalid request" } };
  const params = msg.params ?? {};
  switch (msg.method) {
    case "initialize": {
      const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: `Sihterica (Record of work) korisnika ${user.name}: jedan red po danu rada, sa satima i opisom. Prije dodavanja pročitaj mjesec (get_timesheet) da ne dupliraš dan.`,
        },
      };
    }
    case "ping":
      return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
    case "tools/call": {
      const name = typeof params.name === "string" ? params.name : "";
      const args = typeof params.arguments === "object" && params.arguments !== null ? (params.arguments as Record<string, unknown>) : {};
      return { jsonrpc: "2.0", id, result: await callTool(deps, user, name, args) };
    }
    default:
      return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${msg.method}` } };
  }
}

/**
 * Answers a POSTed body: one message or a batch. Undefined when it held only
 * notifications (the route answers 202 then).
 */
export async function handleMcpBody(deps: TimesheetDeps, user: User, body: unknown): Promise<Json | undefined> {
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handleOne(deps, user, m as JsonRpcMessage)))).filter(Boolean);
    return out.length ? (out as unknown as Json) : undefined;
  }
  if (typeof body !== "object" || body === null) return { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } };
  return (await handleOne(deps, user, body as JsonRpcMessage)) as unknown as Json | undefined;
}
