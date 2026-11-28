import Link from "next/link";
import type { ReactNode } from "react";
import { formatMoney } from "@/domain/money";
import type { DashboardFilters, DashboardView } from "@/services/dashboard";
import { cn } from "../ui/cn";

/** "1 faktura", "3 fakture", "12 faktura". */
export function fakturaCount(n: number): string {
  const few = n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14);
  return `${n} ${few ? "fakture" : "faktura"}`;
}

/** "84630,05" -> "84 630,05": thin-space thousands for large headline figures only. */
export function groupedMoney(minor: number): string {
  const [int, dec] = formatMoney(minor).split(",");
  return `${int.replace(/\B(?=(\d{3})+(?!\d))/g, " ")},${dec}`;
}

/** A settings-style row: label and value, chevron, the whole row is the link. */
function StatRow({
  href,
  label,
  value,
  note,
  tone,
  active,
}: {
  href: string;
  label: string;
  value: ReactNode;
  note: string;
  tone: "attention" | "done" | "neutral";
  active: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn(
        "group flex items-center gap-3 rounded-xl px-3 py-3 transition-[background-color,transform] duration-150 ease-out active:scale-[0.985] motion-reduce:active:scale-100",
        active ? "bg-brand-50" : "hover:bg-black/[0.035]",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-full",
          tone === "attention" ? "bg-warning-50 text-warning-700" : tone === "done" ? "bg-success-50 text-success-700" : "bg-brand-50 text-brand-700",
        )}
      >
        <svg viewBox="0 0 20 20" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2">
          {tone === "done" ? (
            <path d="M5 10.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
          ) : tone === "attention" ? (
            <path d="M10 6v5m0 3h.01" strokeLinecap="round" />
          ) : (
            <path d="M10 5v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
          )}
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium text-slate-500">{label}</span>
        <span className="block truncate text-[17px] font-semibold tracking-[-0.015em] text-slate-900">{value}</span>
        <span className="block truncate text-xs text-slate-500">{note}</span>
      </span>
      <svg viewBox="0 0 20 20" className="size-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="m8 5 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Link>
  );
}

/**
 * The headline card: what was invoiced in the selected period with a bar per
 * month (or per year), and beside it the two things still to do, each a row
 * that narrows the list below.
 */
export function Overview({ view, filters, showPayment }: { view: DashboardView; filters: DashboardFilters; showPayment: boolean }) {
  const allYears = filters.year === "all";
  const yearLabel = allYears ? "sve godine" : String(filters.year);
  const unpaidOnly = filters.payment === "Nije plaćena" && allYears && !filters.client && !filters.missingBf;
  const missingOnly = filters.missingBf && allYears && !filters.client && !filters.payment;
  const max = Math.max(1, ...view.chart.map((b) => b.bamMinor));
  const now = new Date();
  const currentKey = allYears ? String(now.getFullYear()) : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const best = view.chart.reduce((top, b) => (b.bamMinor > top.bamMinor ? b : top), view.chart[0]);

  return (
    <section aria-label="Pregled" className="grid overflow-hidden rounded-[22px] bg-white shadow-card lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 p-5 sm:p-7">
        <p className="text-[13px] font-medium text-slate-500">Fakturisano · {yearLabel}</p>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
          <span className="tnum text-[2.5rem] font-semibold leading-none tracking-[-0.035em] text-slate-900 sm:text-[3.25rem]">
            {groupedMoney(view.invoicedBamMinor)}
          </span>{" "}
          <span className="text-lg font-medium text-slate-400">BAM</span>
        </p>
        <p className="mt-2 text-[13px] text-slate-500">
          {fakturaCount(view.invoicedCount)}, bez storniranih
          {best && best.bamMinor > 0 && (
            <>
              {" · "}najjači {allYears ? "godina" : "mjesec"}: <span className="font-medium text-slate-700">{best.title}</span>
            </>
          )}
        </p>

        {/* Bars scale to the best period; the current month (or year) is drawn solid. */}
        <div className="mt-7 flex h-36 items-end gap-1.5 sm:gap-2.5" role="list" aria-label={`Fakturisano po ${allYears ? "godinama" : "mjesecima"}`}>
          {view.chart.map((b) => {
            const pct = (b.bamMinor / max) * 100;
            const current = b.key === currentKey;
            return (
              <div key={b.key} role="listitem" className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2">
                <span className="pointer-events-none absolute -top-7 z-10 hidden whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white shadow-pop group-hover:block">
                  {b.title}: {groupedMoney(b.bamMinor)} BAM · {fakturaCount(b.count)}
                </span>
                <span className="sr-only">
                  {b.title}: {formatMoney(b.bamMinor)} BAM
                </span>
                <div className="flex w-full flex-1 items-end">
                  <div
                    className={cn(
                      "w-full rounded-t-md rounded-b-sm transition-[height,background-color] duration-300 ease-out",
                      b.bamMinor === 0 ? "bg-slate-100" : current ? "bg-brand-700" : "bg-brand-200 group-hover:bg-brand-400",
                    )}
                    style={{ height: b.bamMinor === 0 ? "4px" : `max(6px, ${pct}%)` }}
                  />
                </div>
                <span className={cn("text-[11px] font-medium", current ? "text-slate-900" : "text-slate-400")}>{b.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-1 border-t border-black/[0.06] p-3 sm:p-4 lg:border-l lg:border-t-0">
        <p className="px-3 pb-1 pt-2 text-[13px] font-semibold text-slate-900">Za uraditi</p>
        {showPayment && (
          <StatRow
            href="/?godina=sve&placanje=neplacena"
            label="Nenaplaćeno"
            value={`${groupedMoney(view.unpaidBamMinor)} BAM`}
            note={view.unpaidCount === 0 ? "Sve je naplaćeno" : `${fakturaCount(view.unpaidCount)} iz svih godina`}
            tone={view.unpaidCount === 0 ? "done" : "neutral"}
            active={unpaidOnly}
          />
        )}
        <StatRow
          href="/?godina=sve&bezbf=1"
          label="Bez BF-a"
          value={view.missingBfCount === 0 ? "Sve upisano" : fakturaCount(view.missingBfCount)}
          note={view.missingBfCount === 0 ? "Svi fiskalni brojevi su upisani" : "Nedostaje broj fiskalnog računa"}
          tone={view.missingBfCount === 0 ? "done" : "attention"}
          active={missingOnly}
        />
        {view.reviewCount > 0 && (
          <StatRow
            href="/?godina=sve&provjera=1"
            label="Za provjeru"
            value={fakturaCount(view.reviewCount)}
            note="Uvezene, još nisu provjerene"
            tone="attention"
            active={filters.review}
          />
        )}
      </div>
    </section>
  );
}
