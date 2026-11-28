import Link from "next/link";
import { formatMoney } from "@/domain/money";
import type { Invoice } from "@/domain/types";
import { missingBf } from "@/services/dashboard";
import { HandedOverToggle } from "./HandedOverToggle";
import { LinkRow } from "./LinkRow";
import { MissingBfBadge, PaymentBadge, StateBadge } from "./ui/Badge";
import { Table, TableContainer, TBody, Td, Th, THead } from "./ui/Table";

/** `2026-11-03` -> `03.11.2026.` */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}.`;
}

/**
 * Register rows, one line per invoice (a card on phones); the whole row links to the invoice.
 * `showPayment` and `showHandedOver` follow the Plaćanje and Predaja klijentu switches in Postavke.
 */
export function InvoiceTable({
  rows,
  showPayment = true,
  showHandedOver = true,
}: {
  rows: Invoice[];
  showPayment?: boolean;
  showHandedOver?: boolean;
}) {
  return (
    <TableContainer>
      <Table stacked>
        <THead>
          <tr>
            <Th>Broj</Th>
            <Th>Datum</Th>
            <Th>Klijent</Th>
            <Th numeric>Iznos BAM</Th>
            <Th>Stanje</Th>
            {showPayment && <Th>Plaćanje</Th>}
            <Th>BF</Th>
            <Th>Sken</Th>
            {showHandedOver && <Th>Predata</Th>}
          </tr>
        </THead>
        <TBody>
          {rows.map((inv) => {
            const href = `/fakture/${inv.id}`;
            const storno = inv.state === "Stornirana";
            return (
              <LinkRow key={inv.id} href={href}>
                <Td className="whitespace-nowrap max-md:order-1">
                  <Link
                    href={href}
                    className="tnum font-medium text-brand-700 underline-offset-2 hover:underline"
                  >
                    {inv.number}
                  </Link>
                </Td>
                <Td className="tnum whitespace-nowrap text-slate-500 max-md:order-4 max-md:mr-1 max-md:text-xs">{formatDate(inv.date)}</Td>
                <Td className="min-w-[12rem] max-w-[18rem] truncate font-medium text-slate-800 max-md:order-3 max-md:w-full max-md:min-w-0 max-md:max-w-none">
                  {inv.client.name}
                </Td>
                <Td
                  numeric
                  className={`max-md:order-2 max-md:ml-auto ${storno ? "text-slate-400" : "font-medium text-slate-900"}`}
                >
                  {formatMoney(inv.amountBamMinor)}
                  <span className="text-xs font-normal text-slate-500 md:hidden"> BAM</span>
                </Td>
                <Td className="max-md:order-5">
                  <StateBadge state={inv.state} />
                </Td>
                {showPayment && (
                  <Td className="max-md:order-6">
                    <PaymentBadge status={inv.paymentStatus} />
                  </Td>
                )}
                <Td
                  className={`whitespace-nowrap max-md:order-8 max-md:text-xs ${inv.bf ? "text-slate-700" : missingBf(inv) ? "" : "text-slate-400 max-md:hidden"}`}
                >
                  {inv.bf ? (
                    <>
                      <span className="text-slate-500 md:hidden">BF </span>
                      {inv.bf}
                    </>
                  ) : missingBf(inv) ? (
                    <MissingBfBadge />
                  ) : (
                    "–"
                  )}
                </Td>
                <Td className={`whitespace-nowrap max-md:order-8 max-md:text-xs ${inv.fiscalScan ? "" : "max-md:hidden"}`}>
                  {inv.fiscalScan ? (
                    <span className="inline-flex items-center gap-1 text-success-700" title="Sken sa fiskalnim je na Google Driveu">
                      <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                        <path d="M5 10.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      <span className="md:sr-only">Sken</span>
                    </span>
                  ) : (
                    <span className="text-slate-400" title="Nema skena sa fiskalnim">–</span>
                  )}
                </Td>
                {showHandedOver && (
                  <Td className="whitespace-nowrap max-md:order-9">
                    {storno ? (
                      <span className="text-slate-400">–</span>
                    ) : (
                      <HandedOverToggle id={inv.id} number={inv.number} handedOver={Boolean(inv.handedOver)} />
                    )}
                  </Td>
                )}
              </LinkRow>
            );
          })}
        </TBody>
      </Table>
    </TableContainer>
  );
}
