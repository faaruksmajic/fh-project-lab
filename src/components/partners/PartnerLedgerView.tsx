"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ActionState } from "@/app/actionState";
import { deleteEntryAction, deletePartnerAction } from "@/app/obracun/actions";
import { formatMoney } from "@/domain/money";
import { ENTRY_KIND_LABEL, type EntryKind, type PartnerEntry } from "@/domain/partners";
import type { PartnerLedger } from "@/services/partners";
import { ActionError } from "../ActionError";
import { ConfirmButton } from "../ConfirmButton";
import { formatDate } from "../InvoiceTable";
import { Button } from "../ui/Button";
import { MenuItem, MoreMenu } from "../ui/Menu";
import { PageHeader } from "../ui/PageHeader";
import { Table, TBody, Td, Th, THead } from "../ui/Table";
import { EntryForm, formatSigned, Modal, PartnerForm, SettlementForm } from "./PartnerForms";
import { BalanceTiles, stavkeLabel } from "./PartnersView";

type Dialog = { type: "rename" } | { type: "entry"; kind: EntryKind; entry?: PartnerEntry } | { type: "settle"; entry?: PartnerEntry } | null;

const PlusIcon = () => (
  <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M10 4v12M4 10h12" strokeLinecap="round" />
  </svg>
);

const amountLinkClass =
  "-mx-1.5 -my-0.5 rounded px-1.5 py-0.5 font-medium text-slate-900 underline decoration-slate-300 decoration-dotted underline-offset-4 hover:bg-slate-100 hover:decoration-slate-500 focus-visible:outline-2 focus-visible:outline-brand-600";

/** The amount itself opens the edit form, so changing it is one click away. */
function AmountButton({ entry, onEdit }: { entry: PartnerEntry; onEdit: (entry: PartnerEntry) => void }) {
  return (
    <button
      type="button"
      onClick={() => onEdit(entry)}
      title="Promijeni iznos"
      aria-label={`Promijeni iznos ${formatMoney(Math.abs(entry.amountMinor))} BAM`}
      className={amountLinkClass}
    >
      {entry.kind === "poravnanje" ? formatSigned(entry.amountMinor) : formatMoney(entry.amountMinor)}
    </button>
  );
}

const SECTION: Record<EntryKind, { title: string; add: string; empty: string }> = {
  uplata: { title: "Uplate", add: "Nova uplata", empty: "Još nema uplata koje pripadaju partneru." },
  isplata: { title: "Isplate", add: "Nova isplata", empty: "Još nema isplata partneru." },
  poravnanje: { title: "Poravnanja", add: "Poravnaj saldo", empty: "" },
};

/** One list per kind: its own entries, add button and total. */
function EntrySection({
  kind,
  entries,
  total,
  partnerId,
  onAdd,
  onEdit,
  onResult,
}: {
  kind: EntryKind;
  entries: PartnerEntry[];
  total: number;
  partnerId: string;
  onAdd: () => void;
  onEdit: (entry: PartnerEntry) => void;
  onResult: (state: ActionState) => void;
}) {
  const router = useRouter();
  const s = SECTION[kind];
  const headingId = `section-${kind}`;
  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col rounded-lg border border-slate-200 bg-white shadow-card">
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3 max-sm:px-4">
        <div>
          <h2 id={headingId} className="text-[15px] font-semibold text-slate-900">
            {s.title}
          </h2>
          <p className="text-xs text-slate-500">{stavkeLabel(entries.length)}</p>
        </div>
        <Button size="sm" variant="primary" onClick={onAdd}>
          <PlusIcon />
          {s.add}
        </Button>
      </header>

      {entries.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-slate-500">{s.empty}</p>
      ) : (
        <div className="relative overflow-x-auto">
          <Table>
            <THead>
              <tr>
                <Th className="pl-5 max-sm:pl-4">Datum</Th>
                <Th className="max-sm:hidden">Opis</Th>
                <Th numeric>Iznos BAM</Th>
                <Th className="pr-3">
                  <span className="sr-only">Radnje</span>
                </Th>
              </tr>
            </THead>
            <TBody>
              {entries.map((e) => (
                <tr
                  key={e.id}
                  onClick={(ev) => {
                    // Buttons in the row (Obriši, the confirm dialog) handle their own clicks.
                    if ((ev.target as HTMLElement).closest("button, a, dialog")) return;
                    // An invoice's uplata is changed on the invoice itself.
                    if (e.invoice) router.push(`/fakture/${e.invoice.id}`);
                    else onEdit(e);
                  }}
                  className="cursor-pointer align-top transition-colors hover:bg-slate-50"
                >
                  <Td className="pl-5 text-slate-600 max-sm:pl-4">
                    <span className="tnum whitespace-nowrap">{formatDate(e.date)}</span>
                    {/* On a phone the description sits under the date instead of in its own column. */}
                    {e.note && <span className="mt-1 block whitespace-pre-line text-sm font-medium text-slate-900 sm:hidden">{e.note}</span>}
                  </Td>
                  <Td className="whitespace-pre-line font-medium text-slate-900 max-sm:hidden">{e.note || <span className="text-slate-300">–</span>}</Td>
                  <Td numeric>
                    {e.invoice ? (
                      <Link href={`/fakture/${e.invoice.id}`} title="Otvori fakturu" className={amountLinkClass}>
                        {formatMoney(e.amountMinor)}
                      </Link>
                    ) : (
                      <AmountButton entry={e} onEdit={onEdit} />
                    )}
                  </Td>
                  <Td className="whitespace-nowrap pr-3 text-right max-sm:pl-1 max-sm:pr-2">
                    {e.invoice ? (
                      <span className="inline-flex h-8 items-center px-2.5 text-xs font-medium text-slate-500">Faktura</span>
                    ) : (
                      <ConfirmButton
                        label="Obriši"
                        size="sm"
                        variant="ghost"
                        tone="danger"
                        title="Obrisati stavku?"
                        message={`${ENTRY_KIND_LABEL[e.kind]} ${e.kind === "poravnanje" ? formatSigned(e.amountMinor) : formatMoney(e.amountMinor)} BAM od ${formatDate(e.date)} se briše s kartice.`}
                        confirmLabel="Obriši stavku"
                        onConfirm={() => deleteEntryAction(partnerId, e.id)}
                        onResult={onResult}
                      />
                    )}
                  </Td>
                </tr>
              ))}
            </TBody>
            <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold">
              <tr>
                <Td className="pl-5 text-slate-900 max-sm:pl-4 sm:hidden">Ukupno</Td>
                <Td className="pl-5 text-slate-900 max-sm:hidden" colSpan={2}>
                  Ukupno {s.title.toLowerCase()}
                </Td>
                <Td numeric className="text-slate-900">
                  {kind === "poravnanje" ? formatSigned(total) : formatMoney(total)}
                </Td>
                <Td className="pr-3" />
              </tr>
            </tfoot>
          </Table>
        </div>
      )}
    </section>
  );
}

export function PartnerLedgerView({ ledger }: { ledger: PartnerLedger }) {
  const { partner, entries, balance } = ledger;
  const [dialog, setDialog] = useState<Dialog>(null);
  const [result, setResult] = useState<ActionState>({});
  const close = () => setDialog(null);
  const edit = (entry: PartnerEntry) =>
    setDialog(entry.kind === "poravnanje" ? { type: "settle", entry } : { type: "entry", kind: entry.kind, entry });
  const poravnanja = entries.filter((e) => e.kind === "poravnanje");
  const add = (kind: EntryKind) => () => setDialog({ type: "entry", kind });

  return (
    <>
      <PageHeader
        crumbs={[{ href: "/obracun", label: "Obračun" }]}
        eyebrow="Kartica partnera"
        title={partner.name}
        description={stavkeLabel(entries.length)}
        actions={
          <>
            <Button variant="primary" onClick={() => setDialog({ type: "settle" })}>
              Poravnaj saldo
            </Button>
            <MoreMenu variant="primary">
              <MenuItem onClick={() => setDialog({ type: "rename" })}>Preimenuj</MenuItem>
              <ConfirmButton
                label="Obriši partnera"
                tone="danger"
                trigger={(open) => (
                  <MenuItem tone="danger" keepOpen onClick={open}>
                    Obriši partnera
                  </MenuItem>
                )}
                title={`Obrisati partnera ${partner.name}?`}
                message={
                  entries.length > 0
                    ? `Briše se i cijela kartica (${stavkeLabel(entries.length)}). Ovo se ne može poništiti.`
                    : "Kartica je prazna. Ovo se ne može poništiti."
                }
                confirmLabel="Obriši partnera"
                onConfirm={() => deletePartnerAction(partner.id)}
                onResult={setResult}
              />
            </MoreMenu>
          </>
        }
      />
      <ActionError state={result} />

      <BalanceTiles balance={balance} scope="Ukupno" />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {(["uplata", "isplata"] as const).map((kind) => (
          <EntrySection
            key={kind}
            kind={kind}
            entries={entries.filter((e) => e.kind === kind)}
            total={kind === "uplata" ? balance.uplate : balance.isplate}
            partnerId={partner.id}
            onAdd={add(kind)}
            onEdit={edit}
            onResult={setResult}
          />
        ))}
      </div>

      {poravnanja.length > 0 && (
        <EntrySection
          kind="poravnanje"
          entries={poravnanja}
          total={balance.poravnanja}
          partnerId={partner.id}
          onAdd={() => setDialog({ type: "settle" })}
          onEdit={edit}
          onResult={setResult}
        />
      )}

      <Modal open={dialog !== null} onClose={close}>
        {dialog?.type === "rename" && <PartnerForm partner={partner} onDone={close} />}
        {dialog?.type === "entry" && (
          <EntryForm key={dialog.entry?.id ?? dialog.kind} partner={partner} entry={dialog.entry} kind={dialog.kind} onDone={close} />
        )}
        {dialog?.type === "settle" && (
          <SettlementForm key={dialog.entry?.id ?? "new"} partner={partner} saldo={balance.saldo} entry={dialog.entry} onDone={close} />
        )}
      </Modal>
    </>
  );
}
