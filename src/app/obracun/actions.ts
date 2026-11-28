"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formatMoney } from "@/domain/money";
import { ENTRY_KIND_LABEL, type EntryKind, type PartnerEntry } from "@/domain/partners";
import { logActivity } from "@/services/activity";
import type { Store } from "@/store/types";
import { saveEntry, savePartner, settleSaldo } from "@/services/partners";
import { fromServiceError, type ActionState } from "../actionState";
import { withStore } from "../withStore";

const text = (fd: FormData, name: string): string => {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
};

const amountText = (e: PartnerEntry) =>
  `${e.kind === "poravnanje" ? (e.amountMinor > 0 ? "+" : "−") : ""}${formatMoney(Math.abs(e.amountMinor))} BAM`;

const entryText = (e: PartnerEntry) => [`${ENTRY_KIND_LABEL[e.kind]} ${amountText(e)}`, e.date.split("-").reverse().join(".") + ".", e.note].filter(Boolean).join(" · ");

async function partnerName(store: Store, id: string): Promise<string | undefined> {
  return (await store.listPartners()).find((p) => p.id === id)?.name;
}

export async function savePartnerAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = text(formData, "id").trim() || undefined;
  return withStore(async (store) => {
    const oldName = id ? await partnerName(store, id) : undefined;
    const result = await savePartner({ store }, { name: text(formData, "name") }, id);
    if (!result.ok) return fromServiceError(result.error);
    const href = `/obracun/${result.value.id}`;
    if (!id) await logActivity({ store }, { area: "obracun", action: "Partner dodan", subject: result.value.name, href });
    else if (oldName !== result.value.name) {
      await logActivity({ store }, { area: "obracun", action: "Partner preimenovan", subject: result.value.name, detail: `Bio: ${oldName}`, href });
    }
    revalidatePath("/obracun");
    revalidatePath(`/obracun/${result.value.id}`);
    return { ok: true };
  });
}

/** Deletes the partner with all their entries, then goes back to the list. */
export async function deletePartnerAction(id: string): Promise<ActionState> {
  const state = await withStore(async (store) => {
    const name = await partnerName(store, id);
    const count = (await store.listEntries(id)).length;
    await store.deletePartner(id);
    await logActivity({ store }, { area: "obracun", action: "Partner obrisan", subject: name, detail: `Obrisana kartica sa ${count} stavki` });
    revalidatePath("/obracun");
    return { ok: true, redirectTo: "/obracun" };
  });
  if (state.redirectTo) redirect(state.redirectTo);
  return state;
}

export async function saveEntryAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const partnerId = text(formData, "partnerId");
  const id = text(formData, "id").trim() || undefined;
  return withStore(async (store) => {
    const before = id ? (await store.listEntries(partnerId)).find((e) => e.id === id) : undefined;
    // "Izmiri cijeli saldo": the amount is whatever brings the saldo to zero at save time.
    const result =
      !id && text(formData, "mode") === "all"
        ? await settleSaldo({ store }, partnerId, { date: text(formData, "date"), note: text(formData, "note") })
        : await saveEntry(
            { store },
            partnerId,
            {
              date: text(formData, "date"),
              kind: text(formData, "kind") as EntryKind,
              amount: text(formData, "amount"),
              note: text(formData, "note"),
              direction: (text(formData, "direction") || undefined) as "plus" | "minus" | undefined,
            },
            id,
          );
    if (!result.ok) return fromServiceError(result.error);
    const entry = result.value;
    const kind = ENTRY_KIND_LABEL[entry.kind];
    await logActivity(
      { store },
      {
        area: "obracun",
        action: before ? `${kind} izmijenjena` : entry.kind === "poravnanje" ? "Saldo poravnan" : `${kind} dodana`,
        subject: await partnerName(store, partnerId),
        detail: before ? `${entryText(before)} → ${entryText(entry)}` : entryText(entry),
        href: `/obracun/${partnerId}`,
      },
    );
    revalidatePath("/obracun");
    revalidatePath(`/obracun/${partnerId}`);
    return { ok: true };
  });
}

export async function deleteEntryAction(partnerId: string, id: string): Promise<ActionState> {
  return withStore(async (store) => {
    const entry = (await store.listEntries(partnerId)).find((e) => e.id === id);
    await store.deleteEntry(id);
    if (entry) {
      await logActivity(
        { store },
        {
          area: "obracun",
          action: `${ENTRY_KIND_LABEL[entry.kind]} obrisana`,
          subject: await partnerName(store, partnerId),
          detail: entryText(entry),
          href: `/obracun/${partnerId}`,
        },
      );
    }
    revalidatePath("/obracun");
    revalidatePath(`/obracun/${partnerId}`);
    return { ok: true };
  });
}
