"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ActionState } from "@/app/actionState";
import {
  deleteContractAction,
  deletePersonAction,
} from "@/app/ugovori/actions";
import {
  CONTRACT_STATUS_LABEL,
  contractFileUrl,
  ugovoraLabel,
  type Contract,
  type ContractPerson,
  type ContractStatus,
} from "@/domain/contracts";
import type {
  ContractRow,
  ContractsOverview,
  PersonRow,
} from "@/services/contracts";
import { ActionError } from "../ActionError";
import { ConfirmButton } from "../ConfirmButton";
import { formatDate } from "../InvoiceTable";
import { Modal } from "../partners/PartnerForms";
import { Badge, type BadgeTone } from "../ui/Badge";
import { Button, buttonClasses } from "../ui/Button";
import { cn } from "../ui/cn";
import { EmptyState } from "../ui/EmptyState";
import { Select } from "../ui/Field";
import { MenuItem, MoreMenu } from "../ui/Menu";
import { PageHeader } from "../ui/PageHeader";
import { Table, TableContainer, TBody, Td, Th, THead } from "../ui/Table";
import { ContractForm, formatBytes, PersonForm } from "./ContractForms";

export type ContractsTab = "ugovori" | "osobe";

type Dialog =
  | { type: "person"; person?: ContractPerson }
  | { type: "contract"; contract?: Contract; personId?: string }
  | { type: "preview"; contract: ContractRow }
  | null;

/** The attached document, shown in the page: PDFs in the browser's viewer, images as they are. */
function ContractPreview({
  contract,
  onEdit,
  onClose,
}: {
  contract: ContractRow;
  onEdit: () => void;
  onClose: () => void;
}) {
  const file = contract.file;
  const url = contractFileUrl(contract.id);
  return (
    <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
      <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
        <div className="min-w-0">
          <h2
            id="partner-dialog-title"
            className="truncate text-base font-semibold text-slate-900"
          >
            {contract.title}
          </h2>
          <p className="mt-0.5 truncate text-sm text-slate-500">
            {contract.person.name} · {period(contract)}
            {file && ` · ${file.name} (${formatBytes(file.size)})`}
          </p>
        </div>
        <StatusBadge status={contract.status} />
      </div>
      <div className="min-h-0 flex-1 bg-slate-100">
        {!file ? (
          <EmptyState
            compact
            as="p"
            title="Uz ovaj ugovor nije priložen fajl"
            description="Priložite skenirani ili potpisani ugovor u PDF, JPG ili PNG formatu."
            action={
              <Button variant="primary" size="sm" onClick={onEdit}>
                Priloži fajl
              </Button>
            }
          />
        ) : file.type === "application/pdf" ? (
          <iframe
            src={url}
            title={`Pregled: ${contract.title}`}
            className="h-[70dvh] w-full border-0 bg-white"
          />
        ) : (
          <div className="flex h-[70dvh] items-start justify-center overflow-auto p-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private, session-checked file, not a static asset */}
            <img
              src={url}
              alt={`Ugovor: ${contract.title}`}
              className="max-w-full rounded bg-white shadow-card"
            />
          </div>
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3">
        <Button variant="ghost" onClick={onEdit}>
          Uredi podatke
        </Button>
        {file && (
          <a
            href={url}
            target="_blank"
            rel="noopener"
            className={buttonClasses("secondary", "md")}
          >
            Otvori u novom tabu
          </a>
        )}
        <Button variant="primary" onClick={onClose}>
          Zatvori
        </Button>
      </div>
    </div>
  );
}

const PlusIcon = () => (
  <svg
    viewBox="0 0 20 20"
    className="size-4"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
  >
    <path d="M10 4v12M4 10h12" strokeLinecap="round" />
  </svg>
);

const FileIcon = () => (
  <svg
    viewBox="0 0 20 20"
    className="size-4"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    aria-hidden="true"
  >
    <path d="M5 2.5h6.5L15 6v11.5H5z" strokeLinejoin="round" />
    <path d="M11.5 2.5V6H15" strokeLinejoin="round" />
  </svg>
);

const STATUS_TONE: Record<ContractStatus, BadgeTone> = {
  aktivan: "success",
  istekao: "neutral",
  buduci: "brand",
};

function StatusBadge({ status }: { status: ContractStatus }) {
  return (
    <Badge tone={STATUS_TONE[status]} dot>
      {CONTRACT_STATUS_LABEL[status]}
    </Badge>
  );
}

function period(c: Contract): string {
  return `${formatDate(c.startDate)} – ${c.endDate ? formatDate(c.endDate) : "neodređeno"}`;
}

const tabHref = (tab: ContractsTab) =>
  tab === "osobe" ? "/ugovori?prikaz=osobe" : "/ugovori";
const personHref = (id: string) => `/ugovori?osoba=${encodeURIComponent(id)}`;

function Tabs({
  tab,
  counts,
}: {
  tab: ContractsTab;
  counts: Record<ContractsTab, number>;
}) {
  const items: { key: ContractsTab; label: string }[] = [
    { key: "ugovori", label: "Ugovori" },
    { key: "osobe", label: "Osobe" },
  ];
  return (
    <nav aria-label="Prikaz" className="flex gap-1 border-b border-slate-200">
      {items.map((t) => (
        <Link
          key={t.key}
          href={tabHref(t.key)}
          aria-current={t.key === tab ? "page" : undefined}
          className={cn(
            "-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
            t.key === tab
              ? "border-brand-700 text-brand-800"
              : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800",
          )}
        >
          {t.label}
          <span className="ml-1.5 text-xs font-normal text-slate-400">
            {counts[t.key]}
          </span>
        </Link>
      ))}
    </nav>
  );
}

const STATUS_FILTERS: { key: ContractStatus | "svi"; label: string }[] = [
  { key: "svi", label: "Svi statusi" },
  { key: "aktivan", label: "Aktivni" },
  { key: "buduci", label: "Počinju" },
  { key: "istekao", label: "Istekli" },
];

function ContractsTable({
  contracts,
  showPerson,
  onEdit,
  onPreview,
  onResult,
}: {
  contracts: ContractRow[];
  showPerson: boolean;
  onEdit: (c: Contract) => void;
  onPreview: (c: ContractRow) => void;
  onResult: (s: ActionState) => void;
}) {
  return (
    <TableContainer>
      <Table stacked>
        <THead>
          <tr>
            <Th className="pl-5">Ugovor</Th>
            {showPerson && <Th>Osoba</Th>}
            <Th>Period</Th>
            <Th>Status</Th>
            <Th className="pr-5">
              <span className="sr-only">Radnje</span>
            </Th>
          </tr>
        </THead>
        <TBody>
          {contracts.map((c) => (
            <tr
              key={c.id}
              onClick={(ev) => {
                if ((ev.target as HTMLElement).closest("button, a, dialog"))
                  return;
                onEdit(c);
              }}
              className="cursor-pointer align-top transition-colors hover:bg-slate-50 md:[&>td:first-child]:pl-5 md:[&>td:last-child]:pr-5"
            >
              <Td className="max-md:order-1 max-md:w-full">
                <button
                  type="button"
                  onClick={() => onEdit(c)}
                  className="text-left font-medium text-slate-900 underline-offset-2 hover:underline"
                >
                  {c.title}
                </button>
                {c.kind && (
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {c.kind}
                  </span>
                )}
              </Td>
              {showPerson && (
                <Td className="max-md:order-2 max-md:text-xs">
                  <Link
                    href={personHref(c.person.id)}
                    className="text-brand-700 underline-offset-2 hover:underline"
                  >
                    {c.person.name}
                  </Link>
                </Td>
              )}
              <Td className="tnum whitespace-nowrap text-slate-600 max-md:order-3 max-md:text-xs">
                {period(c)}
              </Td>
              <Td className="max-md:order-4">
                <StatusBadge status={c.status} />
              </Td>
              <Td className="whitespace-nowrap text-right max-md:order-5 max-md:ml-auto">
                <div className="inline-flex items-center gap-1">
                  {c.file && (
                    <button
                      type="button"
                      onClick={() => onPreview(c)}
                      title={`${c.file.name} · ${formatBytes(c.file.size)}`}
                      className="inline-flex h-8 items-center gap-1 rounded-md px-2.5 text-xs font-medium text-brand-700 hover:bg-brand-50"
                    >
                      <FileIcon />
                      Pregled
                    </button>
                  )}
                  <ConfirmButton
                    label="Obriši"
                    size="sm"
                    variant="ghost"
                    tone="danger"
                    title="Obrisati ugovor?"
                    message={`„${c.title}“ (${c.person.name}) se briše${c.file ? " zajedno s priloženim fajlom" : ""}. Ovo se ne može poništiti.`}
                    confirmLabel="Obriši ugovor"
                    onConfirm={() => deleteContractAction(c.id)}
                    onResult={onResult}
                  />
                </div>
              </Td>
            </tr>
          ))}
        </TBody>
      </Table>
    </TableContainer>
  );
}

function PeopleTable({
  people,
  onEdit,
  onAddContract,
  onResult,
}: {
  people: PersonRow[];
  onEdit: (p: ContractPerson) => void;
  onAddContract: (personId: string) => void;
  onResult: (s: ActionState) => void;
}) {
  const router = useRouter();
  return (
    <TableContainer>
      <Table stacked>
        <THead>
          <tr>
            <Th className="pl-5">Osoba</Th>
            <Th>Kontakt</Th>
            <Th numeric>Ugovori</Th>
            <Th className="pr-5">
              <span className="sr-only">Radnje</span>
            </Th>
          </tr>
        </THead>
        <TBody>
          {people.map((p) => (
            <tr
              key={p.id}
              onClick={(ev) => {
                if (
                  (ev.target as HTMLElement).closest(
                    "button, a, dialog, [role=menu]",
                  )
                )
                  return;
                router.push(personHref(p.id));
              }}
              className="cursor-pointer align-top transition-colors hover:bg-slate-50 md:[&>td:first-child]:pl-5 md:[&>td:last-child]:pr-5"
            >
              <Td className="max-md:order-1 max-md:w-full">
                <Link
                  href={personHref(p.id)}
                  className="font-medium text-brand-700 underline-offset-2 hover:underline"
                >
                  {p.name}
                </Link>
                {p.role && (
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {p.role}
                  </span>
                )}
              </Td>
              <Td className="text-sm text-slate-600 max-md:order-3 max-md:text-xs">
                {p.email || p.phone ? (
                  <>
                    {p.email && (
                      <a
                        href={`mailto:${p.email}`}
                        className="block hover:underline"
                      >
                        {p.email}
                      </a>
                    )}
                    {p.phone && <span className="block">{p.phone}</span>}
                  </>
                ) : (
                  <span className="text-slate-300">–</span>
                )}
              </Td>
              <Td
                numeric
                className="whitespace-nowrap max-md:order-2 max-md:text-xs"
              >
                {ugovoraLabel(p.contracts)}
                {p.active > 0 && (
                  <span className="ml-1 text-xs text-success-700">
                    ({p.active} aktivn{p.active === 1 ? "i" : "ih"})
                  </span>
                )}
              </Td>
              <Td className="whitespace-nowrap text-right max-md:order-4 max-md:ml-auto">
                <div className="inline-flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onAddContract(p.id)}
                  >
                    <PlusIcon />
                    Ugovor
                  </Button>
                  <MoreMenu variant="ghost">
                    <MenuItem onClick={() => onEdit(p)}>Uredi osobu</MenuItem>
                    <ConfirmButton
                      label="Obriši osobu"
                      tone="danger"
                      trigger={(open) => (
                        <MenuItem tone="danger" keepOpen onClick={open}>
                          Obriši osobu
                        </MenuItem>
                      )}
                      title={`Obrisati osobu ${p.name}?`}
                      message={
                        p.contracts > 0
                          ? `${p.name} ima ${ugovoraLabel(p.contracts)}. Osoba se može obrisati tek kad nema ugovora.`
                          : "Ovo se ne može poništiti."
                      }
                      confirmLabel="Obriši osobu"
                      onConfirm={() => deletePersonAction(p.id)}
                      onResult={onResult}
                    />
                  </MoreMenu>
                </div>
              </Td>
            </tr>
          ))}
        </TBody>
      </Table>
    </TableContainer>
  );
}

export function ContractsView({
  overview,
  tab,
  personId,
}: {
  overview: ContractsOverview;
  tab: ContractsTab;
  personId?: string;
}) {
  const router = useRouter();
  const { contracts, people } = overview;
  const [dialog, setDialog] = useState<Dialog>(null);
  const [result, setResult] = useState<ActionState>({});
  const [status, setStatus] = useState<ContractStatus | "svi">("svi");
  const close = () => setDialog(null);

  const person = personId ? people.find((p) => p.id === personId) : undefined;
  const visible = contracts.filter(
    (c) =>
      (!person || c.personId === person.id) &&
      (status === "svi" || c.status === status),
  );
  const newContract = (forPerson?: string) =>
    people.length === 0
      ? setDialog({ type: "person" })
      : setDialog({ type: "contract", personId: forPerson ?? person?.id });

  return (
    <>
      <PageHeader
        title="Ugovori"
        description="Ugovori firme, svaki dodijeljen jednoj osobi, i spisak osoba s njihovim ugovorima."
        actions={
          <>
            <Button onClick={() => setDialog({ type: "person" })}>
              Nova osoba
            </Button>
            {/* Writing a contract from a template comes later; the button shows where it will be. */}
            <span title="Kreiranje ugovora iz predloška stiže uskoro. Do tada dodajte gotov ugovor kao fajl.">
              <Button disabled aria-describedby="kreiraj-uskoro">
                Kreiraj ugovor
                <span
                  id="kreiraj-uskoro"
                  className="rounded-full bg-black/[0.06] px-1.5 py-0.5 text-[11px] font-medium text-slate-600"
                >
                  Uskoro
                </span>
              </Button>
            </span>
            <Button variant="primary" onClick={() => newContract()}>
              <PlusIcon />
              Novi ugovor
            </Button>
          </>
        }
      />
      <ActionError state={result} />

      <Tabs
        tab={tab}
        counts={{ ugovori: contracts.length, osobe: people.length }}
      />

      {tab === "osobe" ? (
        people.length === 0 ? (
          <EmptyState
            compact
            title="Još nema osoba"
            description="Dodajte osobu, zatim joj dodijelite ugovore."
            action={
              <Button
                variant="primary"
                size="sm"
                onClick={() => setDialog({ type: "person" })}
              >
                Nova osoba
              </Button>
            }
          />
        ) : (
          <PeopleTable
            people={people}
            onEdit={(p) => setDialog({ type: "person", person: p })}
            onAddContract={(id) =>
              setDialog({ type: "contract", personId: id })
            }
            onResult={setResult}
          />
        )
      ) : contracts.length === 0 ? (
        <EmptyState
          compact
          title="Još nema ugovora"
          description={
            people.length === 0
              ? "Prvo dodajte osobu kojoj se ugovor dodjeljuje."
              : "Dodajte prvi ugovor i dodijelite ga osobi."
          }
          action={
            <Button variant="primary" size="sm" onClick={() => newContract()}>
              {people.length === 0 ? "Nova osoba" : "Novi ugovor"}
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center">
            <div className="sm:w-60">
              <Select
                aria-label="Osoba"
                value={person?.id ?? ""}
                onChange={(e) =>
                  router.push(
                    e.target.value ? personHref(e.target.value) : "/ugovori",
                  )
                }
              >
                <option value="">Sve osobe</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.contracts})
                  </option>
                ))}
              </Select>
            </div>
            <div className="sm:w-44">
              <Select
                aria-label="Status"
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as ContractStatus | "svi")
                }
              >
                {STATUS_FILTERS.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
            {person && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setDialog({ type: "contract", personId: person.id })
                }
                className="sm:ml-auto"
              >
                <PlusIcon />
                Ugovor za {person.name}
              </Button>
            )}
          </div>
          {visible.length === 0 ? (
            <EmptyState
              compact
              as="p"
              title={
                person && person.contracts === 0
                  ? `${person.name} još nema ugovora`
                  : "Nijedan ugovor ne odgovara filteru"
              }
              action={
                person && person.contracts === 0 ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      setDialog({ type: "contract", personId: person.id })
                    }
                  >
                    Novi ugovor
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <ContractsTable
              contracts={visible}
              showPerson={!person}
              onEdit={(c) => setDialog({ type: "contract", contract: c })}
              onPreview={(c) => setDialog({ type: "preview", contract: c })}
              onResult={setResult}
            />
          )}
        </>
      )}

      <Modal
        open={dialog !== null}
        onClose={close}
        wide={dialog?.type === "preview"}
      >
        {dialog?.type === "preview" && (
          <ContractPreview
            contract={dialog.contract}
            onEdit={() =>
              setDialog({ type: "contract", contract: dialog.contract })
            }
            onClose={close}
          />
        )}
        {dialog?.type === "person" && (
          <PersonForm
            key={dialog.person?.id ?? "new"}
            person={dialog.person}
            onDone={close}
          />
        )}
        {dialog?.type === "contract" && (
          <ContractForm
            key={dialog.contract?.id ?? `new-${dialog.personId ?? ""}`}
            contract={dialog.contract}
            people={people}
            personId={dialog.personId}
            onDone={close}
          />
        )}
      </Modal>
    </>
  );
}
