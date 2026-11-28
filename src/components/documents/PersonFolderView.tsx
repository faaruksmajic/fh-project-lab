"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import type { ActionState } from "@/app/actionState";
import { deleteDocumentAction, saveDocumentAction, saveLinksAction } from "@/app/dokumenti/actions";
import { CONTRACT_STATUS_LABEL, contractFileUrl, type ContractStatus } from "@/domain/contracts";
import { DOCUMENT_CATEGORIES, documentFileUrl, type PersonDocument } from "@/domain/documents";
import { formatMoney } from "@/domain/money";
import { formatHours, monthLabel, timesheetExportUrl, type MonthTotals } from "@/domain/timesheet";
import { initials } from "@/domain/users";
import { pdfUrl } from "@/store/types";
import type { FolderContract, PersonFolder } from "@/services/documents";
import { ActionError } from "../ActionError";
import { ConfirmButton } from "../ConfirmButton";
import { formatBytes } from "../contracts/ContractForms";
import { formatDate } from "../InvoiceTable";
import { DialogFrame, Modal, useOnSuccess } from "../partners/PartnerForms";
import { Badge, PaymentBadge, StateBadge, type BadgeTone } from "../ui/Badge";
import { Button, buttonClasses } from "../ui/Button";
import { cn } from "../ui/cn";
import { EmptyState } from "../ui/EmptyState";
import { Field, Input, Select, Textarea } from "../ui/Field";
import { PageHeader } from "../ui/PageHeader";
import { StatTile } from "../ui/StatTile";
import { Table, TableContainer, TBody, Td, Th, THead } from "../ui/Table";

type Tab = "dokumenti" | "ugovori" | "sihterice" | "fakture";

type Dialog = { type: "document"; document?: PersonDocument } | { type: "preview"; document: PersonDocument } | { type: "links" } | null;

const ACCEPT = ".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,application/pdf,image/jpeg,image/png";
const PREVIEWABLE = ["application/pdf", "image/jpeg", "image/png"];

const amountText = (t: MonthTotals) => {
  const amounts = Object.entries(t.amounts) as [string, number][];
  return amounts.length ? amounts.map(([c, m]) => `${formatMoney(m)} ${c}`).join(" + ") : "–";
};

function DocumentForm({ personId, document, onDone }: { personId: string; document?: PersonDocument; onDone: () => void }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(saveDocumentAction, {});
  useOnSuccess(state, onDone);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="flex max-h-[inherit] flex-col">
      <DialogFrame title={document ? "Uredi dokument" : "Novi dokument"} description={document?.title} pending={pending} submitLabel={document ? "Sačuvaj izmjene" : "Dodaj dokument"} onCancel={onDone}>
        <ActionError state={state} />
        <input type="hidden" name="personId" value={personId} />
        {document && <input type="hidden" name="id" value={document.id} />}
        <Field label={document ? "Zamijeni fajl" : "Fajl"} htmlFor="doc-file" error={fe.file} hint="PDF, JPG, PNG, Word ili Excel, do 4 MB.">
          {document && (
            <p className="mb-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
              {document.file.name} <span className="text-slate-400">· {formatBytes(document.file.size)}</span>
            </p>
          )}
          <input
            id="doc-file"
            name="file"
            type="file"
            accept={ACCEPT}
            aria-invalid={fe.file ? true : undefined}
            onChange={(e) => {
              // Name the document after the file when no name was typed yet.
              const title = e.currentTarget.form?.elements.namedItem("title") as HTMLInputElement | null;
              const name = e.currentTarget.files?.[0]?.name;
              if (title && !title.value && name) title.value = name.replace(/\.[^.]+$/, "");
            }}
            className="block w-full text-sm text-slate-600 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-slate-800 hover:file:bg-slate-200"
          />
        </Field>
        <Field label="Naziv" htmlFor="doc-title" error={fe.title}>
          <Input id="doc-title" name="title" defaultValue={document?.title} autoFocus data-autofocus autoComplete="off" placeholder="npr. Lična karta" aria-invalid={fe.title ? true : undefined} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Kategorija" htmlFor="doc-category" error={fe.category}>
            <Input id="doc-category" name="category" list="doc-categories" defaultValue={document?.category} autoComplete="off" placeholder="Odaberite ili upišite" />
            <datalist id="doc-categories">
              {DOCUMENT_CATEGORIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
          <Field label="Datum dokumenta" htmlFor="doc-date" error={fe.date} hint="Neobavezno.">
            <Input id="doc-date" name="date" type="date" defaultValue={document?.date} className="tnum" />
          </Field>
        </div>
        <Field label="Napomena" htmlFor="doc-note" error={fe.note}>
          <Textarea id="doc-note" name="note" rows={2} defaultValue={document?.note} />
        </Field>
      </DialogFrame>
    </form>
  );
}

function LinksForm({ folder, onDone }: { folder: PersonFolder; onDone: () => void }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(saveLinksAction, {});
  useOnSuccess(state, onDone);
  const options = folder.linkOptions!;
  const { person } = folder;
  const current = (stored: string | null | undefined, matched?: string) => (stored === null ? "" : stored === undefined ? "auto" : (matched ?? stored));
  const autoLabel = (matched: string | undefined, list: { id: string; name: string }[]) =>
    `Automatski po imenu${matched ? ` (${list.find((o) => o.id === matched)?.name})` : " (nema podudaranja)"}`;
  return (
    <form action={formAction} className="flex max-h-[inherit] flex-col">
      <DialogFrame title="Povezivanje" description={`Odakle se ${person.name} vuku sihterice i fakture.`} pending={pending} submitLabel="Sačuvaj" onCancel={onDone}>
        <ActionError state={state} />
        <input type="hidden" name="personId" value={person.id} />
        <Field label="Korisnik (sihterice)" htmlFor="link-user" error={state.fieldErrors?.userId}>
          <Select id="link-user" name="userId" defaultValue={current(person.userId, options.userId)}>
            <option value="auto">{autoLabel(person.userId === undefined ? options.userId : undefined, options.users)}</option>
            <option value="">Nije povezano</option>
            {options.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Partner u Obračunu (fakture)" htmlFor="link-partner" error={state.fieldErrors?.partnerId}>
          <Select id="link-partner" name="partnerId" defaultValue={current(person.partnerId, options.partnerId)}>
            <option value="auto">{autoLabel(person.partnerId === undefined ? options.partnerId : undefined, options.partners)}</option>
            <option value="">Nije povezano</option>
            {options.partners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
      </DialogFrame>
    </form>
  );
}

function Preview({ document, onEdit, onClose }: { document: PersonDocument; onEdit: () => void; onClose: () => void }) {
  const url = documentFileUrl(document.id);
  return (
    <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
      <div className="border-b border-slate-200 px-6 py-4">
        <h2 id="partner-dialog-title" className="truncate text-base font-semibold text-slate-900">
          {document.title}
        </h2>
        <p className="mt-0.5 truncate text-sm text-slate-500">
          {[document.category, document.date && formatDate(document.date), `${document.file.name} (${formatBytes(document.file.size)})`].filter(Boolean).join(" · ")}
        </p>
      </div>
      <div className="min-h-0 flex-1 bg-slate-100">
        {document.file.type === "application/pdf" ? (
          <iframe src={url} title={`Pregled: ${document.title}`} className="h-[70dvh] w-full border-0 bg-white" />
        ) : (
          <div className="flex h-[70dvh] items-start justify-center overflow-auto p-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private, session-checked file, not a static asset */}
            <img src={url} alt={document.title} className="max-w-full rounded bg-white shadow-card" />
          </div>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3">
        <Button variant="ghost" onClick={onEdit}>
          Uredi podatke
        </Button>
        <a href={`${url}?preuzmi=1`} className={buttonClasses("secondary", "md")}>
          Preuzmi
        </a>
        <Button variant="primary" onClick={onClose}>
          Zatvori
        </Button>
      </div>
    </div>
  );
}

const STATUS_TONE: Record<ContractStatus, BadgeTone> = { aktivan: "success", istekao: "neutral", buduci: "brand" };

function Tabs({ tab, items, onChange }: { tab: Tab; items: { key: Tab; label: string; count: number }[]; onChange: (t: Tab) => void }) {
  return (
    <div role="tablist" aria-label="Sadržaj foldera" className="flex gap-1 overflow-x-auto border-b border-slate-200">
      {items.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={t.key === tab}
          onClick={() => onChange(t.key)}
          className={cn(
            "-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
            t.key === tab ? "border-brand-700 text-brand-800" : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800",
          )}
        >
          {t.label}
          <span className="ml-1.5 text-xs font-normal text-slate-400">{t.count}</span>
        </button>
      ))}
    </div>
  );
}

function DocumentsTab({
  documents,
  onAdd,
  onEdit,
  onPreview,
  onResult,
}: {
  documents: PersonDocument[];
  onAdd: () => void;
  onEdit: (d: PersonDocument) => void;
  onPreview: (d: PersonDocument) => void;
  onResult: (s: ActionState) => void;
}) {
  const [category, setCategory] = useState("");
  const categories = [...new Set(documents.map((d) => d.category ?? "Bez kategorije"))].sort((a, b) => a.localeCompare(b, "bs"));
  const visible = category ? documents.filter((d) => (d.category ?? "Bez kategorije") === category) : documents;
  if (documents.length === 0) {
    return (
      <EmptyState
        compact
        as="p"
        title="Folder je prazan"
        description="Priložite ličnu kartu, diplome, dokumentaciju, skenirane fakture ili bilo šta drugo što pripada ovoj osobi."
        action={
          <Button variant="primary" size="sm" onClick={onAdd}>
            Dodaj dokument
          </Button>
        }
      />
    );
  }
  return (
    <>
      {categories.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Kategorija">
          {["", ...categories].map((c) => (
            <button
              key={c || "sve"}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                category === c ? "bg-slate-900 text-white" : "bg-black/[0.05] text-slate-600 hover:bg-black/[0.08]",
              )}
            >
              {c || "Sve"}
            </button>
          ))}
        </div>
      )}
      <TableContainer>
        <Table stacked>
          <THead>
            <tr>
              <Th className="pl-5">Dokument</Th>
              <Th>Kategorija</Th>
              <Th>Datum</Th>
              <Th className="pr-5">
                <span className="sr-only">Radnje</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {visible.map((d) => (
              <tr key={d.id} className="align-top md:[&>td:first-child]:pl-5 md:[&>td:last-child]:pr-5">
                <Td className="max-md:order-1 max-md:w-full">
                  <button type="button" onClick={() => (PREVIEWABLE.includes(d.file.type) ? onPreview(d) : onEdit(d))} className="text-left font-medium text-slate-900 underline-offset-2 hover:underline">
                    {d.title}
                  </button>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {d.file.name} · {formatBytes(d.file.size)}
                  </span>
                  {d.note && <span className="mt-0.5 block text-xs text-slate-500">{d.note}</span>}
                </Td>
                <Td className="max-md:order-2">{d.category ? <Badge>{d.category}</Badge> : <span className="text-slate-300">–</span>}</Td>
                <Td className="tnum whitespace-nowrap text-slate-600 max-md:order-3 max-md:text-xs">{formatDate(d.date ?? d.createdAt.slice(0, 10))}</Td>
                <Td className="whitespace-nowrap text-right max-md:order-4 max-md:ml-auto">
                  <div className="inline-flex items-center gap-1">
                    {PREVIEWABLE.includes(d.file.type) && (
                      <Button size="sm" variant="ghost" onClick={() => onPreview(d)}>
                        Pregled
                      </Button>
                    )}
                    <a href={`${documentFileUrl(d.id)}?preuzmi=1`} className={buttonClasses("ghost", "sm")}>
                      Preuzmi
                    </a>
                    <Button size="sm" variant="ghost" onClick={() => onEdit(d)}>
                      Uredi
                    </Button>
                    <ConfirmButton
                      label="Obriši"
                      size="sm"
                      variant="ghost"
                      tone="danger"
                      title="Obrisati dokument?"
                      message={`„${d.title}“ se briše zajedno s fajlom. Ovo se ne može poništiti.`}
                      confirmLabel="Obriši dokument"
                      onConfirm={() => deleteDocumentAction(d.id)}
                      onResult={onResult}
                    />
                  </div>
                </Td>
              </tr>
            ))}
          </TBody>
        </Table>
      </TableContainer>
    </>
  );
}

function ContractsTab({ contracts, personId, canOpen }: { contracts: FolderContract[]; personId: string; canOpen: boolean }) {
  const href = `/ugovori?osoba=${encodeURIComponent(personId)}`;
  if (contracts.length === 0) {
    return <EmptyState compact as="p" title="Nema ugovora" description="Ugovori se dodaju u sekciji Ugovori." action={canOpen ? <Link href={href} className={buttonClasses("secondary", "sm")}>Otvori Ugovore</Link> : undefined} />;
  }
  return (
    <>
      <TableContainer>
        <Table stacked>
          <THead>
            <tr>
              <Th className="pl-5">Ugovor</Th>
              <Th>Period</Th>
              <Th>Status</Th>
              <Th className="pr-5">
                <span className="sr-only">Fajl</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {contracts.map((c) => (
              <tr key={c.id} className="align-top md:[&>td:first-child]:pl-5 md:[&>td:last-child]:pr-5">
                <Td className="max-md:order-1 max-md:w-full">
                  <span className="font-medium text-slate-900">{c.title}</span>
                  {c.kind && <span className="mt-0.5 block text-xs text-slate-500">{c.kind}</span>}
                </Td>
                <Td className="tnum whitespace-nowrap text-slate-600 max-md:order-2 max-md:text-xs">
                  {formatDate(c.startDate)} – {c.endDate ? formatDate(c.endDate) : "neodređeno"}
                </Td>
                <Td className="max-md:order-3">
                  <Badge tone={STATUS_TONE[c.status]} dot>
                    {CONTRACT_STATUS_LABEL[c.status]}
                  </Badge>
                </Td>
                <Td className="whitespace-nowrap text-right max-md:order-4 max-md:ml-auto">
                  {c.file ? (
                    <a href={contractFileUrl(c.id)} target="_blank" rel="noopener" className={buttonClasses("ghost", "sm")}>
                      Otvori fajl
                    </a>
                  ) : (
                    <span className="text-xs text-slate-400">Bez fajla</span>
                  )}
                </Td>
              </tr>
            ))}
          </TBody>
        </Table>
      </TableContainer>
      {canOpen && (
        <p className="text-sm">
          <Link href={href} className="text-brand-700 underline-offset-2 hover:underline">
            Uredi ugovore u sekciji Ugovori →
          </Link>
        </p>
      )}
    </>
  );
}

function TimesheetTab({ folder }: { folder: PersonFolder }) {
  const ts = folder.timesheet;
  if (!ts) {
    return (
      <EmptyState
        compact
        as="p"
        title="Sihterice nisu povezane"
        description={folder.linkOptions ? "Povežite osobu s korisnikom čije sihterice su njene (dugme Povezivanje gore)." : "Osoba nije povezana s korisnikom čije sihterice vidite."}
      />
    );
  }
  if (ts.months.length === 0) return <EmptyState compact as="p" title={`${ts.user.name} još nema upisanih sati`} />;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          Sihterice korisnika <span className="font-medium text-slate-900">{ts.user.name}</span>
        </p>
        <a href={timesheetExportUrl(ts.user.id)} className={buttonClasses("secondary", "sm")}>
          Excel, svi mjeseci
        </a>
      </div>
      <TableContainer>
        <Table>
          <THead>
            <tr>
              <Th className="pl-5">Mjesec</Th>
              <Th numeric>Dana</Th>
              <Th numeric>Sati</Th>
              <Th numeric>Iznos</Th>
              <Th className="pr-5">
                <span className="sr-only">Radnje</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {ts.months.map((m) => (
              <tr key={m.month}>
                <Td className="pl-5 font-medium text-slate-900">
                  <Link href={`/timesheet?korisnik=${encodeURIComponent(ts.user.id)}&mjesec=${m.month}`} className="underline-offset-2 hover:underline">
                    {monthLabel(m.month)}
                  </Link>
                </Td>
                <Td numeric>{m.days}</Td>
                <Td numeric>{formatHours(m.hours)}</Td>
                <Td numeric>{amountText(m)}</Td>
                <Td className="whitespace-nowrap pr-5 text-right">
                  <a href={timesheetExportUrl(ts.user.id, m.month)} className={buttonClasses("ghost", "sm")}>
                    Excel
                  </a>
                </Td>
              </tr>
            ))}
            <tr className="bg-slate-50 font-semibold text-slate-900">
              <Td className="pl-5">Ukupno</Td>
              <Td numeric>{ts.months.reduce((n, m) => n + m.days, 0)}</Td>
              <Td numeric>{formatHours(ts.total.hours)}</Td>
              <Td numeric>{amountText(ts.total)}</Td>
              <Td />
            </tr>
          </TBody>
        </Table>
      </TableContainer>
    </>
  );
}

function InvoicesTab({ folder }: { folder: PersonFolder }) {
  const p = folder.partner;
  if (!p) {
    return (
      <EmptyState
        compact
        as="p"
        title="Fakture nisu povezane"
        description={folder.linkOptions ? "Povežite osobu s partnerom iz Obračuna; ovdje se pojavljuju fakture dodijeljene tom partneru." : "Osoba nije povezana s partnerom iz Obračuna."}
      />
    );
  }
  if (p.invoices.length === 0) {
    return <EmptyState compact as="p" title={`Partneru ${p.name} nije dodijeljena nijedna faktura`} description="Fakturu dodijelite partneru na samoj fakturi." />;
  }
  const total = p.invoices.filter((i) => i.state !== "Stornirana").reduce((s, i) => s + i.amountBamMinor, 0);
  return (
    <>
      <p className="text-sm text-slate-600">
        Fakture dodijeljene partneru <span className="font-medium text-slate-900">{p.name}</span> · ukupno <span className="tnum font-medium text-slate-900">{formatMoney(total)} BAM</span>
      </p>
      <TableContainer>
        <Table stacked>
          <THead>
            <tr>
              <Th className="pl-5">Broj</Th>
              <Th>Klijent</Th>
              <Th>Datum</Th>
              <Th numeric>Iznos BAM</Th>
              <Th>Status</Th>
              <Th className="pr-5">
                <span className="sr-only">PDF</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {p.invoices.map((i) => (
              <tr key={i.id} className="align-top md:[&>td:first-child]:pl-5 md:[&>td:last-child]:pr-5">
                <Td className="tnum font-medium max-md:order-1">
                  <Link href={`/fakture/${encodeURIComponent(i.id)}`} className="text-brand-700 underline-offset-2 hover:underline">
                    {i.number}
                  </Link>
                </Td>
                <Td className="max-md:order-2 max-md:w-full">{i.client.name}</Td>
                <Td className="tnum whitespace-nowrap text-slate-600 max-md:order-3 max-md:text-xs">{formatDate(i.date)}</Td>
                <Td numeric className="max-md:order-4">
                  {formatMoney(i.amountBamMinor)}
                </Td>
                <Td className="max-md:order-5">
                  <span className="inline-flex gap-1">
                    <StateBadge state={i.state} />
                    <PaymentBadge status={i.paymentStatus} />
                  </span>
                </Td>
                <Td className="whitespace-nowrap text-right max-md:order-6 max-md:ml-auto">
                  {i.pdfFileId && (
                    <a href={pdfUrl(i.id)} target="_blank" rel="noopener" className={buttonClasses("ghost", "sm")}>
                      PDF
                    </a>
                  )}
                </Td>
              </tr>
            ))}
          </TBody>
        </Table>
      </TableContainer>
    </>
  );
}

const isTab = (v: unknown): v is Tab => v === "dokumenti" || v === "ugovori" || v === "sihterice" || v === "fakture";

export function PersonFolderView({ folder, tab: initialTab, canOpenContracts }: { folder: PersonFolder; tab?: string; canOpenContracts: boolean }) {
  const { person } = folder;
  const [tab, setTab] = useState<Tab>(isTab(initialTab) ? initialTab : "dokumenti");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [result, setResult] = useState<ActionState>({});
  const close = () => setDialog(null);

  const items: { key: Tab; label: string; count: number }[] = [
    { key: "dokumenti", label: "Dokumenti", count: folder.documents.length },
    ...(folder.contracts ? [{ key: "ugovori" as const, label: "Ugovori", count: folder.contracts.length }] : []),
    { key: "sihterice", label: "Sihterice", count: folder.timesheet?.months.length ?? 0 },
    { key: "fakture", label: "Fakture", count: folder.partner?.invoices.length ?? 0 },
  ];
  const activeContracts = folder.contracts?.filter((c) => c.status === "aktivan").length ?? 0;

  return (
    <>
      <PageHeader
        crumbs={[{ href: "/dokumenti", label: "Dokumenti" }]}
        eyebrow="Folder osobe"
        title={
          <span className="flex items-center gap-3">
            <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-50 text-base font-semibold text-brand-800">{initials(person.name)}</span>
            {person.name}
          </span>
        }
        crumbLabel={person.name}
        description={[person.role, person.email, person.phone].filter(Boolean).join(" · ") || undefined}
        actions={
          <>
            {folder.linkOptions && <Button onClick={() => setDialog({ type: "links" })}>Povezivanje</Button>}
            <Button
              variant="primary"
              onClick={() => {
                setTab("dokumenti");
                setDialog({ type: "document" });
              }}
            >
              Dodaj dokument
            </Button>
          </>
        }
      />
      <ActionError state={result} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Dokumenti" value={folder.documents.length} />
        {folder.contracts && <StatTile label="Ugovori" value={folder.contracts.length} note={activeContracts ? `${activeContracts} aktivn${activeContracts === 1 ? "i" : "ih"}` : undefined} />}
        <StatTile
          label="Sati ukupno"
          value={folder.timesheet ? formatHours(folder.timesheet.total.hours) : "–"}
          note={folder.timesheet ? amountText(folder.timesheet.total) : "Nije povezano"}
        />
        <StatTile
          label="Fakture"
          value={folder.partner ? folder.partner.invoices.length : "–"}
          note={folder.partner ? `Partner: ${folder.partner.name}` : "Nije povezano"}
        />
      </div>

      <Tabs tab={tab} items={items} onChange={setTab} />

      {tab === "dokumenti" && (
        <DocumentsTab
          documents={folder.documents}
          onAdd={() => setDialog({ type: "document" })}
          onEdit={(d) => setDialog({ type: "document", document: d })}
          onPreview={(d) => setDialog({ type: "preview", document: d })}
          onResult={setResult}
        />
      )}
      {tab === "ugovori" && folder.contracts && <ContractsTab contracts={folder.contracts} personId={person.id} canOpen={canOpenContracts} />}
      {tab === "sihterice" && <TimesheetTab folder={folder} />}
      {tab === "fakture" && <InvoicesTab folder={folder} />}

      <Modal open={dialog !== null} onClose={close} wide={dialog?.type === "preview"}>
        {dialog?.type === "document" && <DocumentForm key={dialog.document?.id ?? "new"} personId={person.id} document={dialog.document} onDone={close} />}
        {dialog?.type === "preview" && <Preview document={dialog.document} onEdit={() => setDialog({ type: "document", document: dialog.document })} onClose={close} />}
        {dialog?.type === "links" && <LinksForm folder={folder} onDone={close} />}
      </Modal>
    </>
  );
}
