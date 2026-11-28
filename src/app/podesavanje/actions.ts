"use server";

import { revalidatePath } from "next/cache";
import { normalizeCompanyInfo } from "@/domain/companyInfo";
import {
  checkBrandImage,
  isBrandImageKey,
  REQUIRED_SETUP_FIELDS,
  SETUP_FIELDS,
  SETUP_STEPS,
  type SetupStepKey,
} from "@/domain/setup";
import { logActivity } from "@/services/activity";
import type { Store } from "@/store/types";
import type { ActionState } from "../actionState";
import { withStore } from "../withStore";

const STEP_KEYS = new Set<string>(SETUP_STEPS.map((s) => s.key));
const isStepKey = (v: unknown): v is SetupStepKey => typeof v === "string" && STEP_KEYS.has(v);

/** The sidebar checklist sits in the layout, so every page re-renders. */
function refresh() {
  revalidatePath("/", "layout");
}

async function mark(store: Store, key: SetupStepKey, status: "done" | "skipped" | undefined) {
  const setup = await store.getSetup();
  if (status) setup.steps[key] = status;
  else delete setup.steps[key];
  await store.saveSetup(setup);
}

/** Step 1: the company details go straight into Info firme, which invoices print from. */
export async function saveSetupDetailsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return withStore(async (store) => {
    const before = await store.getCompanyInfo();
    const input: Record<string, string> = { ...before };
    for (const f of SETUP_FIELDS) input[f.key] = String(formData.get(f.key) ?? "");
    const missing = REQUIRED_SETUP_FIELDS.filter((k) => !input[k]?.trim());
    if (missing.length > 0) {
      return {
        error: "Popuni obavezna polja ili preskoči ovaj korak.",
        fieldErrors: Object.fromEntries(missing.map((k) => [k, "Obavezno."])),
      };
    }
    const after = await store.saveCompanyInfo(normalizeCompanyInfo(input));
    await mark(store, "podaci", "done");
    const changed = SETUP_FIELDS.filter((f) => before[f.key] !== after[f.key]);
    if (changed.length > 0) {
      await logActivity({ store }, { area: "postavke", action: "Podaci firme uneseni", href: "/firma", detail: changed.map((f) => f.label).join(", ") });
    }
    refresh();
    return { ok: true };
  });
}

/** Steps 2-4: logo, stamp and signature. */
export async function uploadBrandImageAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const key = formData.get("key");
  const file = formData.get("file");
  if (!isBrandImageKey(key)) return { error: "Nepoznat korak." };
  if (!file || typeof file === "string") return { error: "Izaberi sliku.", fieldErrors: { file: "Izaberi sliku." } };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const checked = checkBrandImage(bytes);
  if (!checked.ok) return { error: checked.message, fieldErrors: { file: checked.message } };
  return withStore(async (store) => {
    await store.saveBrandImage(key, { bytes, contentType: checked.type, updatedAt: new Date().toISOString() });
    await mark(store, key, "done");
    const title = SETUP_STEPS.find((s) => s.key === key)?.title ?? key;
    await logActivity({ store }, { area: "postavke", action: `${title} učitan`, href: "/podesavanje" });
    refresh();
    return { ok: true };
  });
}

export async function skipSetupStepAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const key = formData.get("key");
  if (!isStepKey(key)) return { error: "Nepoznat korak." };
  return withStore(async (store) => {
    await mark(store, key, "skipped");
    refresh();
    return { ok: true };
  });
}

/** Puts a skipped step back on the list, so the sidebar shows it again. */
export async function reopenSetupStepAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const key = formData.get("key");
  if (!isStepKey(key)) return { error: "Nepoznat korak." };
  return withStore(async (store) => {
    await mark(store, key, undefined);
    refresh();
    return { ok: true };
  });
}

/** "Preskoči sve": every open step is skipped and the checklist leaves the sidebar. */
export async function skipAllSetupAction(_prev: ActionState): Promise<ActionState> {
  return withStore(async (store) => {
    const setup = await store.getSetup();
    for (const s of SETUP_STEPS) setup.steps[s.key] ??= "skipped";
    await store.saveSetup(setup);
    refresh();
    return { ok: true };
  });
}
