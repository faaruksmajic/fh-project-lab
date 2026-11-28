"use server";

import { revalidatePath } from "next/cache";
import { changedFields, logActivity } from "@/services/activity";
import { deletePerson, saveContract, savePerson, type ContractFileInput } from "@/services/contracts";
import type { Contract } from "@/domain/contracts";
import type { Store } from "@/store/types";
import { fromServiceError, type ActionState } from "../actionState";
import { withStore } from "../withStore";

const text = (fd: FormData, name: string): string => {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
};

async function fileOf(fd: FormData): Promise<ContractFileInput | undefined> {
  const v = fd.get("file");
  if (!v || typeof v === "string" || v.size === 0) return undefined;
  return { name: v.name, type: v.type, bytes: new Uint8Array(await v.arrayBuffer()) };
}

async function personName(store: Store, id: string): Promise<string | undefined> {
  return (await store.listContractPeople()).find((p) => p.id === id)?.name;
}

function revalidate() {
  revalidatePath("/ugovori");
}

export async function savePersonAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = text(formData, "id").trim() || undefined;
  return withStore(async (store) => {
    const before = id ? (await store.listContractPeople()).find((p) => p.id === id) : undefined;
    const result = await savePerson(
      { store },
      { name: text(formData, "name"), role: text(formData, "role"), email: text(formData, "email"), phone: text(formData, "phone") },
      id,
    );
    if (!result.ok) return fromServiceError(result.error);
    const person = result.value;
    const href = `/ugovori?osoba=${encodeURIComponent(person.id)}`;
    if (!before) await logActivity({ store }, { area: "ugovori", action: "Osoba dodana", subject: person.name, href });
    else {
      const changes = changedFields(before, person, { name: "ime", role: "uloga", email: "e-mail", phone: "telefon" });
      if (changes.length > 0) await logActivity({ store }, { area: "ugovori", action: "Osoba izmijenjena", subject: person.name, detail: changes.join(", "), href });
    }
    revalidate();
    return { ok: true };
  });
}

export async function deletePersonAction(id: string): Promise<ActionState> {
  return withStore(async (store) => {
    const name = await personName(store, id);
    const result = await deletePerson({ store }, id);
    if (!result.ok) return fromServiceError(result.error);
    await logActivity({ store }, { area: "ugovori", action: "Osoba obrisana", subject: name });
    revalidate();
    return { ok: true };
  });
}

const CONTRACT_LABELS: Partial<Record<keyof Contract, string>> = {
  title: "naziv",
  kind: "vrsta",
  startDate: "početak",
  endDate: "kraj",
  note: "napomena",
};

export async function saveContractAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = text(formData, "id").trim() || undefined;
  const file = await fileOf(formData);
  return withStore(async (store) => {
    const before = id ? await store.getContract(id) : undefined;
    const result = await saveContract(
      { store },
      {
        title: text(formData, "title"),
        personId: text(formData, "personId"),
        kind: text(formData, "kind"),
        startDate: text(formData, "startDate"),
        endDate: text(formData, "endDate"),
        note: text(formData, "note"),
      },
      { id, file, removeFile: text(formData, "removeFile") === "1" },
    );
    if (!result.ok) return fromServiceError(result.error);
    const contract = result.value;
    const owner = await personName(store, contract.personId);
    const href = `/ugovori?osoba=${encodeURIComponent(contract.personId)}`;
    if (!before) {
      await logActivity({ store }, { area: "ugovori", action: "Ugovor dodan", subject: contract.title, detail: owner && `Dodijeljen: ${owner}`, href });
    } else {
      const changes = changedFields(before, contract, CONTRACT_LABELS);
      if (before.personId !== contract.personId) changes.unshift(`osoba: ${(await personName(store, before.personId)) ?? "–"} → ${owner ?? "–"}`);
      if (file) changes.push("novi fajl");
      else if (before.file && !contract.file) changes.push("fajl uklonjen");
      if (changes.length > 0) await logActivity({ store }, { area: "ugovori", action: "Ugovor izmijenjen", subject: contract.title, detail: changes.join(", "), href });
    }
    revalidate();
    return { ok: true };
  });
}

export async function deleteContractAction(id: string): Promise<ActionState> {
  return withStore(async (store) => {
    const contract = await store.getContract(id);
    await store.deleteContract(id);
    if (contract) {
      const owner = await personName(store, contract.personId);
      await logActivity({ store }, { area: "ugovori", action: "Ugovor obrisan", subject: contract.title, detail: owner && `Bio dodijeljen: ${owner}` });
    }
    revalidate();
    return { ok: true };
  });
}
