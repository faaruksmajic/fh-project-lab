"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formatMoney } from "@/domain/money";
import type { Invoice, PaymentStatus } from "@/domain/types";
import { logActivity } from "@/services/activity";
import {
  createInvoice,
  deleteInvoice,
  editInvoice,
  markReviewed,
  markSent,
  regeneratePdf,
  setBf,
  setFiscalScan,
  setHandedOver,
  setInvoicePartner,
  setPaymentStatus,
  stornoInvoice,
} from "@/services/invoices";
import { fromServiceError, type ActionState } from "../actionState";
import { withStore } from "../withStore";
import { invoiceInputFromFormData } from "./form";

const logInvoice = (store: Parameters<typeof logActivity>[0]["store"], invoice: Pick<Invoice, "id" | "number">, action: string, detail?: string) =>
  logActivity({ store }, { area: "fakture", action, subject: `Faktura ${invoice.number}`, href: `/fakture/${invoice.id}`, ...(detail && { detail }) });

function revalidateInvoice(id: string): void {
  revalidatePath("/");
  revalidatePath(`/fakture/${id}`);
  revalidatePath(`/fakture/${id}/uredi`);
}

export async function createInvoiceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await withStore(async (store) => {
    const result = await createInvoice({ store }, invoiceInputFromFormData(formData));
    if (!result.ok) return fromServiceError(result.error);
    const { invoice, pdfError } = result.value;
    await logInvoice(store, invoice, "Faktura kreirana", `${invoice.client.name} · ${formatMoney(invoice.amountBamMinor)} BAM`);
    revalidateInvoice(invoice.id);
    const query = pdfError ? `?pdfError=${encodeURIComponent(pdfError)}` : "";
    return { ok: true, redirectTo: `/fakture/${invoice.id}${query}` };
  });
  if (state.redirectTo) redirect(state.redirectTo);
  return state;
}

export async function editInvoiceAction(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await withStore(async (store) => {
    const result = await editInvoice({ store }, id, invoiceInputFromFormData(formData));
    if (!result.ok) return fromServiceError(result.error);
    const { invoice } = result.value;
    await logInvoice(store, invoice, "Faktura izmijenjena", `${invoice.client.name} · ${formatMoney(invoice.amountBamMinor)} BAM`);
    revalidateInvoice(id);
    const query = result.value.pdfError ? `?pdfError=${encodeURIComponent(result.value.pdfError)}` : "";
    return { ok: true, redirectTo: `/fakture/${id}${query}` };
  });
  if (state.redirectTo) redirect(state.redirectTo);
  return state;
}

type Transition = typeof markSent;

/** Runs a change on one invoice and logs it; `describe` gets the invoice as it was and as it is now. */
async function transitionAction(
  id: string,
  run: Transition,
  describe: (before: Invoice | undefined, after: Invoice) => { action: string; detail?: string } | undefined,
): Promise<ActionState> {
  return withStore(async (store) => {
    const before = await store.getInvoice(id);
    const result = await run({ store }, id);
    if (!result.ok) return fromServiceError(result.error);
    const entry = describe(before, result.value);
    if (entry) await logInvoice(store, result.value, entry.action, entry.detail);
    revalidateInvoice(id);
    return { ok: true };
  });
}

export async function markSentAction(id: string): Promise<ActionState> {
  return transitionAction(id, markSent, () => ({ action: "Označena kao poslana" }));
}

export async function stornoAction(id: string): Promise<ActionState> {
  return transitionAction(id, stornoInvoice, () => ({ action: "Stornirana" }));
}

/** Deletes the invoice and goes back to the list; its number becomes free. */
export async function deleteInvoiceAction(id: string): Promise<ActionState> {
  const state = await withStore(async (store) => {
    const before = await store.getInvoice(id);
    const result = await deleteInvoice({ store }, id);
    if (!result.ok) return fromServiceError(result.error);
    await logActivity(
      { store },
      {
        area: "fakture",
        action: "Faktura obrisana",
        subject: `Faktura ${result.value.number}`,
        ...(before && { detail: `${before.client.name} · ${formatMoney(before.amountBamMinor)} BAM` }),
      },
    );
    revalidateInvoice(id);
    return { ok: true, redirectTo: "/" };
  });
  if (state.redirectTo) redirect(state.redirectTo);
  return state;
}

export async function markReviewedAction(id: string): Promise<ActionState> {
  return transitionAction(id, markReviewed, () => ({ action: "Označena kao pregledana" }));
}

export async function regeneratePdfAction(id: string): Promise<ActionState> {
  return transitionAction(id, regeneratePdf, () => ({ action: "PDF ponovo napravljen" }));
}

export async function setPaymentAction(id: string, status: PaymentStatus): Promise<ActionState> {
  return transitionAction(
    id,
    (deps, invoiceId) => setPaymentStatus(deps, invoiceId, status),
    (before) => (before?.paymentStatus === status ? undefined : { action: status === "Plaćena" ? "Označena kao plaćena" : "Označena kao neplaćena" }),
  );
}

export async function setFiscalScanAction(id: string, value: boolean): Promise<ActionState> {
  return transitionAction(
    id,
    (deps, invoiceId) => setFiscalScan(deps, invoiceId, value),
    (before) => (Boolean(before?.fiscalScan) === value ? undefined : { action: value ? "Fiskalni sken označen na Drive-u" : "Fiskalni sken odznačen" }),
  );
}

export async function setHandedOverAction(id: string, value: boolean): Promise<ActionState> {
  return transitionAction(
    id,
    (deps, invoiceId) => setHandedOver(deps, invoiceId, value),
    (before) =>
      Boolean(before?.handedOver) === value
        ? undefined
        : { action: value ? "Predata klijentu s fiskalnim" : "Predaja klijentu odznačena" },
  );
}

/** Assigns the invoice to an Obračun partner, or takes it off with an empty `partnerId`. */
export async function setPartnerAction(id: string, partnerId: string): Promise<ActionState> {
  return withStore(async (store) => {
    const before = await store.getInvoice(id);
    const result = await setInvoicePartner({ store }, id, partnerId || undefined);
    if (!result.ok) return fromServiceError(result.error);
    const after = result.value;
    if (before?.partnerId !== after.partnerId) {
      const partners = await store.listPartners();
      const name = (pid?: string) => partners.find((p) => p.id === pid)?.name;
      const was = name(before?.partnerId);
      await logInvoice(store, after, after.partnerId ? `Dodijeljena na obračun: ${name(after.partnerId)}` : "Skinuta s obračuna", was && `Bila: ${was}`);
      revalidatePath("/obracun");
      for (const pid of [before?.partnerId, after.partnerId]) if (pid) revalidatePath(`/obracun/${pid}`);
    }
    revalidateInvoice(id);
    return { ok: true };
  });
}

export async function setBfAction(id: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const bf = formData.get("bf");
  return transitionAction(
    id,
    (deps, invoiceId) => setBf(deps, invoiceId, typeof bf === "string" ? bf : ""),
    (before, after) => {
      if ((before?.bf ?? "") === (after.bf ?? "")) return undefined;
      if (!after.bf) return { action: "BF broj uklonjen", detail: `Bio: ${before?.bf}` };
      return { action: before?.bf ? "BF broj promijenjen" : "BF broj unesen", detail: before?.bf ? `${before.bf} → ${after.bf}` : after.bf };
    },
  );
}
