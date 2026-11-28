"use client";

import { type ReactNode, useActionState, useEffect, useRef, useState } from "react";
import type { ActionState } from "@/app/actionState";
import { saveEntryAction, savePartnerAction } from "@/app/obracun/actions";
import { formatMoney } from "@/domain/money";
import { ENTRY_KIND_LABEL, type EntryKind, type Partner, type PartnerEntry } from "@/domain/partners";
import { ActionError } from "../ActionError";
import { Button } from "../ui/Button";
import { Choice, Field, FieldError, Input, Textarea } from "../ui/Field";

/** A modal shown while `open` is true; Esc closes it through `onClose`. */
export function Modal({ open, onClose, wide, children }: { open: boolean; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      // showModal moves focus to the dialog itself; hand it to the field the form marked.
      el.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      // The close event is queued; when the dialog was reopened before it fired, it is stale and ignored.
      onClose={() => {
        if (!ref.current?.open) onClose();
      }}
      aria-labelledby="partner-dialog-title"
      className={`m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-1rem)] ${wide ? "max-w-4xl" : "max-w-md"} overflow-hidden rounded-xl bg-white p-0 text-slate-900 shadow-dialog`}
    >
      {open && children}
    </dialog>
  );
}

export function DialogFrame({
  title,
  description,
  pending,
  submitLabel,
  onCancel,
  children,
}: {
  title: string;
  description?: string;
  pending: boolean;
  submitLabel: string;
  onCancel: () => void;
  children: ReactNode;
}) {
  return (
    <>
      <div className="border-b border-slate-200 px-6 py-4">
        <h2 id="partner-dialog-title" className="text-base font-semibold text-slate-900">
          {title}
        </h2>
        {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">{children}</div>
      <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3">
        <Button variant="ghost" onClick={onCancel} disabled={pending}>
          Odustani
        </Button>
        <Button type="submit" variant="primary" pending={pending}>
          {pending ? "Spremam…" : submitLabel}
        </Button>
      </div>
    </>
  );
}

/** Calls `onDone` after each successful save. */
export function useOnSuccess(state: ActionState, onDone: () => void) {
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    if (state.ok) done.current();
  }, [state]);
}

export function PartnerForm({ partner, onDone }: { partner?: Partner; onDone: () => void }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(savePartnerAction, {});
  useOnSuccess(state, onDone);
  return (
    <form action={formAction} className="flex max-h-[inherit] flex-col">
      <DialogFrame
        title={partner ? `Preimenuj: ${partner.name}` : "Novi partner"}
        description={partner ? undefined : "Osoba koja učestvuje u prihodu od faktura."}
        pending={pending}
        submitLabel={partner ? "Sačuvaj" : "Dodaj partnera"}
        onCancel={onDone}
      >
        <ActionError state={state} />
        {partner && <input type="hidden" name="id" value={partner.id} />}
        <Field label="Ime" htmlFor="partner-name" error={state.fieldErrors?.name}>
          <Input
            id="partner-name"
            name="name"
            defaultValue={partner?.name}
            autoFocus
            data-autofocus
            autoComplete="off"
            aria-invalid={state.fieldErrors?.name ? true : undefined}
          />
        </Field>
      </DialogFrame>
    </form>
  );
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function EntryForm({
  partner,
  entry,
  kind: initialKind = "uplata",
  onDone,
}: {
  partner: Partner;
  entry?: PartnerEntry;
  kind?: EntryKind;
  onDone: () => void;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(saveEntryAction, {});
  const [kind, setKind] = useState<EntryKind>(entry?.kind ?? initialKind);
  useOnSuccess(state, onDone);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="flex max-h-[inherit] flex-col">
      <DialogFrame
        title={entry ? "Uredi stavku" : `Nova ${ENTRY_KIND_LABEL[kind].toLowerCase()}`}
        description={partner.name}
        pending={pending}
        submitLabel={entry ? "Sačuvaj izmjene" : "Proknjiži"}
        onCancel={onDone}
      >
        <ActionError state={state} />
        <input type="hidden" name="partnerId" value={partner.id} />
        {entry && <input type="hidden" name="id" value={entry.id} />}
        <fieldset>
          <legend className="mb-1.5 block text-[13px] font-medium text-slate-700">Vrsta stavke</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <Choice name="kind" value="uplata" checked={kind === "uplata"} onChange={() => setKind("uplata")} label="Uplata (pripada partneru)" />
            <Choice name="kind" value="isplata" checked={kind === "isplata"} onChange={() => setKind("isplata")} label="Isplata (isplaćeno partneru)" />
          </div>
          <FieldError message={fe.kind} />
        </fieldset>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Iznos (BAM)" htmlFor="entry-amount" error={fe.amount}>
            <Input
              id="entry-amount"
              name="amount"
              inputMode="decimal"
              autoFocus
              data-autofocus
              // Editing usually means fixing the amount: select it so typing replaces it.
              onFocus={(ev) => ev.currentTarget.select()}
              autoComplete="off"
              defaultValue={entry ? formatMoney(entry.amountMinor) : ""}
              placeholder="npr. 1500,00"
              aria-invalid={fe.amount ? true : undefined}
              className="tnum"
            />
          </Field>
          <Field label="Datum knjiženja" htmlFor="entry-date" error={fe.date}>
            <Input
              id="entry-date"
              name="date"
              type="date"
              defaultValue={entry?.date ?? today()}
              aria-invalid={fe.date ? true : undefined}
              className="tnum"
            />
          </Field>
        </div>
        <Field label="Opis" htmlFor="entry-note" hint="Npr. broj fakture ili obračunski period.">
          <Textarea id="entry-note" name="note" rows={2} defaultValue={entry?.note} />
        </Field>
      </DialogFrame>
    </form>
  );
}

/** "+1234,56" / "−1234,56": a poravnanje or saldo change with its direction. */
export function formatSigned(minor: number): string {
  return `${minor > 0 ? "+" : minor < 0 ? "−" : ""}${formatMoney(Math.abs(minor))}`;
}

/**
 * Poravnanje: settles the saldo by hand, e.g. a debt that was forgiven. A new
 * one can clear the whole saldo (the amount is worked out when it is saved) or
 * move it by any amount either way; an existing one is edited by amount.
 */
export function SettlementForm({
  partner,
  saldo,
  entry,
  onDone,
}: {
  partner: Partner;
  /** The partner's saldo now, including this entry when editing. */
  saldo: number;
  entry?: PartnerEntry;
  onDone: () => void;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(saveEntryAction, {});
  const [mode, setMode] = useState<"all" | "custom">(entry || saldo === 0 ? "custom" : "all");
  const [direction, setDirection] = useState<"plus" | "minus">(entry ? (entry.amountMinor < 0 ? "minus" : "plus") : saldo < 0 ? "plus" : "minus");
  useOnSuccess(state, onDone);
  const fe = state.fieldErrors ?? {};
  const saldoText =
    saldo > 0 ? `firma duguje partneru ${formatMoney(saldo)} BAM` : saldo < 0 ? `partner duguje ${formatMoney(-saldo)} BAM` : "saldo je izmiren";
  return (
    <form action={formAction} className="flex max-h-[inherit] flex-col">
      <DialogFrame
        title={entry ? "Uredi poravnanje" : "Poravnaj saldo"}
        description={`${partner.name} · trenutno ${saldoText}`}
        pending={pending}
        submitLabel={entry ? "Sačuvaj izmjene" : "Proknjiži poravnanje"}
        onCancel={onDone}
      >
        <ActionError state={state} />
        <input type="hidden" name="partnerId" value={partner.id} />
        <input type="hidden" name="kind" value="poravnanje" />
        {entry && <input type="hidden" name="id" value={entry.id} />}
        {!entry && (
          <fieldset>
            <legend className="mb-1.5 block text-[13px] font-medium text-slate-700">Šta se poravnava</legend>
            <div className="flex flex-col gap-2">
              <Choice
                name="mode"
                value="all"
                checked={mode === "all"}
                disabled={saldo === 0}
                onChange={() => setMode("all")}
                label={
                  saldo === 0 ? (
                    "Izmiri cijeli saldo (saldo je već 0)"
                  ) : (
                    <span>
                      Izmiri cijeli saldo <span className="tnum text-slate-500">({formatSigned(-saldo)} BAM, saldo postaje 0)</span>
                    </span>
                  )
                }
              />
              <Choice name="mode" value="custom" checked={mode === "custom"} onChange={() => setMode("custom")} label="Drugi iznos" />
            </div>
          </fieldset>
        )}
        {mode === "custom" && (
          <>
            <fieldset>
              <legend className="mb-1.5 block text-[13px] font-medium text-slate-700">Smjer</legend>
              <div className="flex flex-col gap-2">
                <Choice
                  name="direction"
                  value="plus"
                  checked={direction === "plus"}
                  onChange={() => setDirection("plus")}
                  label="U korist partnera (+)"
                />
                <Choice
                  name="direction"
                  value="minus"
                  checked={direction === "minus"}
                  onChange={() => setDirection("minus")}
                  label="Na teret partnera (−)"
                />
              </div>
              <FieldError message={fe.direction} />
              {!fe.direction && (
                <p className="mt-1.5 text-xs text-slate-500">U korist partnera: npr. oprošten mu je dug. Na teret: npr. odrekao se dijela što mu firma duguje.</p>
              )}
            </fieldset>
            <Field label="Iznos (BAM)" htmlFor="entry-amount" error={fe.amount}>
              <Input
                id="entry-amount"
                name="amount"
                inputMode="decimal"
                autoFocus
                data-autofocus
                onFocus={(ev) => ev.currentTarget.select()}
                autoComplete="off"
                defaultValue={entry ? formatMoney(Math.abs(entry.amountMinor)) : ""}
                placeholder="npr. 1500,00"
                aria-invalid={fe.amount ? true : undefined}
                className="tnum"
              />
            </Field>
          </>
        )}
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Datum" htmlFor="entry-date" error={fe.date}>
            <Input
              id="entry-date"
              name="date"
              type="date"
              defaultValue={entry?.date ?? today()}
              aria-invalid={fe.date ? true : undefined}
              className="tnum"
            />
          </Field>
        </div>
        <Field label="Razlog" htmlFor="entry-note" error={fe.note} hint="Npr. otac oprostio dug.">
          <Textarea
            id="entry-note"
            name="note"
            rows={2}
            defaultValue={entry?.note}
            {...(mode === "all" && !entry && { autoFocus: true, "data-autofocus": true })}
            aria-invalid={fe.note ? true : undefined}
          />
        </Field>
      </DialogFrame>
    </form>
  );
}
