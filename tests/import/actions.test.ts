import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnauthorizedError } from "@/auth/session";
import { createMemoryStore, resetMemoryStore } from "@/store/memory";


const sessionMock = vi.hoisted(() => ({ requireSession: vi.fn() }));
vi.mock("@/auth/session", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/auth/session")>();
  return { ...mod, requireSession: sessionMock.requireSession };
});

const storeMock = vi.hoisted(() => ({ getStore: vi.fn() }));
vi.mock("@/store", () => ({ getStore: storeMock.getStore }));

import { type UvozState, commitAction, previewAction } from "@/app/uvoz/actions";

const FIXTURE = path.join(__dirname, "fixtures", "brojevi-sample.xlsx");
const IDLE: UvozState = { phase: "idle" };

function uploadForm(): FormData {
  const fd = new FormData();
  fd.set("file", new File([readFileSync(FIXTURE)], "Brojevi faktura.xlsx"));
  return fd;
}

beforeEach(() => {
  resetMemoryStore();
  sessionMock.requireSession.mockReset();
  storeMock.getStore.mockReset();
});

describe("uvoz server actions without a session", () => {
  it("rejects the commit before the store is touched", async () => {
    sessionMock.requireSession.mockRejectedValue(new UnauthorizedError("no_session"));
    const fd = new FormData();
    fd.set("rows", JSON.stringify([{ year: 2024, row: 2, client: "Pcmc", number: "002-05/24", amount: 1500 }]));
    await expect(commitAction(IDLE, fd)).rejects.toBeInstanceOf(UnauthorizedError);
    expect(storeMock.getStore).not.toHaveBeenCalled();
  });

  it("rejects the preview before reading the upload", async () => {
    sessionMock.requireSession.mockRejectedValue(new UnauthorizedError("no_session"));
    await expect(previewAction(IDLE, uploadForm())).rejects.toBeInstanceOf(UnauthorizedError);
    expect(storeMock.getStore).not.toHaveBeenCalled();
  });
});

describe("uvoz server actions with a session", () => {
  beforeEach(() => {
    sessionMock.requireSession.mockResolvedValue({ devBypass: true });
    storeMock.getStore.mockImplementation(() => createMemoryStore());
  });

  it("previews the upload and then commits the previewed rows", async () => {
    const preview = await previewAction(IDLE, uploadForm());
    expect(preview.phase).toBe("preview");
    if (preview.phase !== "preview") return;
    expect(preview.rows).toHaveLength(15);
    expect(preview.registerEmpty).toBe(true);

    const fd = new FormData();
    fd.set("rows", preview.rowsJson);
    const done = await commitAction(IDLE, fd);
    expect(done).toEqual({ phase: "done", invoices: 15, clients: 6 });
    expect(await createMemoryStore().listInvoices()).toHaveLength(15);
  });

  it("reports an already filled register and refuses a second commit", async () => {
    const preview = await previewAction(IDLE, uploadForm());
    if (preview.phase !== "preview") throw new Error(preview.phase);
    const fd = new FormData();
    fd.set("rows", preview.rowsJson);
    await commitAction(IDLE, fd);

    const again = await previewAction(IDLE, uploadForm());
    expect(again.phase).toBe("preview");
    if (again.phase === "preview") expect(again.registerEmpty).toBe(false);

    const refused = await commitAction(IDLE, fd);
    expect(refused.phase).toBe("error");
    expect(await createMemoryStore().listInvoices()).toHaveLength(15);
  });

  it("rejects a missing file and an oversized file with a message", async () => {
    const empty = await previewAction(IDLE, new FormData());
    expect(empty.phase).toBe("error");

    const fd = new FormData();
    fd.set("file", new File([new Uint8Array(5 * 1024 * 1024 + 1)], "veliki.xlsx"));
    const big = await previewAction(IDLE, fd);
    expect(big).toMatchObject({ phase: "error" });
  });
});
