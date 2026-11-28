import Link from "next/link";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/EmptyState";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatTile } from "@/components/ui/StatTile";
import { Table, TableContainer, TBody, Td, Th, THead } from "@/components/ui/Table";
import { formatMoney } from "@/domain/money";
import { buildAnalytics } from "@/services/analytics";
import type { YearFilter } from "@/services/dashboard";
import { storeForPage } from "@/app/withStore";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ godina?: string }> };

function parseYear(value: string | undefined, currentYear: number): YearFilter {
  if (value === "sve") return "all";
  return value && /^\d{4}$/.test(value) ? Number(value) : currentYear;
}

const bam = (minor: number) => `${formatMoney(minor)} BAM`;

/** 1 faktura, 2–4 fakture, 5+ faktura (and 11–14 faktura). */
function invoiceWord(n: number): string {
  const last = n % 10;
  const lastTwo = n % 100;
  if (last === 1 && lastTwo !== 11) return "faktura";
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return "fakture";
  return "faktura";
}

/** Year selector as links, in one row above the numbers. */
function YearTabs({ years, selected }: { years: number[]; selected: YearFilter }) {
  const options: Array<{ value: YearFilter; label: string; href: string }> = [
    ...years.map((y) => ({ value: y as YearFilter, label: String(y), href: `/evidencija?godina=${y}` })),
    { value: "all", label: "Sve godine", href: "/evidencija?godina=sve" },
  ];
  return (
    <nav aria-label="Godina" className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-card sm:w-fit">
      {options.map((o) => {
        const active = o.value === selected;
        return (
          <Link
            key={o.label}
            href={o.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium tnum transition-colors",
              active ? "bg-brand-50 text-brand-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            {o.label}
          </Link>
        );
      })}
    </nav>
  );
}

export default async function EvidencijaPage({ searchParams }: Props) {
  const { godina } = await searchParams;
  const store = await storeForPage();
  const currentYear = new Date().getFullYear();
  const [invoices, { showPayment }] = await Promise.all([store.listInvoices(), store.getSettings()]);
  const a = buildAnalytics(invoices, parseYear(godina, currentYear), currentYear);
  const period = a.year === "all" ? "sve godine" : `${a.year}.`;

  if (a.registerEmpty) {
    return (
      <Page>
        <PageHeader title="Evidencija" />
        <EmptyState
          title="Evidencija je prazna"
          description="Prvo uvezi historiju faktura; analitika se računa iz evidencije."
          action={
            <ButtonLink href="/uvoz" variant="primary">
              Uvezi historiju
            </ButtonLink>
          }
        />
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader title="Evidencija" description={`Fakturisano po godinama i po klijentima${showPayment ? ", s naplatom" : ""}. Iznosi su u BAM. Uračunate su samo fakture s fiskalnim računom (unesen BF), bez storniranih.`} />

      <YearTabs years={a.years} selected={a.year} />

      {a.withoutBfCount > 0 && (
        <Alert
          tone="warning"
          title={`Bez BF-a, nije uračunato: ${a.withoutBfCount} ${invoiceWord(a.withoutBfCount)}, ${bam(a.withoutBfMinor)}`}
        >
          U evidenciju ulaze samo fakture s fiskalnim računom. Kad na fakturi upišeš BF, uračunava se.
        </Alert>
      )}

      <section aria-label="Pokazatelji" className={cn("grid grid-cols-2 gap-3 sm:gap-4", showPayment ? "xl:grid-cols-4" : "sm:grid-cols-3")}>
        <StatTile label="Fakturisano" value={formatMoney(a.invoicedMinor)} unit="BAM" note={period === "sve godine" ? "Sve godine" : `Godina ${period}`} />
        <StatTile
          label="Broj faktura"
          value={a.count}
          note={a.stornoCount > 0 ? `Bez storniranih (stornirano: ${a.stornoCount})` : "Bez storniranih"}
        />
        <StatTile label="Prosjek po fakturi" value={formatMoney(a.averageMinor)} unit="BAM" note={`Fakturisano ÷ broj faktura`} />
        {showPayment && (
          <StatTile
            label="Nenaplaćeno"
            value={formatMoney(a.unpaidMinor)}
            unit="BAM"
            note={a.unpaidCount === 0 ? "Sve je naplaćeno" : `Faktura: ${a.unpaidCount}`}
          />
        )}
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={`Po klijentu, ${period}`} />
          <CardBody>
            {a.byClient.length === 0 ? (
              <p className="text-sm text-slate-500">Nema faktura u ovom periodu.</p>
            ) : (
              <ul className="space-y-4">
                {a.byClient.map((c) => (
                  <li key={c.name}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate font-medium text-slate-800">{c.name}</span>
                      <span className="tnum shrink-0 font-medium text-slate-900">{bam(c.amountMinor)}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-3">
                      <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.max(c.share * 100, 1)}%` }} />
                      </div>
                      <span className="tnum w-28 shrink-0 text-right text-xs text-slate-500">
                        {Math.round(c.share * 100)} % · {c.count} {invoiceWord(c.count)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Po godinama" />
          <TableContainer className="rounded-none border-0 shadow-none">
            <Table stacked>
              <THead>
                <tr>
                  <Th className="pl-5">Godina</Th>
                  <Th numeric>Faktura</Th>
                  <Th numeric>Fakturisano</Th>
                  <Th numeric className={showPayment ? undefined : "pr-5"}>
                    Prosjek
                  </Th>
                  {showPayment && (
                    <Th numeric className="pr-5">
                      Nenaplaćeno
                    </Th>
                  )}
                </tr>
              </THead>
              <TBody>
                {a.byYear.map((y) => (
                  <tr key={y.year} className={y.year === a.year ? "bg-brand-50/50" : undefined}>
                    <Td className="tnum pl-5 font-medium text-slate-900 max-md:order-1">
                      <Link href={`/evidencija?godina=${y.year}`} className="underline-offset-2 hover:underline">
                        {y.year}.
                      </Link>
                    </Td>
                    <Td numeric className="max-md:order-3 max-md:basis-full max-md:text-left max-md:text-xs max-md:text-slate-500">
                      <span className="md:hidden">Faktura: </span>
                      {y.count}
                    </Td>
                    <Td numeric className="font-medium text-slate-900 max-md:order-2 max-md:ml-auto">
                      {bam(y.amountMinor)}
                    </Td>
                    <Td numeric className={cn("max-md:order-4 max-md:text-xs max-md:text-slate-500", !showPayment && "pr-5")}>
                      <span className="md:hidden">Prosjek </span>
                      {bam(y.averageMinor)}
                    </Td>
                    {showPayment && (
                      <Td numeric className={cn("pr-5 max-md:order-5 max-md:text-xs", y.unpaidMinor > 0 ? "text-warning-800" : "text-slate-500")}>
                        <span className="md:hidden">· nenaplaćeno </span>
                        {bam(y.unpaidMinor)}
                      </Td>
                    )}
                  </tr>
                ))}
              </TBody>
            </Table>
          </TableContainer>
        </Card>
      </div>
    </Page>
  );
}
