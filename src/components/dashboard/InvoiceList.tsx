import Link from "next/link";
import { formatMoney } from "@/domain/money";
import type { Invoice } from "@/domain/types";
import { MONTHS, missingBf } from "@/services/dashboard";
import { HandedOverToggle } from "../HandedOverToggle";
import { formatDate } from "../InvoiceTable";
import { MissingBfBadge, PaymentBadge, StateBadge } from "../ui/Badge";
import { cn } from "../ui/cn";

/** Soft tints for the client avatars; a client always gets the same one. */
const AVATAR_TINTS = [
  "bg-[#e3ecfb] text-[#1f4fa3]",
  "bg-[#e2f4ee] text-[#16714f]",
  "bg-[#fbeee0] text-[#a05a12]",
  "bg-[#efe7fb] text-[#6a3fb5]",
  "bg-[#fde8ec] text-[#b4334f]",
  "bg-[#e0f2f7] text-[#1b6f86]",
  "bg-[#eeeef0] text-[#4b5563]",
];

function hash(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** "Lupon Technologies d.o.o." -> "LT"; legal suffixes do not count as words. */
export function initials(name: string): string {
  const words = name
    .replace(/\b(d\.?o\.?o\.?|llc|ltd|inc|gmbh|a\.?d\.?)\b/gi, "")
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w));
  return (words.length >= 2 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
}

function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold tracking-tight",
        AVATAR_TINTS[hash(name.toLowerCase()) % AVATAR_TINTS.length],
      )}
    >
      {initials(name)}
    </span>
  );
}

type Group = { key: string; title: string; rows: Invoice[]; totalMinor: number };

/** Consecutive rows of the same month form one group, so the list keeps its order. */
function groupByMonth(rows: Invoice[]): Group[] {
  const groups: Group[] = [];
  for (const inv of rows) {
    const key = inv.date.slice(0, 7);
    let g = groups.at(-1);
    if (!g || g.key !== key) {
      g = { key, title: `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`, rows: [], totalMinor: 0 };
      groups.push(g);
    }
    g.rows.push(inv);
    if (inv.state !== "Stornirana") g.totalMinor += inv.amountBamMinor;
  }
  return groups;
}

/**
 * The register as an inset grouped list (Apple Settings style): a heading and
 * subtotal per month, then one row per invoice with the client's avatar, the
 * amount on the right and the states as small pills. The whole row opens the
 * invoice; the handover toggle stays its own control.
 */
export function InvoiceList({ rows, showPayment, showHandedOver }: { rows: Invoice[]; showPayment: boolean; showHandedOver: boolean }) {
  return (
    <div data-invoice-list className="space-y-6">
      {groupByMonth(rows).map((g) => (
        <section key={g.key} aria-label={g.title}>
          <div className="mb-2 flex items-baseline justify-between px-1">
            <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-slate-900">{g.title}</h2>
            <p className="tnum text-[13px] text-slate-500">{formatMoney(g.totalMinor)} BAM</p>
          </div>
          <ul className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl bg-white shadow-card">
            {g.rows.map((inv) => {
              const storno = inv.state === "Stornirana";
              const noBf = missingBf(inv);
              return (
                <li key={inv.id} className="group relative flex items-center gap-3.5 px-4 py-3 transition-colors hover:bg-black/[0.02] sm:px-5">
                  <Avatar name={inv.client.name} />
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/fakture/${inv.id}`}
                      className="block truncate text-[15px] font-semibold tracking-[-0.01em] text-slate-900 outline-none after:absolute after:inset-0 focus-visible:after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-brand-500"
                    >
                      <span className={storno ? "text-slate-400 line-through decoration-slate-300" : undefined}>{inv.client.name}</span>
                    </Link>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-slate-500">
                      <span className="tnum font-medium text-brand-700">{inv.number}</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="tnum">{formatDate(inv.date)}</span>
                      {inv.bf && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="tnum">BF {inv.bf}</span>
                        </>
                      )}
                      {/* On phones the pills sit under the name; on wider screens they get their own column. */}
                      <span className="flex flex-wrap gap-x-3 gap-y-1 md:hidden">
                        {inv.state !== "Poslana" && <StateBadge state={inv.state} />}
                        {showPayment && !storno && inv.paymentStatus !== "Plaćena" && <PaymentBadge status={inv.paymentStatus} />}
                        {noBf && <MissingBfBadge />}
                        {showHandedOver && !storno && (
                          <span className="relative z-10 sm:hidden">
                            <HandedOverToggle id={inv.id} number={inv.number} handedOver={Boolean(inv.handedOver)} />
                          </span>
                        )}
                      </span>
                    </p>
                  </div>
                  <div className="hidden w-56 shrink-0 flex-wrap justify-end gap-x-4 gap-y-1 md:flex">
                    <StateBadge state={inv.state} />
                    {showPayment && !storno && <PaymentBadge status={inv.paymentStatus} />}
                    {noBf && <MissingBfBadge />}
                  </div>
                  <p className={cn("tnum w-28 shrink-0 text-right text-[15px] tracking-[-0.01em]", storno ? "text-slate-400" : "font-semibold text-slate-900")}>
                    {formatMoney(inv.amountBamMinor)}
                    <span className="ml-1 text-xs font-normal text-slate-400">BAM</span>
                  </p>
                  {showHandedOver && (
                    <div className="relative z-10 hidden w-20 shrink-0 justify-end sm:flex">
                      {!storno && <HandedOverToggle id={inv.id} number={inv.number} handedOver={Boolean(inv.handedOver)} />}
                    </div>
                  )}
                  <svg viewBox="0 0 20 20" className="hidden size-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 sm:block" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="m8 5 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
