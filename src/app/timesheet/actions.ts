"use server";

import { revalidatePath } from "next/cache";
import { formatDate, formatHours, monthLabel, type TimeEntry } from "@/domain/timesheet";
import type { User } from "@/domain/users";
import { logActivity } from "@/services/activity";
import { deleteEntry, importWorkbook, ownerFor, removeRate, saveEntry, setRate } from "@/services/timesheet";
import type { Store } from "@/store/types";
import { fromServiceError, type ActionState } from "../actionState";
import { withUser } from "../withStore";

const text = (fd: FormData, name: string): string => {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
};

const sheetHref = (ownerId: string, month: string) => `/timesheet?korisnik=${encodeURIComponent(ownerId)}&mjesec=${month}`;

/** Whose sheet: the admin's pick (which must be a real user), otherwise the actor's own. */
async function ownerOf(actor: User, rawStore: Store, requested: string | undefined): Promise<User | undefined> {
  const id = ownerFor(actor, requested || undefined);
  return id === actor.id ? actor : rawStore.getUser(id);
}

export interface SaveEntryState extends ActionState {
  entry?: TimeEntry;
}

/** Adds or changes one row from the grid; called directly, not as a form. */
export async function saveEntryAction(input: { owner?: string; id?: string; date: string; hours: string; activity: string }): Promise<SaveEntryState> {
  let saved: TimeEntry | undefined;
  const state = await withUser(async ({ user, store, rawStore }) => {
    const owner = await ownerOf(user, rawStore, input.owner);
    if (!owner) return { error: "Korisnik nije pronađen." };
    const result = await saveEntry({ store }, owner.id, input, { id: input.id || undefined, source: "web" });
    if (!result.ok) return fromServiceError(result.error);
    saved = result.value;
    if (!input.id) {
      await logActivity({ store }, { area: "timesheet", action: "Unos dodan", subject: owner.name, detail: `${formatDate(saved.date)} · ${formatHours(saved.hours)} h`, href: sheetHref(owner.id, saved.date.slice(0, 7)) });
    }
    revalidatePath("/timesheet");
    return { ok: true };
  });
  return { ...state, entry: saved };
}

export async function deleteEntryAction(owner: string, id: string): Promise<ActionState> {
  return withUser(async ({ user, store, rawStore }) => {
    const o = await ownerOf(user, rawStore, owner);
    if (!o) return { error: "Korisnik nije pronađen." };
    const result = await deleteEntry({ store }, o.id, id);
    if (!result.ok) return fromServiceError(result.error);
    await logActivity({ store }, { area: "timesheet", action: "Unos obrisan", subject: o.name, detail: `${formatDate(result.value.date)} · ${formatHours(result.value.hours)} h` });
    revalidatePath("/timesheet");
    return { ok: true };
  });
}

export interface ImportState extends ActionState {
  months?: string[];
  rows?: number;
}

export async function importAction(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const v = formData.get("file");
  const file = v && typeof v !== "string" && v.size > 0 ? { name: v.name, bytes: new Uint8Array(await v.arrayBuffer()) } : undefined;
  let done: { months: string[]; rows: number } | undefined;
  const state = await withUser(async ({ user, store, rawStore }) => {
    const owner = await ownerOf(user, rawStore, text(formData, "owner"));
    if (!owner) return { error: "Korisnik nije pronađen." };
    const result = await importWorkbook({ store }, owner.id, file);
    if (!result.ok) return fromServiceError(result.error);
    done = result.value;
    await logActivity(
      { store },
      {
        area: "timesheet",
        action: "Sihterica uvezena iz Excela",
        subject: owner.name,
        detail: `${file?.name} · ${result.value.months.map(monthLabel).join(", ")} · ${result.value.rows} redova`,
        href: sheetHref(owner.id, result.value.months[result.value.months.length - 1]),
      },
    );
    revalidatePath("/timesheet");
    return { ok: true };
  });
  return { ...state, ...done };
}

/** The user's own satnica; nobody sets it for someone else. */
export async function setRateAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return withUser(async ({ user, store }) => {
    const result = await setRate({ store }, user.id, { from: text(formData, "from"), rate: text(formData, "rate"), currency: text(formData, "currency") });
    if (!result.ok) return fromServiceError(result.error);
    await logActivity({ store }, { area: "timesheet", action: "Satnica postavljena", subject: user.name, detail: `od ${formatDate(text(formData, "from"))}` });
    revalidatePath("/timesheet");
    return { ok: true };
  });
}

export async function removeRateAction(from: string): Promise<ActionState> {
  return withUser(async ({ user, store }) => {
    await removeRate({ store }, user.id, from);
    revalidatePath("/timesheet");
    return { ok: true };
  });
}
