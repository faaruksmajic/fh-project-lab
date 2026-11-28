import { DashboardFilters, type FilterValues } from "@/components/dashboard/DashboardFilters";
import { fakturaCount, Overview } from "@/components/dashboard/Overview";
import { InvoiceList } from "@/components/dashboard/InvoiceList";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Page } from "@/components/ui/Page";
import { buildDashboard, paymentParamOf, parseDashboardFilters } from "@/services/dashboard";
import { storeForPage } from "@/app/withStore";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function EmptyRegister() {
  return (
    <EmptyState
      icon={
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <path d="M4 4v16h16M8 12h8M8 8h5M8 16h8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      }
      title="Evidencija je prazna"
      description="Prvo uvezi postojeću historiju faktura iz datoteke Brojevi faktura.xlsx; nove fakture dobijaju brojeve tek nakon toga."
      action={
        <ButtonLink href="/uvoz" variant="primary">
          Uvezi historiju
        </ButtonLink>
      }
    />
  );
}

export default async function Home({ searchParams }: Props) {
  const params = await searchParams;
  const store = await storeForPage();
  const [invoices, { showPayment, showHandedOver }] = await Promise.all([store.listInvoices(), store.getSettings()]);
  const currentYear = new Date().getFullYear();
  const filters = parseDashboardFilters(params, currentYear);
  // A hidden filter must not keep narrowing the list from an old link.
  if (!showPayment) delete filters.payment;
  if (!showHandedOver) delete filters.handedOver;
  const view = buildDashboard(invoices, filters, currentYear);

  const values: FilterValues = {
    godina: filters.year === "all" ? "sve" : String(filters.year),
    klijent: filters.client ?? "",
    placanje: filters.payment ? paymentParamOf(filters.payment) : "",
    predaja: filters.handedOver === undefined ? "" : filters.handedOver ? "predate" : "nepredate",
    bezbf: filters.missingBf,
    provjera: filters.review,
  };

  return (
    <Page className="space-y-8">
      {/* Large title on the canvas; the overview card below carries the numbers. */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-slate-500">
            {new Intl.DateTimeFormat("bs-BA", { weekday: "long", day: "numeric", month: "long" }).format(new Date())}
          </p>
          <h1 className="mt-0.5 text-[1.75rem] font-bold leading-tight tracking-[-0.025em] text-slate-900 sm:text-[2.125rem]">FH Project Lab</h1>
        </div>
        {!view.registerEmpty && (
          <ButtonLink href="/fakture/nova" variant="primary" size="lg">
            <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M10 4v12M4 10h12" strokeLinecap="round" />
            </svg>
            Nova faktura
          </ButtonLink>
        )}
      </header>

      {view.registerEmpty ? (
        <EmptyRegister />
      ) : (
        <>
          <Overview view={view} filters={filters} showPayment={showPayment} />

          <section aria-label="Lista faktura" className="space-y-4">
            {/* Remount on every URL change so the controls always show the filters in effect. */}
            <DashboardFilters
              key={JSON.stringify(values)}
              values={values}
              years={view.years}
              clients={view.clients}
              currentYear={currentYear}
              showPayment={showPayment}
              showHandedOver={showHandedOver}
              shown={fakturaCount(view.rows.length)}
            />
            {view.rows.length === 0 ? (
              <EmptyState
                compact
                as="p"
                title="Nema faktura za odabrane filtere."
                description="Promijeni godinu ili klijenta, ili poništi filtere."
                action={
                  <ButtonLink href="/" variant="secondary" size="sm">
                    Poništi filtere
                  </ButtonLink>
                }
              />
            ) : (
              <InvoiceList rows={view.rows} showPayment={showPayment} showHandedOver={showHandedOver} />
            )}
          </section>
        </>
      )}
    </Page>
  );
}
