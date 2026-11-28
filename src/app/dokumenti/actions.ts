"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { personFolderHref } from "@/domain/documents";
import { changedFields, logActivity } from "@/services/activity";
import { savePerson } from "@/services/contracts";
import { saveDocument, savePersonLinks, type DocumentFileInput } from "@/services/documents";
import type { Store } from "@/store/types";
import { fromServiceError, type ActionState } from "../actionState";
import { withStore, withUser } from "../withStore";

const text = (fd: FormData, name: string): string => {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
};

async function fileOf(fd: FormData): Promise<DocumentFileInput | undefined> {
  const v = fd.get("file");
  if (!v || typeof v === "string" || v.size === 0) return undefined;
  return { name: v.name, type: v.type, bytes: new Uint8Array(await v.arrayBuffer()) };
}

async function personName(store: Store, id: string): Promise<string | undefined> {
  return (await store.listContractPeople()).find((p) => p.id === id)?.name;
}

function revalidate(personId?: string) {
  revalidatePath("/dokumenti");
  if (personId) revalidatePath(personFolderHref(personId));
  revalidatePath("/ugovori");
}

/** A new person straight from Dokumenti; the same list Ugovori uses. */
export async function addFolderPersonAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await withStore(async (store) => {
    const result = await savePerson({ store }, { name: text(formData, "name"), role: text(formData, "role"), email: text(formData, "email"), phone: text(formData, "phone") });
    if (!result.ok) return fromServiceError(result.error);
    const person = result.value;
    await logActivity({ store }, { area: "dokumenti", action: "Osoba dodana", subject: person.name, href: personFolderHref(person.id) });
    revalidate(person.id);
    return { ok: true, redirectTo: personFolderHref(person.id) };
  });
  if (state.redirectTo) redirect(state.redirectTo);
  return state;
}

const DOCUMENT_LABELS = { title: "naziv", category: "kategorija", date: "datum", note: "napomena" } as const;

export async function saveDocumentAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = text(formData, "id").trim() || undefined;
  const file = await fileOf(formData);
  return withStore(async (store) => {
    const before = id ? await store.getPersonDocument(id) : undefined;
    const result = await saveDocument(
      { store },
      { personId: text(formData, "personId"), title: text(formData, "title"), category: text(formData, "category"), date: text(formData, "date"), note: text(formData, "note") },
      { id, file },
    );
    if (!result.ok) return fromServiceError(result.error);
    const doc = result.value;
    const owner = await personName(store, doc.personId);
    const href = personFolderHref(doc.personId);
    if (!before) {
      await logActivity({ store }, { area: "dokumenti", action: "Dokument dodan", subject: doc.title, detail: [owner, doc.file.name].filter(Boolean).join(" · "), href });
    } else {
      const changes = changedFields(before, doc, DOCUMENT_LABELS);
      if (file) changes.push(`novi fajl: ${doc.file.name}`);
      if (changes.length > 0) await logActivity({ store }, { area: "dokumenti", action: "Dokument izmijenjen", subject: doc.title, detail: changes.join(", "), href });
    }
    revalidate(doc.personId);
    return { ok: true };
  });
}

export async function deleteDocumentAction(id: string): Promise<ActionState> {
  return withStore(async (store) => {
    const doc = await store.getPersonDocument(id);
    await store.deletePersonDocument(id);
    if (doc) {
      const owner = await personName(store, doc.personId);
      await logActivity({ store }, { area: "dokumenti", action: "Dokument obrisan", subject: doc.title, detail: owner && `Osoba: ${owner}`, href: personFolderHref(doc.personId) });
    }
    revalidate(doc?.personId);
    return { ok: true };
  });
}

export async function saveLinksAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const personId = text(formData, "personId");
  return withUser(async ({ user, store, rawStore }) => {
    const result = await savePersonLinks({ store, rawStore }, { user }, personId, { userId: text(formData, "userId"), partnerId: text(formData, "partnerId") });
    if (!result.ok) return fromServiceError(result.error);
    await logActivity({ store }, { area: "dokumenti", action: "Veze osobe izmijenjene", subject: result.value.name, href: personFolderHref(personId) });
    revalidate(personId);
    return { ok: true };
  });
}
