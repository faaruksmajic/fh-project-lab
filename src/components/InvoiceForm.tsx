"use client";

import { type FormEvent, type MouseEvent, useActionState, useEffect, useRef, useState } from "react";
import type { ActionState } from "@/app/actionState";
import { emptyLineItem, type InvoiceFormValues, type LineItemFormValues, type TotalsFormValues } from "@/app/fakture/form";
import { decimalToMinor, formatMoney, parseDecimalInput } from "@/domain/money";
import { formatNumber } from "@/domain/numbering";
import type { Client, InvoiceKind } from "@/domain/types";
import { ActionError } from "./ActionError";
import { Alert } from "./ui/Alert";
import { PdfDialog, type PdfDialogState } from "./PdfDialog";
import { Button } from "./ui/Button";
import { Card, CardBody, CardHeader } from "./ui/Card";
import { Choice, Field, FieldError, Input, Label, Select, Textarea } from "./ui/Field";
import { PageHeader } from "./ui/PageHeader";

interface Props {
  clients: Client[];
  initial: InvoiceFormValues;
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  mode: "create" | "edit";
  /** Shown above the form, e.g. the number of the invoice being edited. */
  heading: string;
  /** Creation is refused while the register is empty; the form says so up front. */
  registerEmpty?: boolean;
  /** Where "Odustani" leads; the create form has none. */
  cancelHref?: string;
  /** Create only: the next number in order and the numbers already in the register. */
  numbering?: { next: number; taken: Array<{ seq: number; number: string }> };
}

/** `NNN-MM/GG` for a typed running number and date, or undefined while either is incomplete. */
/** Invoice amount minus WHT as form text; undefined until the invoice amount is a valid number. */
function payableAfterWht(grossText: string, whtText: string): string | undefined {
  const gross = parseDecimalInput(grossText);
  if (!gross.ok) return undefined;
  const wht = whtText.trim() === "" ? undefined : parseDecimalInput(whtText);
  if (wht && !wht.ok) return undefined;
  return formatMoney(decimalToMinor(gross.value) - (wht ? decimalToMinor(wht.value) : 0));
}

function previewNumber(seq: string, date: string): string | undefined {
  const n = Number(seq.trim());
  if (!/^\d{1,6}$/.test(seq.trim()) || n < 1 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  return formatNumber(n, date);
}

/** Asks before creating an invoice whose number is not the next one in order. */
function OutOfOrderDialog({
  dialogRef,
  number,
  expected,
  onConfirm,
}: {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
  number: string;
  expected: string;
  onConfirm: () => void;
}) {
  const close = () => dialogRef.current?.close();
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="order-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl bg-white p-0 text-slate-900 shadow-dialog"
    >
      <div className="p-6">
        <div className="flex gap-4">
          <div aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-warning-50 text-warning-700">
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div className="min-w-0">
            <h2 id="order-title" className="text-base font-semibold">
              Broj {number} nije po redu
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Sljedeći broj po redu je <span className="tnum font-medium text-slate-900">{expected}</span>. Provjeri da nisi pogriješio; ako je broj namjerno ovakav, možeš nastaviti.
            </p>
          </div>
        </div>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={close}>
            Ispravi broj
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              close();
              onConfirm();
            }}
          >
            Ipak kreiraj {number}
          </Button>
        </div>
      </div>
    </dialog>
  );
}

/** The numeric columns of a line item, in the order they are printed. */
const ITEM_AMOUNT_FIELDS = [
  ["quantity", "Količina", "1"],
  ["unitPrice", "Jed. cijena", "0,00"],
  ["net", "Iznos bez PDV", "0,00"],
  ["vat", "PDV", "0,00"],
  ["total", "Ukupno sa PDV", "0,00"],
] as const satisfies readonly (readonly [keyof LineItemFormValues, string, string])[];

/** A right-aligned amount input; every amount on the invoice is typed in by the user. */
function AmountInput({
  id,
  name,
  value,
  onChange,
  invalid,
  placeholder = "0,00",
}: {
  id: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  placeholder?: string;
}) {
  return (
    <Input
      id={id}
      name={name}
      inputMode="decimal"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-invalid={invalid}
      placeholder={placeholder}
      className="tnum text-right"
    />
  );
}

export function InvoiceForm({ clients, initial, action, mode, heading, registerEmpty, cancelHref, numbering }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const [preview, setPreview] = useState<PdfDialogState | null>(null);

  // The preview is rendered from the form as it is now, shown over the form; nothing is saved.
  const showPreview = async (e: MouseEvent<HTMLButtonElement>) => {
    const form = e.currentTarget.form;
    if (!form) return;
    setPreview({ loading: true });
    try {
      const res = await fetch("/api/preview", { method: "POST", body: new FormData(form) });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { errors?: string[] };
        setPreview({ errors: data.errors ?? ["Pregled trenutno nije moguć."] });
        return;
      }
      setPreview({ src: URL.createObjectURL(await res.blob()) });
    } catch {
      setPreview({ errors: ["Pregled nije moguć; provjeri vezu i pokušaj ponovo."] });
    }
  };
  const closePreview = () => {
    if (preview?.src) URL.revokeObjectURL(preview.src);
    setPreview(null);
  };
  const [values, setValues] = useState<InvoiceFormValues>(initial);
  const [idempotencyKey, setIdempotencyKey] = useState("");

  // One key per form instance: a repeated submit of the same form creates no second invoice.
  useEffect(() => {
    if (mode === "create") setIdempotencyKey(crypto.randomUUID());
  }, [mode]);

  const fieldError = (name: string) => state.fieldErrors?.[name];
  const set = <K extends keyof InvoiceFormValues>(key: K, value: InvoiceFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  const foreign = values.kind === "inostrana";

  const pickClient = (clientId: string) => {
    const client = clients.find((c) => c.id === clientId);
    if (!client) {
      set("clientId", "");
      return;
    }
    setValues((v) => ({
      ...v,
      clientId: client.id,
      kind: client.kind,
      currency: client.kind === "domaca" ? "BAM" : client.currency,
      paymentTermDays: String(client.paymentTermDays),
      clientName: client.name,
      clientAddress: client.address,
      clientIdNumber: client.idNumber ?? "",
      clientVatNumber: client.vatNumber ?? "",
    }));
  };

  const setKind = (kind: InvoiceKind) =>
    setValues((v) => ({
      ...v,
      kind,
      currency: kind === "domaca" ? "BAM" : v.currency === "BAM" ? "" : v.currency,
    }));

  const setItem = (index: number, patch: Partial<LineItemFormValues>) =>
    setValues((v) => ({ ...v, items: v.items.map((it, i) => (i === index ? { ...it, ...patch } : it)) }));
  const addItem = () => setValues((v) => ({ ...v, items: [...v.items, emptyLineItem()] }));
  const removeItem = (index: number) =>
    setValues((v) => ({ ...v, items: v.items.length > 1 ? v.items.filter((_, i) => i !== index) : v.items }));

  const setTotal = (key: keyof TotalsFormValues, value: string) =>
    setValues((v) => {
      const totals = { ...v.totals, [key]: value };
      // Foreign invoices: the amount for payment follows the invoice amount minus WHT.
      if (v.kind === "inostrana" && (key === "gross" || key === "wht")) {
        const payable = payableAfterWht(totals.gross, totals.wht);
        if (payable !== undefined) totals.payable = payable;
      }
      return { ...v, totals };
    });

  const invalid = (name: string) => (fieldError(name) ? true : undefined);
  const currencyLabel = values.currency || "valuta";

  /** One labelled amount field of the totals block. */
  const totalField = (key: keyof TotalsFormValues, label: string, hint?: string) => (
    <Field label={label} htmlFor={`totals-${key}`} error={fieldError(`totals.${key}`)} hint={hint}>
      <AmountInput
        id={`totals-${key}`}
        name={`totals.${key}`}
        value={values.totals[key]}
        onChange={(value) => setTotal(key, value)}
        invalid={invalid(`totals.${key}`)}
      />
    </Field>
  );

  // Running number: a taken one is shown at once (the server refuses it too); one out of
  // order asks for confirmation on submit and is then sent as typed.
  const orderDialog = useRef<HTMLDialogElement>(null);
  const confirmedSeq = useRef<string | null>(null);
  const typedNumber = mode === "create" ? previewNumber(values.seq, values.date) : undefined;
  const typedSeq = typedNumber ? Number(values.seq.trim()) : undefined;
  const takenBy = typedSeq !== undefined ? numbering?.taken.find((t) => t.seq === typedSeq) : undefined;
  const outOfOrder = typedSeq !== undefined && numbering !== undefined && typedSeq !== numbering.next;
  const expectedNumber = numbering && /^\d{4}-\d{2}-\d{2}$/.test(values.date) ? formatNumber(numbering.next, values.date) : String(numbering?.next ?? "");

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    if (mode !== "create" || !outOfOrder || takenBy || confirmedSeq.current === values.seq.trim()) return;
    e.preventDefault();
    orderDialog.current?.showModal();
  };
  const formRef = useRef<HTMLFormElement>(null);
  const confirmOutOfOrder = () => {
    confirmedSeq.current = values.seq.trim();
    formRef.current?.requestSubmit();
  };

  const submitLabel = pending ? "Spremam…" : mode === "create" ? "Kreiraj fakturu" : "Sačuvaj izmjene";

  return (
    <form ref={formRef} action={formAction} onSubmit={onSubmit} className="space-y-6">
      <PageHeader
        title={heading}
        description={
          mode === "create"
            ? "Redni broj je predložen kao sljedeći po redu; možeš ga promijeniti."
            : "Broj ostaje isti; datum se može mijenjati samo unutar istog mjeseca i godine. Postojeći PDF se zamjenjuje novim."
        }
        crumbs={cancelHref ? [{ href: "/", label: "Fakture" }, { href: cancelHref, label: "Faktura" }] : [{ href: "/", label: "Fakture" }]}
      />

      {registerEmpty && (
        <Alert tone="warning" role="alert">
          Evidencija je prazna. Prvo uvezi historiju (stranica Uvoz) da bi numeracija nastavila od posljednjeg broja.
        </Alert>
      )}

      <ActionError state={state} />
      {idempotencyKey && <input type="hidden" name="idempotencyKey" value={idempotencyKey} />}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader
              title="Klijent"
              description="Izbor sačuvanog klijenta popunjava polja ispod; izmjene na ovoj fakturi ne mijenjaju sačuvanog klijenta."
            />
            <CardBody className="grid gap-5 sm:grid-cols-2">
              <Field label="Sačuvani klijent" htmlFor="clientId" className="sm:col-span-2">
                <Select id="clientId" name="clientId" value={values.clientId} onChange={(e) => pickClient(e.target.value)}>
                  <option value="">– ručni unos –</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Naziv" htmlFor="clientName" error={fieldError("client.name")} className="sm:col-span-2">
                <Input
                  id="clientName"
                  name="clientName"
                  value={values.clientName}
                  onChange={(e) => set("clientName", e.target.value)}
                  aria-invalid={invalid("client.name")}
                  autoComplete="organization"
                />
              </Field>
              <Field label="Adresa" htmlFor="clientAddress" error={fieldError("client.address")} className="sm:col-span-2">
                <Textarea
                  id="clientAddress"
                  name="clientAddress"
                  rows={3}
                  value={values.clientAddress}
                  onChange={(e) => set("clientAddress", e.target.value)}
                  aria-invalid={invalid("client.address")}
                />
              </Field>
              <Field label="ID broj" htmlFor="clientIdNumber">
                <Input id="clientIdNumber" name="clientIdNumber" value={values.clientIdNumber} onChange={(e) => set("clientIdNumber", e.target.value)} />
              </Field>
              <Field label="PDV broj" htmlFor="clientVatNumber">
                <Input id="clientVatNumber" name="clientVatNumber" value={values.clientVatNumber} onChange={(e) => set("clientVatNumber", e.target.value)} />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={mode === "create" ? "Broj, datum i uslovi" : "Datum i uslovi"} />
            <CardBody className="space-y-5">
              {mode === "create" && (
                <Field
                  label="Redni broj"
                  htmlFor="seq"
                  error={fieldError("seq") ?? (takenBy ? `Zauzet: već postoji faktura ${takenBy.number}.` : undefined)}
                  hint={
                    typedNumber
                      ? `Broj fakture: ${typedNumber}${outOfOrder && !takenBy ? ` · sljedeći po redu je ${expectedNumber}` : ""}`
                      : `Sljedeći po redu: ${expectedNumber}`
                  }
                  className="sm:max-w-xs"
                >
                  <Input
                    id="seq"
                    name="seq"
                    inputMode="numeric"
                    value={values.seq}
                    onChange={(e) => set("seq", e.target.value)}
                    aria-invalid={fieldError("seq") || takenBy ? true : undefined}
                    className="tnum"
                  />
                </Field>
              )}
              <fieldset>
                <legend className="mb-1.5 block text-[13px] font-medium text-slate-700">Vrsta fakture</legend>
                <div className="flex flex-wrap gap-x-6 gap-y-2">
                  <Choice name="kind" value="domaca" checked={!foreign} onChange={() => setKind("domaca")} label="Domaća (bosanski, BAM)" />
                  <Choice name="kind" value="inostrana" checked={foreign} onChange={() => setKind("inostrana")} label="Inostrana (engleski, valuta klijenta)" />
                </div>
              </fieldset>
              <div className="grid gap-5 sm:grid-cols-3">
                <Field label="Datum" htmlFor="date" error={fieldError("date")}>
                  <Input id="date" name="date" type="date" value={values.date} onChange={(e) => set("date", e.target.value)} aria-invalid={invalid("date")} />
                </Field>
                <Field label="Valuta" htmlFor="currency" error={fieldError("currency")}>
                  <Input
                    id="currency"
                    name="currency"
                    value={values.currency}
                    onChange={(e) => set("currency", e.target.value.toUpperCase())}
                    readOnly={!foreign}
                    maxLength={3}
                    aria-invalid={invalid("currency")}
                    className="uppercase"
                  />
                </Field>
                <Field label="Rok plaćanja (dana)" htmlFor="paymentTermDays" error={fieldError("paymentTermDays")}>
                  <Input
                    id="paymentTermDays"
                    name="paymentTermDays"
                    inputMode="numeric"
                    value={values.paymentTermDays}
                    onChange={(e) => set("paymentTermDays", e.target.value)}
                    aria-invalid={invalid("paymentTermDays")}
                  />
                </Field>
              </div>
              <Field label="Uslovi isporuke" htmlFor="deliveryTerms" hint="Neobavezno; štampa se na fakturi ako je uneseno.">
                <Input id="deliveryTerms" name="deliveryTerms" value={values.deliveryTerms} onChange={(e) => set("deliveryTerms", e.target.value)} />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Stavke"
              actions={
                <Button variant="secondary" size="sm" onClick={addItem}>
                  <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M10 4v12M4 10h12" strokeLinecap="round" />
                  </svg>
                  Dodaj stavku
                </Button>
              }
            />
            <CardBody className="space-y-4 sm:space-y-0 sm:p-0">
              <FieldError message={fieldError("items")} />
              {values.items.map((item, i) => (
                <div key={i} className="space-y-3 rounded-md border border-slate-200 p-4 sm:rounded-none sm:border-0 sm:border-b sm:border-slate-100 sm:px-5 sm:py-4 sm:last:border-b-0">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <Label htmlFor={`items-${i}-description`}>{values.items.length > 1 ? `Opis stavke ${i + 1}` : "Opis stavke"}</Label>
                      <Textarea
                        id={`items-${i}-description`}
                        name={`items[${i}].description`}
                        rows={2}
                        value={item.description}
                        onChange={(e) => setItem(i, { description: e.target.value })}
                        aria-invalid={invalid(`items.${i}.description`)}
                        placeholder="Opis usluge"
                      />
                      <FieldError message={fieldError(`items.${i}.description`)} />
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removeItem(i)}
                      disabled={values.items.length === 1}
                      aria-label={`Ukloni stavku ${i + 1}`}
                      title="Ukloni stavku"
                      className="mt-6 h-9 w-9 px-0 text-slate-500 hover:text-danger-700"
                    >
                      <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                        <path d="M4 6h12M8 6V4h4v2M6 6l.8 10h6.4L14 6" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    {ITEM_AMOUNT_FIELDS.map(([key, label, placeholder]) => (
                      <div key={key} className="min-w-0">
                        <Label htmlFor={`items-${i}-${key}`}>{label}</Label>
                        <AmountInput
                          id={`items-${i}-${key}`}
                          name={`items[${i}].${key}`}
                          value={item[key]}
                          onChange={(value) => setItem(i, { [key]: value })}
                          invalid={invalid(`items.${i}.${key}`)}
                          placeholder={placeholder}
                        />
                        <FieldError message={fieldError(`items.${i}.${key}`)} />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6">
          <Card>
            <CardHeader title="Ukupno" />
            <CardBody className="space-y-4">
              {foreign ? (
                <>
                  {totalField("payable", `Za plaćanje (${currencyLabel})`)}
                  {totalField("vat", "PDV")}
                  {totalField("bam", "Ukupno BAM")}
                  <p className="border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-500">
                    Samo ako ima poreza po odbitku (WHT). Bez WHT-a faktura prikazuje samo iznos za plaćanje, PDV i ukupno BAM.
                  </p>
                  {totalField("gross", `Iznos fakture prije WHT (${currencyLabel})`)}
                  {totalField("wht", `WHT iznos (${currencyLabel})`, "Iznos koji se oduzima od fakture.")}
                  <Field
                    label="WHT (%) — opcionalno"
                    htmlFor="whtPercent"
                    error={fieldError("whtPercent")}
                    hint="Samo za natpis na fakturi; prazno znači bez procenta."
                  >
                    <AmountInput
                      id="whtPercent"
                      name="whtPercent"
                      value={values.whtPercent}
                      onChange={(value) => set("whtPercent", value)}
                      invalid={invalid("whtPercent")}
                      placeholder="5"
                    />
                  </Field>
                  <Field label="Napomena o kursu" htmlFor="rateNote" hint="Štampa se na fakturi kako je napisana.">
                    <Textarea id="rateNote" name="rateNote" rows={4} value={values.rateNote} onChange={(e) => set("rateNote", e.target.value)} />
                  </Field>
                </>
              ) : (
                <>
                  {totalField("net", "Ukupno bez PDV-a (BAM)")}
                  {totalField("vat", "Iznos PDV-a")}
                  {totalField("gross", "Ukupno sa PDV-om (BAM)")}
                </>
              )}
            </CardBody>
            <div className="space-y-2 border-t border-slate-200 px-5 py-4">
              <Button type="submit" variant="primary" size="lg" pending={pending} className="w-full">
                {submitLabel}
              </Button>
              {mode === "create" && (
                <Button variant="secondary" size="lg" className="w-full" disabled={pending} pending={preview?.loading} onClick={showPreview}>
                  Pregled PDF-a
                </Button>
              )}
              {pending && (
                <p className="text-center text-xs text-slate-500" role="status">
                  Spremam fakturu i PDF…
                </p>
              )}
            </div>
          </Card>
        </aside>
      </div>
      <PdfDialog title="Pregled fakture" state={preview} onClose={closePreview} />
      {mode === "create" && typedNumber && (
        <OutOfOrderDialog dialogRef={orderDialog} number={typedNumber} expected={expectedNumber} onConfirm={confirmOutOfOrder} />
      )}
    </form>
  );
}
