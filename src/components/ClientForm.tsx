"use client";

import { useActionState, useState } from "react";
import type { ActionState } from "@/app/actionState";
import { saveClientAction } from "@/app/klijenti/actions";
import type { Client } from "@/domain/types";
import { ActionError } from "./ActionError";
import { Button } from "./ui/Button";
import { Choice, Field, FieldError, Input, Select, Textarea } from "./ui/Field";

type Values = Omit<Client, "id" | "paymentTermDays"> & { paymentTermDays: string };

const empty: Values = {
  name: "",
  address: "",
  idNumber: "",
  vatNumber: "",
  kind: "domaca",
  currency: "BAM",
  paymentTermDays: "7",
  language: "bs",
};

function fromClient(client: Client): Values {
  return {
    ...client,
    idNumber: client.idNumber ?? "",
    vatNumber: client.vatNumber ?? "",
    paymentTermDays: String(client.paymentTermDays),
  };
}

/** The client's fields; shown in the dialog on the clients page. Saving reloads the page, which closes it. */
export function ClientForm({ client, onCancel }: { client?: Client; onCancel: () => void }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(saveClientAction, {});
  const [values, setValues] = useState<Values>(client ? fromClient(client) : empty);
  const set = <K extends keyof Values>(key: K, value: Values[K]) => setValues((v) => ({ ...v, [key]: value }));
  const fieldError = (name: string) => state.fieldErrors?.[name];
  const invalid = (name: string) => (fieldError(name) ? true : undefined);

  const setKind = (kind: Client["kind"]) =>
    setValues((v) => ({
      ...v,
      kind,
      language: kind === "domaca" ? "bs" : "en",
      currency: kind === "domaca" ? "BAM" : v.currency === "BAM" ? "" : v.currency,
    }));

  return (
    <form key={client?.id ?? "new"} action={formAction} className="flex max-h-[inherit] flex-col">
      <div className="border-b border-slate-200 px-6 py-4">
        <h2 id="client-dialog-title" className="text-base font-semibold text-slate-900">
          {client ? `Uredi: ${client.name}` : "Novi klijent"}
        </h2>
        <p className="mt-0.5 text-sm text-slate-500">
          {client ? "Izmjene vrijede za nove fakture; postojeće ostaju kakve jesu." : "Sačuvani klijent se bira pri izradi fakture."}
        </p>
      </div>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <ActionError state={state} />
          {client && <input type="hidden" name="id" value={client.id} />}

          <Field label="Naziv" htmlFor="name" error={fieldError("name")}>
            <Input id="name" name="name" value={values.name} onChange={(e) => set("name", e.target.value)} aria-invalid={invalid("name")} autoComplete="organization" />
          </Field>
          <Field label="Adresa" htmlFor="address" error={fieldError("address")}>
            <Textarea id="address" name="address" rows={3} value={values.address} onChange={(e) => set("address", e.target.value)} aria-invalid={invalid("address")} />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="ID broj" htmlFor="idNumber">
              <Input id="idNumber" name="idNumber" value={values.idNumber} onChange={(e) => set("idNumber", e.target.value)} className="tnum" />
            </Field>
            <Field label="PDV broj" htmlFor="vatNumber">
              <Input id="vatNumber" name="vatNumber" value={values.vatNumber} onChange={(e) => set("vatNumber", e.target.value)} className="tnum" />
            </Field>
          </div>
          <fieldset>
            <legend className="mb-1.5 block text-[13px] font-medium text-slate-700">Vrsta fakture</legend>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <Choice name="kind" value="domaca" checked={values.kind === "domaca"} onChange={() => setKind("domaca")} label="Domaća" />
              <Choice name="kind" value="inostrana" checked={values.kind === "inostrana"} onChange={() => setKind("inostrana")} label="Inostrana" />
            </div>
            <FieldError message={fieldError("kind")} />
          </fieldset>
          <div className="grid gap-5 sm:grid-cols-3">
            <Field label="Valuta" htmlFor="currency" error={fieldError("currency")}>
              <Input
                id="currency"
                name="currency"
                maxLength={3}
                value={values.currency}
                onChange={(e) => set("currency", e.target.value.toUpperCase())}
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
                className="tnum"
              />
            </Field>
            <Field label="Jezik fakture" htmlFor="language" error={fieldError("language")}>
              <Select id="language" name="language" value={values.language} onChange={(e) => set("language", e.target.value as Client["language"])}>
                <option value="bs">bosanski</option>
                <option value="en">engleski</option>
              </Select>
            </Field>
          </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3">
        <Button variant="ghost" onClick={onCancel} disabled={pending}>
          Odustani
        </Button>
        <Button type="submit" variant="primary" pending={pending}>
          {pending ? "Spremam…" : client ? "Sačuvaj izmjene" : "Dodaj klijenta"}
        </Button>
      </div>
    </form>
  );
}
