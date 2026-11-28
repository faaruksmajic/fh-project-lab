"use client";

import { useActionState, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardFooter, CardHeader } from "@/components/ui/Card";
import { cn } from "@/components/ui/cn";
import { Table, TBody, Td, Th, THead } from "@/components/ui/Table";
import { formatMoney } from "@/domain/money";
import type { ImportRow } from "@/import/normalize";
import { type UvozState, commitAction, previewAction } from "./actions";

const IDLE: UvozState = { phase: "idle" };

type Props = {
  /** Whether the register was empty when the page loaded. */
  registerEmpty: boolean;
};

function AlreadyImported() {
  return (
    <Alert tone="warning" role="status">
      Uvoz historije je već obavljen: evidencija sadrži fakture. Ponovni uvoz nije moguć.
    </Alert>
  );
}

function ClientCell({ row }: { row: ImportRow }) {
  if (row.clientName === row.originalClientName) return <span className="font-medium text-slate-800">{row.clientName}</span>;
  return (
    <>
      <span className="font-medium text-slate-800">{row.clientName}</span>
      <span className="block text-xs text-slate-500 md:whitespace-nowrap">u evidenciji: {row.originalClientName}</span>
    </>
  );
}

function PreviewTable({ rows }: { rows: ImportRow[] }) {
  return (
    <div className="relative overflow-x-auto">
      <Table stacked>
        <THead>
          <tr>
            <Th className="pl-5">Godina</Th>
            <Th>Broj</Th>
            <Th>Klijent</Th>
            <Th numeric>Iznos (BAM)</Th>
            <Th>Stanje</Th>
            <Th className="pr-5">Za provjeru</Th>
          </tr>
        </THead>
        <TBody>
          {rows.map((row) => {
            const flagged = row.flags.length > 0;
            return (
              <tr key={`${row.year}-${row.row}`} className={cn("align-top", flagged && "bg-warning-50/60")}>
                <Td className="tnum pl-5 text-slate-500 max-md:hidden">{row.year}</Td>
                <Td className="tnum whitespace-nowrap font-medium text-slate-900 max-md:order-1">{row.number}</Td>
                <Td className="min-w-[12rem] max-md:order-3 max-md:w-full max-md:min-w-0">
                  <ClientCell row={row} />
                </Td>
                <Td numeric className="max-md:order-2 max-md:ml-auto">
                  {formatMoney(row.amountBamMinor)}
                </Td>
                <Td className="max-md:order-4">
                  <Badge tone={row.state === "Stornirana" ? "danger" : row.state === "Poslana" ? "success" : "brand"} dot>
                    {row.state}
                  </Badge>
                </Td>
                <Td className={cn("pr-5 text-xs text-warning-800 max-md:order-5 max-md:w-full", !flagged && "max-md:hidden")}>
                  {row.flags.join("; ")}
                </Td>
              </tr>
            );
          })}
        </TBody>
      </Table>
    </div>
  );
}

function UploadIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      <path d="M12 16V4m0 0 4 4m-4-4-4 4M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function UvozForm({ registerEmpty }: Props) {
  const [preview, previewForm, previewPending] = useActionState(previewAction, IDLE);
  const [commit, commitForm, commitPending] = useActionState(commitAction, IDLE);
  const [fileName, setFileName] = useState("");

  if (commit.phase === "done") {
    return (
      <div className="space-y-4">
        <Alert tone="success" role="status" title="Uvoz je završen">
          Uvezeno je {commit.invoices} faktura i kreirano {commit.clients} novih klijenata.
        </Alert>
        <ButtonLink href="/" variant="primary">
          Idi na evidenciju
        </ButtonLink>
      </div>
    );
  }

  const canCommit =
    preview.phase === "preview" && preview.registerEmpty && preview.rows.length > 0 && preview.errors.length === 0;
  const message = commit.phase === "error" ? commit.message : preview.phase === "error" ? preview.message : null;
  const flagged = preview.phase === "preview" ? preview.rows.filter((r) => r.flags.length > 0).length : 0;

  return (
    <div className="space-y-6">
      {!registerEmpty && <AlreadyImported />}

      <Card>
        <form action={previewForm}>
          <CardHeader title="Datoteka" description="Odaberi datoteku Brojevi faktura.xlsx; prije uvoza se prikaže pregled svih redova." />
          <CardBody className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <label
              htmlFor="file"
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-600 transition-colors hover:border-brand-400 hover:bg-brand-50/40 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-500"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-brand-700 ring-1 ring-slate-200">
                <UploadIcon />
              </span>
              <span className="min-w-0">
                <span className="block font-medium text-slate-800">Datoteka Brojevi faktura.xlsx</span>
                <span className="block truncate text-xs text-slate-500">{fileName || "Klikni za odabir datoteke (.xlsx, do 5 MB)"}</span>
              </span>
              <input
                id="file"
                type="file"
                name="file"
                accept=".xlsx"
                required
                className="sr-only"
                onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")}
              />
            </label>
            <Button type="submit" variant="primary" pending={previewPending} className="sm:shrink-0">
              {previewPending ? "Učitavanje…" : "Učitaj i pregledaj"}
            </Button>
          </CardBody>
        </form>
      </Card>

      {message && (
        <Alert tone="danger" role="alert">
          {message}
        </Alert>
      )}

      {preview.phase === "preview" && (
        <section className="space-y-4">
          <Card>
            <CardHeader
              title={`Pregled: ${preview.fileName} (${preview.rows.length} faktura)`}
              description={
                flagged > 0
                  ? `${flagged} ${flagged === 1 ? "red je označen" : "reda je označeno"} za provjeru; nakon uvoza ih potvrdiš na svakoj fakturi.`
                  : "Nijedan red nije označen za provjeru."
              }
              actions={flagged > 0 ? <Badge tone="warning">Za provjeru: {flagged}</Badge> : undefined}
            />

            {preview.errors.length > 0 && (
              <div className="px-5 pt-5">
                <Alert tone="danger" role="alert" title="Ovi redovi imaju neispravan broj fakture.">
                  <p>
                    Ispravi ih u Excelu i ponovo učitaj datoteku; uvoz nije moguć dok postoje, jer jedan od njih može biti najveći
                    broj do sada.
                  </p>
                  <ul className="mt-2 list-disc space-y-0.5 pl-5">
                    {preview.errors.map((e) => (
                      <li key={`${e.year}-${e.row}`}>
                        {e.year}, {e.message}
                      </li>
                    ))}
                  </ul>
                </Alert>
              </div>
            )}

            <div className="pt-0">
              <PreviewTable rows={preview.rows} />
            </div>

            {!preview.registerEmpty && registerEmpty && (
              <div className="px-5 pb-5">
                <AlreadyImported />
              </div>
            )}

            <CardFooter className="justify-end">
              <form action={commitForm}>
                <input type="hidden" name="rows" value={preview.rowsJson} />
                <Button type="submit" variant="primary" disabled={!canCommit} pending={commitPending}>
                  {commitPending ? "Uvoz u toku…" : "Potvrdi uvoz"}
                </Button>
              </form>
            </CardFooter>
          </Card>
        </section>
      )}
    </div>
  );
}
