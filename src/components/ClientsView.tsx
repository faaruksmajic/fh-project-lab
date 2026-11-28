"use client";

import { useEffect, useRef, useState } from "react";
import { formatMoney } from "@/domain/money";
import type { Client } from "@/domain/types";
import { ClientForm } from "./ClientForm";
import { Badge } from "./ui/Badge";
import { Button } from "./ui/Button";
import { EmptyState } from "./ui/EmptyState";
import { PageHeader } from "./ui/PageHeader";
import { Table, TableContainer, TBody, Td, Th, THead } from "./ui/Table";

export interface ClientWithStats extends Client {
  invoiceCount: number;
  invoicedMinor: number;
}

/** "new" opens an empty form, a client opens it for editing, null keeps it closed. */
type Editing = "new" | ClientWithStats | null;

/** Column name shown in front of a value only when the table is stacked on a phone. */
function MobileLabel({ children }: { children: string }) {
  return <span className="mr-1 text-slate-500 md:hidden">{children}</span>;
}

export function ClientsView({ clients }: { clients: ClientWithStats[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<Editing>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (editing && !el.open) el.showModal();
    if (!editing && el.open) el.close();
  }, [editing]);

  // Saving reloads the list with new data; the dialog closes with it.
  useEffect(() => setEditing(null), [clients]);

  const empty = (value?: string) => value || <span className="text-slate-400">–</span>;

  return (
    <>
      <PageHeader
        title="Klijenti"
        description="Sačuvani klijenti i njihovi podaci za fakturu."
        actions={
          <Button variant="primary" onClick={() => setEditing("new")}>
            <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M10 4v12M4 10h12" strokeLinecap="round" />
            </svg>
            Novi klijent
          </Button>
        }
      />

      {clients.length === 0 ? (
        <EmptyState
          compact
          title="Još nema sačuvanih klijenata"
          description="Dodaj prvog klijenta; uvoz historije također kreira klijente po imenu."
        />
      ) : (
        <TableContainer>
          <Table stacked>
            <THead>
              <tr>
                <Th className="pl-5 pr-3">Naziv</Th>
                <Th className="px-3">Adresa</Th>
                <Th className="px-3">ID broj</Th>
                <Th className="px-3">PDV broj</Th>
                <Th className="px-3">Vrsta</Th>
                <Th className="px-3 md:max-xl:hidden">Valuta</Th>
                <Th numeric className="px-3 md:max-xl:hidden">
                  Rok
                </Th>
                <Th numeric className="px-3">
                  Faktura
                </Th>
                <Th numeric className="px-3">
                  Fakturisano
                </Th>
                <Th className="pr-4">
                  <span className="sr-only">Radnje</span>
                </Th>
              </tr>
            </THead>
            <TBody>
              {clients.map((c) => (
                <tr
                  key={c.id}
                  onClick={(e) => {
                    if (!(e.target as HTMLElement).closest("button, a")) setEditing(c);
                  }}
                  className="cursor-pointer align-top transition-colors hover:bg-slate-50 [&>td]:px-3 [&>td:first-child]:pl-5 [&>td:last-child]:pr-4"
                >
                  <Td className="min-w-[9rem] font-medium text-slate-900 max-md:order-1 max-md:w-[calc(100%-3rem)] max-md:min-w-0">{c.name}</Td>
                  <Td className="min-w-[13rem] whitespace-pre-line text-slate-600 max-md:order-3 max-md:w-full max-md:min-w-0 max-md:text-xs">
                    {empty(c.address)}
                  </Td>
                  <Td className="tnum whitespace-nowrap max-md:order-4 max-md:text-xs">
                    <MobileLabel>ID</MobileLabel>
                    {empty(c.idNumber)}
                  </Td>
                  <Td className="tnum whitespace-nowrap max-md:order-5 max-md:text-xs">
                    <MobileLabel>PDV</MobileLabel>
                    {empty(c.vatNumber)}
                  </Td>
                  <Td className="whitespace-nowrap max-md:order-6 max-md:w-full">
                    <Badge tone={c.kind === "domaca" ? "neutral" : "brand"}>{c.kind === "domaca" ? "Domaća" : "Inostrana"}</Badge>
                    <span className="ml-1.5 text-xs text-slate-500 md:ml-0 md:mt-1 md:block">{c.language === "bs" ? "bosanski" : "engleski"}</span>
                  </Td>
                  <Td className="md:max-xl:hidden max-md:order-7 max-md:text-xs">{c.currency}</Td>
                  <Td numeric className="md:max-xl:hidden max-md:order-8 max-md:text-xs">
                    {c.paymentTermDays} d
                  </Td>
                  <Td numeric className="max-md:order-9 max-md:text-xs">
                    <MobileLabel>Faktura</MobileLabel>
                    {c.invoiceCount}
                  </Td>
                  <Td numeric className="font-medium text-slate-900 max-md:order-10 max-md:ml-auto">
                    {formatMoney(c.invoicedMinor)} <span className="text-xs font-normal text-slate-500">BAM</span>
                  </Td>
                  <Td className="text-right max-md:order-2 max-md:ml-auto">
                    <button
                      type="button"
                      onClick={() => setEditing(c)}
                      aria-label={`Uredi ${c.name}`}
                      title="Uredi"
                      className="-my-1 inline-flex size-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-brand-700"
                    >
                      <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                        <path d="M13.5 3.5l3 3L7 16H4v-3l9.5-9.5z" strokeLinejoin="round" />
                      </svg>
                    </button>
                  </Td>
                </tr>
              ))}
            </TBody>
          </Table>
        </TableContainer>
      )}

      <dialog
        ref={dialog}
        onClose={() => setEditing(null)}
        aria-labelledby="client-dialog-title"
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-1rem)] max-w-xl overflow-hidden rounded-xl bg-white p-0 text-slate-900 shadow-dialog"
      >
        {editing && (
          <ClientForm
            key={editing === "new" ? "new" : editing.id}
            client={editing === "new" ? undefined : editing}
            onCancel={() => setEditing(null)}
          />
        )}
      </dialog>
    </>
  );
}
