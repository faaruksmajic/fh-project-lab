import { beforeEach, describe, expect, it } from "vitest";
import type { User } from "@/domain/users";
import { handleMcpBody } from "@/mcp/timesheetServer";
import { createMemoryStore, resetMemoryStore } from "@/store/memory";

const amra: User = {
  id: "amra",
  email: "amra@newfin.ba",
  name: "Amra Hodžić",
  role: "user",
  access: ["timesheet"],
  passwordHash: "",
  sessionVersion: 1,
  active: true,
  createdAt: "2026-11-01T00:00:00.000Z",
};
const zlatan: User = { ...amra, id: "zlatan", email: "zlatan@newfin.ba", name: "Zlatan" };

let ids = 0;
const deps = () => ({ store: createMemoryStore(), newId: () => `e-${++ids}`, now: () => new Date("2026-11-27T10:00:00Z") });

/** `id: null` makes a notification (no id at all). */
const rpc = (method: string, params?: Record<string, unknown>, id: number | null = 1) => ({ jsonrpc: "2.0", ...(id !== null && { id }), method, ...(params && { params }) });
type Reply = { result?: { content?: { text: string }[]; isError?: boolean; tools?: { name: string }[]; protocolVersion?: string }; error?: { code: number } };
const call = async (user: User, name: string, args: Record<string, unknown> = {}) =>
  (await handleMcpBody(deps(), user, rpc("tools/call", { name, arguments: args }))) as Reply;
const textOf = (r: Reply) => r.result?.content?.[0].text ?? "";

beforeEach(async () => {
  resetMemoryStore();
  ids = 0;
  await createMemoryStore().saveUser(amra);
  await createMemoryStore().saveUser(zlatan);
});

describe("MCP protocol", () => {
  it("initializes with the client's protocol version when supported, and lists the tools", async () => {
    const init = (await handleMcpBody(deps(), amra, rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {} }))) as Reply;
    expect(init.result?.protocolVersion).toBe("2025-03-26");
    const odd = (await handleMcpBody(deps(), amra, rpc("initialize", { protocolVersion: "1999-01-01" }))) as Reply;
    expect(odd.result?.protocolVersion).toBe("2025-06-18");
    const list = (await handleMcpBody(deps(), amra, rpc("tools/list"))) as Reply;
    expect(list.result?.tools?.map((t) => t.name)).toEqual(["get_timesheet", "add_entry", "update_entry", "delete_entry"]);
  });

  it("answers nothing to a notification, and handles a batch", async () => {
    expect(await handleMcpBody(deps(), amra, rpc("notifications/initialized", undefined, null))).toBeUndefined();
    const batch = (await handleMcpBody(deps(), amra, [rpc("ping", undefined, 1), rpc("notifications/initialized", undefined, null), rpc("nope", undefined, 2)])) as Reply[];
    expect(batch).toHaveLength(2);
    expect(batch[1].error?.code).toBe(-32601);
  });
});

describe("sihterica tools", () => {
  it("adds a row and reads it back in the month, with the total", async () => {
    const added = await call(amra, "add_entry", { date: "2026-11-27", hours: 6, activity: "Daily Standup (10:30); Testing" });
    expect(textOf(added)).toMatch(/^Dodano: .*27\.11\.2026.*6 h/);
    const sheet = await call(amra, "get_timesheet", {});
    expect(textOf(sheet)).toContain("Amra Hodžić · Novembar 2026 · danas je 2026-11-27");
    expect(textOf(sheet)).toContain("Daily Standup (10:30); Testing");
    expect(textOf(sheet)).toContain("Ukupno: 6 h");
    expect((await createMemoryStore().listTimeEntries("amra"))[0].source).toBe("claude");
  });

  it("reports invalid input as a tool error, not a protocol error", async () => {
    const r = await call(amra, "add_entry", { date: "2026-11-31", hours: 4, activity: "x" });
    expect(r.result?.isError).toBe(true);
    expect(textOf(r)).toMatch(/datum/);
  });

  it("updates only the given fields and deletes", async () => {
    await call(amra, "add_entry", { date: "2026-11-26", hours: 4, activity: "A" });
    const [row] = await createMemoryStore().listTimeEntries("amra");
    await call(amra, "update_entry", { id: row.id, hours: 5 });
    expect((await createMemoryStore().getTimeEntry(row.id))?.hours).toBe(5);
    expect((await createMemoryStore().getTimeEntry(row.id))?.activity).toBe("A");
    expect(textOf(await call(amra, "delete_entry", { id: row.id }))).toMatch(/^Obrisano/);
    expect(await createMemoryStore().listTimeEntries("amra")).toEqual([]);
  });

  it("never reaches another user's rows", async () => {
    await call(amra, "add_entry", { date: "2026-11-26", hours: 4, activity: "Amrin red" });
    const [row] = await createMemoryStore().listTimeEntries("amra");
    expect(textOf(await call(zlatan, "get_timesheet", {}))).not.toContain("Amrin red");
    expect((await call(zlatan, "update_entry", { id: row.id, hours: 9 })).result?.isError).toBe(true);
    expect((await call(zlatan, "delete_entry", { id: row.id })).result?.isError).toBe(true);
    expect((await createMemoryStore().getTimeEntry(row.id))?.hours).toBe(4);
  });
});
