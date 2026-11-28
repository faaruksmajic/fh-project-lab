import { notFound } from "next/navigation";
import { InvoiceStatus } from "@/components/InvoiceStatus";
import { InvoiceToolbar } from "@/components/InvoiceToolbar";
import { ReviewNotice } from "@/components/ReviewNotice";
import { formatDate } from "@/components/InvoiceTable";
import { Alert } from "@/components/ui/Alert";
import { MissingBfBadge, PaymentBadge, ReviewBadge, StateBadge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { cn } from "@/components/ui/cn";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import { Table, TBody, Td, Th, THead } from "@/components/ui/Table";
import { formatMoney, lineAmounts } from "@/domain/money";
import { missingBf } from "@/services/dashboard";
import { storeForPage } from "@/app/withStore";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ pdfError?: string }> };

function Meta({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 truncate text-sm font-medium text-slate-900">{value}</dd>
    </div>
  );
}

function TotalsRow({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-6 py-1.5", strong && "mt-1 border-t border-slate-200 pt-3")}>
      <dt className={cn("text-sm", strong ? "font-semibold text-slate-900" : "text-slate-500")}>{label}</dt>
      <dd
        className={cn(
          "tnum whitespace-nowrap text-sm",
          strong ? "text-base font-semibold text-slate-900" : muted ? "text-slate-500" : "text-slate-800",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

/** Column name shown in front of a value only when the table is stacked on a phone. */
function MobileLabel({ children }: { children: string }) {
  return <span className="mr-1 font-normal text-slate-500 md:hidden">{children}</span>;
}

export default async function FakturaPage({ params, searchParams }: Props) {
  const [{ id }, { pdfError }] = await Promise.all([params, searchParams]);
  const store = await storeForPage();
  const [invoice, { showPayment, showHandedOver }, partners] = await Promise.all([store.getInvoice(id), store.getSettings(), store.listPartners()]);
  if (!invoice) notFound();

  const foreign = invoice.kind === "inostrana";
  const needsReview = invoice.imported && !!invoice.importNote && !invoice.reviewed;
  const storno = invoice.state === "Stornirana";
  const { client, totals, currency } = invoice;
  const payable = foreign ? totals.payableMinor : invoice.amountBamMinor;

  return (
    <Page>
      <PageHeader
        crumbs={[{ href: "/", label: "Fakture" }]}
        title={`Faktura ${invoice.number}`}
        meta={
          <span className="flex flex-wrap items-center gap-2">
            <StateBadge state={invoice.state} />
            {showPayment && <PaymentBadge status={invoice.paymentStatus} />}
            {needsReview && <ReviewBadge />}
            {missingBf(invoice) && <MissingBfBadge />}
          </span>
        }
        description={
          <>
            {client.name}, {formatDate(invoice.date)}
          </>
        }
        actions={
          <InvoiceToolbar
            id={invoice.id}
            number={invoice.number}
            state={invoice.state}
            hasPdf={Boolean(invoice.pdfFileId)}
            canRegeneratePdf={!invoice.pdfFileId && !invoice.imported}
          />
        }
      />

      {pdfError && (
        <Alert tone="warning" role="alert" title="PDF nije spremljen">
          Faktura je kreirana i broj je dodijeljen, ali PDF nije spremljen: {pdfError}. Otvori meni „⋯“ i klikni „Ponovo generiši PDF“.
        </Alert>
      )}
      {needsReview && <ReviewNotice id={invoice.id} note={invoice.importNote ?? ""} />}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card className="min-w-0 overflow-hidden">
          <div className="grid gap-6 px-5 py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-6">
            <div className="min-w-0">
              <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{foreign ? "Invoice to" : "Račun za"}</p>
              <p className="mt-1.5 font-semibold text-slate-900">{client.name}</p>
              {client.address && <p className="mt-0.5 whitespace-pre-line text-sm text-slate-600">{client.address}</p>}
              {(client.idNumber || client.vatNumber) && (
                <p className="mt-1 text-xs tnum text-slate-500">
                  {client.idNumber && <>ID {client.idNumber}</>}
                  {client.idNumber && client.vatNumber && " · "}
                  {client.vatNumber && <>PDV {client.vatNumber}</>}
                </p>
              )}
            </div>
            <div className={cn("rounded-lg px-4 py-3 sm:min-w-48 sm:text-right", storno ? "bg-slate-100" : "bg-brand-50")}>
              <p className="text-xs font-medium text-slate-600">{storno ? "Stornirana" : "Za plaćanje"}</p>
              <p className={cn("mt-1 text-2xl font-semibold tracking-tight tnum", storno ? "text-slate-400 line-through" : "text-slate-900")}>
                {formatMoney(payable)}
                <span className="ml-1 text-sm font-medium text-slate-500">{foreign ? currency : "BAM"}</span>
              </p>
              {foreign && !storno && <p className="mt-0.5 text-xs tnum text-slate-500">{formatMoney(invoice.amountBamMinor)} BAM u evidenciji</p>}
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-slate-100 bg-slate-50/60 px-5 py-4 sm:grid-cols-4 sm:px-6">
            <Meta label="Datum" value={formatDate(invoice.date)} />
            <Meta label="Rok plaćanja" value={`${invoice.paymentTermDays} dana`} />
            <Meta label="Vrsta" value={foreign ? `Inostrana, ${currency}` : "Domaća, BAM"} />
            <Meta
              label="BF"
              value={
                invoice.bf ??
                (missingBf(invoice) ? (
                  <span className="font-medium text-warning-800">nije unesen</span>
                ) : (
                  <span className="font-normal text-slate-400">–</span>
                ))
              }
            />
            {invoice.deliveryTerms && <Meta label="Uslovi isporuke" value={invoice.deliveryTerms} />}
            {foreign && invoice.whtPercent !== undefined && <Meta label="WHT" value={`${invoice.whtPercent} %`} />}
            {foreign && invoice.rate && <Meta label="Kurs" value={`1 ${currency} = ${invoice.rate.replace(".", ",")} BAM`} />}
          </dl>

          {invoice.items.length > 0 ? (
            <Table stacked>
              <THead>
                <tr>
                  <Th className="pl-5 sm:pl-6">Opis</Th>
                  <Th numeric>Količina</Th>
                  <Th numeric>Jed. cijena</Th>
                  <Th numeric>Bez PDV</Th>
                  <Th numeric>PDV</Th>
                  <Th numeric className="pr-5 sm:pr-6">
                    Ukupno
                  </Th>
                </tr>
              </THead>
              <TBody>
                {invoice.items.map((item, i) => {
                  const amounts = lineAmounts(item);
                  return (
                    <tr key={i} className="align-top">
                      <Td className="whitespace-pre-line pl-5 align-top text-slate-800 sm:pl-6 max-md:mb-1 max-md:w-full">{item.description}</Td>
                      <Td numeric className="align-top max-md:text-xs">
                        <MobileLabel>Kol.</MobileLabel>
                        {String(item.quantity).replace(".", ",")}
                      </Td>
                      <Td numeric className="align-top max-md:text-xs">
                        <MobileLabel>Cijena</MobileLabel>
                        {formatMoney(item.unitPriceMinor)}
                      </Td>
                      <Td numeric className="align-top max-md:text-xs">
                        <MobileLabel>Bez PDV</MobileLabel>
                        {formatMoney(amounts.netMinor)}
                      </Td>
                      <Td numeric className="align-top max-md:text-xs">
                        <MobileLabel>PDV</MobileLabel>
                        {formatMoney(amounts.vatMinor)}
                      </Td>
                      <Td numeric className="pr-5 align-top font-medium text-slate-900 sm:pr-6 max-md:ml-auto">
                        <MobileLabel>Ukupno</MobileLabel>
                        {formatMoney(amounts.totalMinor)}
                      </Td>
                    </tr>
                  );
                })}
              </TBody>
            </Table>
          ) : (
            <p className="px-5 py-4 text-sm text-slate-500 sm:px-6">Uvezena faktura nema stavki; evidentiran je samo iznos.</p>
          )}

          <div className="border-t border-slate-100 px-5 py-4 sm:px-6">
            <dl className="ml-auto max-w-xs">
              {!foreign && <TotalsRow label="Bez PDV-a" value={`${formatMoney(totals.netMinor)} BAM`} />}
              <TotalsRow label="PDV" value={`${formatMoney(totals.vatMinor)} ${currency}`} />
              {foreign && totals.whtMinor !== 0 && (
                <>
                  <TotalsRow label="Iznos fakture" value={`${formatMoney(totals.grossMinor)} ${currency}`} />
                  <TotalsRow label="WHT" value={`−${formatMoney(totals.whtMinor)} ${currency}`} />
                </>
              )}
              {!foreign && <TotalsRow label="Ukupno sa PDV-om" value={`${formatMoney(totals.grossMinor)} BAM`} />}
              <TotalsRow label="Za plaćanje" value={`${formatMoney(payable)} ${foreign ? currency : "BAM"}`} strong />
              {foreign && <TotalsRow label="U evidenciji" value={`${formatMoney(invoice.amountBamMinor)} BAM`} muted />}
            </dl>
            {foreign && invoice.rateNote && <p className="mt-3 text-xs leading-relaxed text-slate-500">{invoice.rateNote}</p>}
            {invoice.imported && invoice.reviewed && invoice.importNote && (
              <p className="mt-3 text-xs text-slate-500">Napomena uvoza (provjereno): {invoice.importNote}</p>
            )}
          </div>
        </Card>

        <aside className="min-w-0 lg:sticky lg:top-6">
          <InvoiceStatus
            id={invoice.id}
            state={invoice.state}
            paymentStatus={invoice.paymentStatus}
            showPayment={showPayment}
            showHandedOver={showHandedOver}
            bf={invoice.bf ?? ""}
            fiscalScan={Boolean(invoice.fiscalScan)}
            handedOver={Boolean(invoice.handedOver)}
            partners={partners.sort((a, b) => a.name.localeCompare(b.name, "bs", { sensitivity: "base" }))}
            partnerId={partners.some((p) => p.id === invoice.partnerId) ? invoice.partnerId : undefined}
            amountBam={invoice.amountBamMinor}
            imported={invoice.imported}
          />
        </aside>
      </div>
    </Page>
  );
}
