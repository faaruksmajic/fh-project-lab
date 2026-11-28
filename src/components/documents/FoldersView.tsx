"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import type { ActionState } from "@/app/actionState";
import { addFolderPersonAction } from "@/app/dokumenti/actions";
import { dokumenataLabel, personFolderHref } from "@/domain/documents";
import { ugovoraLabel } from "@/domain/contracts";
import type { FolderRow } from "@/services/documents";
import { ActionError } from "../ActionError";
import { formatDate } from "../InvoiceTable";
import { DialogFrame, Modal, useOnSuccess } from "../partners/PartnerForms";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { Field, Input } from "../ui/Field";
import { PageHeader } from "../ui/PageHeader";
import { initials } from "@/domain/users";

function NewPersonForm({ onDone }: { onDone: () => void }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(addFolderPersonAction, {});
  useOnSuccess(state, onDone);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="flex max-h-[inherit] flex-col">
      <DialogFrame title="Nova osoba" description="Dobija svoj folder s dokumentima; ista osoba je i na spisku u Ugovorima." pending={pending} submitLabel="Dodaj osobu" onCancel={onDone}>
        <ActionError state={state} />
        <Field label="Ime i prezime" htmlFor="folder-name" error={fe.name}>
          <Input id="folder-name" name="name" autoFocus data-autofocus autoComplete="off" aria-invalid={fe.name ? true : undefined} />
        </Field>
        <Field label="Uloga" htmlFor="folder-role" error={fe.role} hint="Npr. saradnik, direktor, programer.">
          <Input id="folder-role" name="role" autoComplete="off" />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="E-mail" htmlFor="folder-email" error={fe.email}>
            <Input id="folder-email" name="email" type="email" autoComplete="off" aria-invalid={fe.email ? true : undefined} />
          </Field>
          <Field label="Telefon" htmlFor="folder-phone" error={fe.phone}>
            <Input id="folder-phone" name="phone" type="tel" autoComplete="off" />
          </Field>
        </div>
      </DialogFrame>
    </form>
  );
}

const FolderIcon = () => (
  <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M2.5 5.5a1 1 0 0 1 1-1h4l1.5 2h7.5a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1z" strokeLinejoin="round" />
  </svg>
);

export function FoldersView({ folders }: { folders: FolderRow[] }) {
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const router = useRouter();
  const q = query.trim().toLocaleLowerCase("bs");
  const visible = q ? folders.filter((f) => f.name.toLocaleLowerCase("bs").includes(q) || f.role?.toLocaleLowerCase("bs").includes(q)) : folders;

  return (
    <>
      <PageHeader
        title="Dokumenti"
        description="Folder za svaku osobu: njeni dokumenti, ugovori, sihterice i fakture na jednom mjestu."
        actions={
          <Button variant="primary" onClick={() => setAdding(true)}>
            Nova osoba
          </Button>
        }
      />
      {folders.length === 0 ? (
        <EmptyState
          compact
          title="Još nema osoba"
          description="Dodajte osobu i u njen folder priložite dokumente."
          action={
            <Button variant="primary" size="sm" onClick={() => setAdding(true)}>
              Nova osoba
            </Button>
          }
        />
      ) : (
        <>
          {folders.length > 6 && (
            <div className="sm:w-72">
              <Input type="search" placeholder="Traži osobu…" aria-label="Traži osobu" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          )}
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((f) => (
              <li key={f.id}>
                <Link
                  href={personFolderHref(f.id)}
                  onMouseEnter={() => router.prefetch(personFolderHref(f.id))}
                  className="flex h-full items-start gap-3.5 rounded-2xl bg-white p-4 shadow-card transition hover:-translate-y-px hover:shadow-md focus-visible:outline-2 focus-visible:outline-brand-600"
                >
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-semibold text-brand-800">{initials(f.name)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-slate-900">{f.name}</span>
                    {f.role && <span className="block truncate text-xs text-slate-500">{f.role}</span>}
                    <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <FolderIcon />
                        {dokumenataLabel(f.documents)}
                      </span>
                      {f.contracts !== undefined && <span>{ugovoraLabel(f.contracts)}</span>}
                    </span>
                    {f.lastDate && <span className="mt-1 block text-xs text-slate-400">Zadnji dokument {formatDate(f.lastDate)}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {visible.length === 0 && <EmptyState compact as="p" title="Nijedna osoba ne odgovara pretrazi" />}
        </>
      )}
      <Modal open={adding} onClose={() => setAdding(false)}>
        {adding && <NewPersonForm onDone={() => setAdding(false)} />}
      </Modal>
    </>
  );
}
