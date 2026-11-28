"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Client } from "@/domain/types";
import { changedFields, logActivity } from "@/services/activity";
import { saveClient } from "@/services/clients";
import { fromServiceError, type ActionState } from "../actionState";
import { withStore } from "../withStore";

const text = (fd: FormData, name: string): string => {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
};

const CLIENT_FIELDS: Partial<Record<keyof Client, string>> = {
  name: "naziv",
  address: "adresa",
  idNumber: "ID broj",
  vatNumber: "PDV broj",
  kind: "vrsta",
  currency: "valuta",
  paymentTermDays: "rok plaćanja",
  language: "jezik",
};

function clientSummary(c: Client): string {
  return [c.kind === "inostrana" ? "Inostrani" : "Domaći", c.currency, `rok ${c.paymentTermDays} dana`].join(" · ");
}

export async function saveClientAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = text(formData, "id").trim() || undefined;
  const state = await withStore(async (store) => {
    const before = id ? (await store.listClients()).find((c) => c.id === id) : undefined;
    const result = await saveClient(
      { store },
      {
        name: text(formData, "name"),
        address: text(formData, "address"),
        idNumber: text(formData, "idNumber"),
        vatNumber: text(formData, "vatNumber"),
        kind: text(formData, "kind") as "domaca" | "inostrana",
        currency: text(formData, "currency"),
        paymentTermDays: text(formData, "paymentTermDays"),
        language: text(formData, "language") as "bs" | "en",
      },
      id,
    );
    if (!result.ok) return fromServiceError(result.error);
    const client = result.value;
    if (!before) {
      await logActivity({ store }, { area: "klijenti", action: "Klijent dodan", subject: client.name, detail: clientSummary(client) });
    } else {
      const changed = changedFields(before, client, CLIENT_FIELDS);
      if (changed.length > 0) {
        const renamed = before.name !== client.name ? ` (bio: ${before.name})` : "";
        await logActivity({ store }, { area: "klijenti", action: "Klijent izmijenjen", subject: client.name + renamed, detail: changed.join("; ") });
      }
    }
    revalidatePath("/klijenti");
    revalidatePath("/fakture/nova");
    return { ok: true, redirectTo: "/klijenti" };
  });
  if (state.redirectTo) redirect(state.redirectTo);
  return state;
}
