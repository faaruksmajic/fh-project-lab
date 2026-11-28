"use client";

import { useActionState, useState } from "react";
import type { ActionState } from "@/app/actionState";
import { saveContractAction, savePersonAction } from "@/app/ugovori/actions";
import { CONTRACT_KINDS, formatBytes, type Contract, type ContractPerson } from "@/domain/contracts";
import { ActionError } from "../ActionError";
import { DialogFrame, useOnSuccess } from "../partners/PartnerForms";
import { Choice, Field, Input, Select, Textarea } from "../ui/Field";

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export { formatBytes };

export function PersonForm({ person, onDone }: { person?: ContractPerson; onDone: () => void }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(savePersonAction, {});
  useOnSuccess(state, onDone);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="flex max-h-[inherit] flex-col">
      <DialogFrame
        title={person ? `Uredi: ${person.name}` : "Nova osoba"}
        description={person ? undefined : "Osoba kojoj se dodjeljuju ugovori."}
        pending={pending}
        submitLabel={person ? "Sačuvaj" : "Dodaj osobu"}
        onCancel={onDone}
      >
        <ActionError state={state} />
        {person && <input type="hidden" name="id" value={person.id} />}
        <Field label="Ime i prezime" htmlFor="person-name" error={fe.name}>
          <Input
            id="person-name"
            name="name"
            defaultValue={person?.name}
            autoFocus
            data-autofocus
            autoComplete="off"
            aria-invalid={fe.name ? true : undefined}
          />
        </Field>
        <Field label="Uloga" htmlFor="person-role" error={fe.role} hint="Npr. saradnik, direktor, programer.">
          <Input id="person-role" name="role" defaultValue={person?.role} autoComplete="off" />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="E-mail" htmlFor="person-email" error={fe.email}>
            <Input id="person-email" name="email" type="email" defaultValue={person?.email} autoComplete="off" aria-invalid={fe.email ? true : undefined} />
          </Field>
          <Field label="Telefon" htmlFor="person-phone" error={fe.phone}>
            <Input id="person-phone" name="phone" type="tel" defaultValue={person?.phone} autoComplete="off" />
          </Field>
        </div>
      </DialogFrame>
    </form>
  );
}

export function ContractForm({
  contract,
  people,
  personId,
  onDone,
}: {
  contract?: Contract;
  people: ContractPerson[];
  /** Preselected person for a new contract. */
  personId?: string;
  onDone: () => void;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(saveContractAction, {});
  const [removeFile, setRemoveFile] = useState(false);
  useOnSuccess(state, onDone);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="flex max-h-[inherit] flex-col">
      <DialogFrame
        title={contract ? "Uredi ugovor" : "Novi ugovor"}
        description={contract?.title}
        pending={pending}
        submitLabel={contract ? "Sačuvaj izmjene" : "Dodaj ugovor"}
        onCancel={onDone}
      >
        <ActionError state={state} />
        {contract && <input type="hidden" name="id" value={contract.id} />}
        <Field label="Naziv ugovora" htmlFor="contract-title" error={fe.title}>
          <Input
            id="contract-title"
            name="title"
            defaultValue={contract?.title}
            autoFocus
            data-autofocus
            autoComplete="off"
            placeholder="npr. Ugovor o djelu – izrada web stranice"
            aria-invalid={fe.title ? true : undefined}
          />
        </Field>
        <Field label="Dodijeljen osobi" htmlFor="contract-person" error={fe.personId}>
          <Select
            id="contract-person"
            name="personId"
            defaultValue={contract?.personId ?? personId ?? ""}
            aria-invalid={fe.personId ? true : undefined}
          >
            <option value="" disabled>
              Odaberite osobu…
            </option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.role ? ` · ${p.role}` : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Vrsta" htmlFor="contract-kind" error={fe.kind}>
          <Input id="contract-kind" name="kind" list="contract-kinds" defaultValue={contract?.kind} autoComplete="off" placeholder="Odaberite ili upišite" />
          <datalist id="contract-kinds">
            {CONTRACT_KINDS.map((k) => (
              <option key={k} value={k} />
            ))}
          </datalist>
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Početak" htmlFor="contract-start" error={fe.startDate}>
            <Input
              id="contract-start"
              name="startDate"
              type="date"
              defaultValue={contract?.startDate ?? today()}
              aria-invalid={fe.startDate ? true : undefined}
              className="tnum"
            />
          </Field>
          <Field label="Kraj" htmlFor="contract-end" error={fe.endDate} hint="Prazno: na neodređeno.">
            <Input
              id="contract-end"
              name="endDate"
              type="date"
              defaultValue={contract?.endDate}
              aria-invalid={fe.endDate ? true : undefined}
              className="tnum"
            />
          </Field>
        </div>
        <Field
          label={contract?.file ? "Zamijeni fajl" : "Fajl ugovora"}
          htmlFor="contract-file"
          error={fe.file}
          hint="PDF, JPG ili PNG, do 4 MB."
        >
          {contract?.file && (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <span className={removeFile ? "text-slate-400 line-through" : "text-slate-700"}>
                {contract.file.name} <span className="text-slate-400">· {formatBytes(contract.file.size)}</span>
              </span>
              <Choice type="checkbox" name="removeFile" value="1" checked={removeFile} onChange={(e) => setRemoveFile(e.target.checked)} label="Ukloni" />
            </div>
          )}
          <input
            id="contract-file"
            name="file"
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            aria-invalid={fe.file ? true : undefined}
            className="block w-full text-sm text-slate-600 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-slate-800 hover:file:bg-slate-200"
          />
        </Field>
        <Field label="Napomena" htmlFor="contract-note" error={fe.note}>
          <Textarea id="contract-note" name="note" rows={2} defaultValue={contract?.note} />
        </Field>
      </DialogFrame>
    </form>
  );
}
