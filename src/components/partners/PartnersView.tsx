"use client";

import Link from "next/link";
import { useState } from "react";
import { formatMoney } from "@/domain/money";
import type { Balance } from "@/domain/partners";
import type { PartnersOverview } from "@/services/partners";
import { formatDate } from "../InvoiceTable";
import { LinkRow } from "../LinkRow";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { PageHeader } from "../ui/PageHeader";
import { StatTile } from "../ui/StatTile";
import { Table, TableContainer, TBody, Td, Th, THead } from "../ui/Table";
import { formatSigned, Modal, PartnerForm } from "./PartnerForms";

const PlusIcon = () => (
  <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M10 4v12M4 10h12" strokeLinecap="round" />
  </svg>
);

/** What the saldo means for the firm. */
export function saldoNote(saldo: number): string {
  if (saldo > 0) return "Obaveza firme prema partneru";
  if (saldo < 0) return "Isplaćeno više od uplata";
  return "Izmireno";
}

export function saldoClass(saldo: number): string {
  return saldo < 0 ? "text-danger-700" : saldo > 0 ? "text-slate-900" : "text-slate-500";
}

export function BalanceTiles({ balance, scope }: { balance: Balance; scope: string }) {
  return (
    <section aria-label="Zbir" className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
      <StatTile label="Uplate" value={formatMoney(balance.uplate)} unit="BAM" note={scope} />
      <StatTile label="Isplate" value={formatMoney(balance.isplate)} unit="BAM" note={scope} />
      <StatTile
        label="Saldo"
        value={<span className={saldoClass(balance.saldo)}>{formatMoney(balance.saldo)}</span>}
        unit="BAM"
        note={saldoNote(balance.saldo)}
        rows={
          balance.poravnanja !== 0
            ? [
                { label: "Uplate − isplate", value: formatSigned(balance.uplate - balance.isplate) },
                { label: "Poravnanja", value: formatSigned(balance.poravnanja) },
              ]
            : undefined
        }
        className="max-sm:col-span-2"
      />
    </section>
  );
}

/** "1 stavka", "3 stavke", "5 stavki", "21 stavka". */
export function stavkeLabel(n: number): string {
  const ten = n % 10;
  const hundred = n % 100;
  if (ten === 1 && hundred !== 11) return `${n} stavka`;
  if (ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14)) return `${n} stavke`;
  return `${n} stavki`;
}

function MobileLabel({ children }: { children: string }) {
  return <span className="mr-1 text-slate-500 md:hidden">{children}</span>;
}

export function PartnersView({ overview }: { overview: PartnersOverview }) {
  const [adding, setAdding] = useState(false);
  const { partners } = overview;
  const showPoravnanja = partners.some((p) => p.balance.poravnanja !== 0);

  return (
    <>
      <PageHeader
        title="Obračun sa partnerima"
        description="Kartice partnera: uplate koje im pripadaju, isplate koje su primili i saldo obaveze firme prema svakom od njih."
        actions={
          <Button variant="primary" onClick={() => setAdding(true)}>
            <PlusIcon />
            Novi partner
          </Button>
        }
      />

      {partners.length === 0 ? (
        <EmptyState
          compact
          title="Još nema partnera"
          description="Dodajte prvog partnera, zatim na njegovoj kartici evidentirajte uplate i isplate."
          action={
            <Button variant="primary" size="sm" onClick={() => setAdding(true)}>
              Novi partner
            </Button>
          }
        />
      ) : (
        <>
          <TableContainer>
            <Table stacked>
              <THead>
                <tr>
                  <Th className="pl-5">Partner</Th>
                  <Th numeric>Uplate BAM</Th>
                  <Th numeric>Isplate BAM</Th>
                  {showPoravnanja && <Th numeric>Poravnanja BAM</Th>}
                  <Th numeric>Saldo BAM</Th>
                  <Th numeric className="pr-5">
                    Zadnja promjena
                  </Th>
                </tr>
              </THead>
              <TBody>
                {partners.map((p) => {
                  const href = `/obracun/${p.id}`;
                  return (
                    <LinkRow key={p.id} href={href} className="md:[&>td:first-child]:pl-5 md:[&>td:last-child]:pr-5">
                      <Td className="font-medium max-md:order-1 max-md:w-full">
                        <Link href={href} className="text-brand-700 underline-offset-2 hover:underline">
                          {p.name}
                        </Link>
                        <span className="ml-2 text-xs font-normal text-slate-400">
                          {stavkeLabel(p.balance.entries)}
                        </span>
                      </Td>
                      <Td numeric className="max-md:order-2 max-md:text-xs">
                        <MobileLabel>Uplate</MobileLabel>
                        {formatMoney(p.balance.uplate)}
                      </Td>
                      <Td numeric className="max-md:order-3 max-md:text-xs">
                        <MobileLabel>Isplate</MobileLabel>
                        {formatMoney(p.balance.isplate)}
                      </Td>
                      {showPoravnanja && (
                        <Td numeric className="max-md:order-3 max-md:text-xs">
                          <MobileLabel>Poravnanja</MobileLabel>
                          {p.balance.poravnanja ? formatSigned(p.balance.poravnanja) : "–"}
                        </Td>
                      )}
                      <Td numeric className={`font-semibold max-md:order-4 max-md:ml-auto ${saldoClass(p.balance.saldo)}`}>
                        <MobileLabel>Saldo</MobileLabel>
                        {formatMoney(p.balance.saldo)}
                      </Td>
                      <Td numeric className="text-slate-500 max-md:hidden">
                        {p.balance.lastDate ? formatDate(p.balance.lastDate) : "–"}
                      </Td>
                    </LinkRow>
                  );
                })}
              </TBody>
            </Table>
          </TableContainer>
        </>
      )}

      <Modal open={adding} onClose={() => setAdding(false)}>
        <PartnerForm onDone={() => setAdding(false)} />
      </Modal>
    </>
  );
}
