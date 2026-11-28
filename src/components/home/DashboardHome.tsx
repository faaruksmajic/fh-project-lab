import Link from "next/link";
import type { ReactNode } from "react";
import { formatBytes } from "@/domain/contracts";
import { dokumenataLabel, personFolderHref } from "@/domain/documents";
import { formatMoney } from "@/domain/money";
import { formatHours, monthLabel, type MonthTotals } from "@/domain/timesheet";
import type { MonthBar, Overview } from "@/services/overview";
import { ActivityFeed } from "../ActivityFeed";
import { fakturaCount, groupedMoney } from "../dashboard/Overview";
import { formatDate } from "../InvoiceTable";
import { PaymentBadge, StateBadge } from "../ui/Badge";
import { Card, CardHeader } from "../ui/Card";
import { cn } from "../ui/cn";
import { PageHeader } from "../ui/PageHeader";
import { StatTile } from "../ui/StatTile";

const longDate = new Intl.DateTimeFormat("bs-BA", { timeZone: "Europe/Sarajevo", weekday: "long", day: "numeric", month: "long", year: "numeric" });

const amountText = (t: MonthTotals) => {
  const amounts = Object.entries(t.amounts) as [string, number][];
  return amounts.length ? amounts.map(([c, m]) => `${formatMoney(m)} ${c}`).join(" + ") : "–";
};

function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="whitespace-nowrap text-sm font-semibold text-brand-600 hover:text-brand-800">
      {children}
    </Link>
  );
}

const QUICK_ICONS: Record<string, ReactNode> = {
  plus: <path d="M10 4v12M4 10h12" strokeLinecap="round" />,
  client: (
    <>
      <circle cx="10" cy="7" r="3" />
      <path d="M4 16c.8-2.6 3.1-4 6-4s5.2 1.4 6 4" strokeLinecap="round" />
    </>
  ),
  contract: <path d="M6 2.5h5.5L15 6v11.5H6zM11.5 2.5V6H15M8.5 10h4M8.5 13h4" strokeLinecap="round" strokeLinejoin="round" />,
  clock: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 6v4.2l2.8 1.8" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  chart: <path d="M4 16V10M8 16V5M12 16v-4M16 16V8" strokeLinecap="round" />,
  list: <path d="M4 5h12M4 10h12M4 15h8" strokeLinecap="round" />,
};

/** One tile of Brze akcije: an icon in a soft square over a short label. */
function QuickLink({ href, icon, label }: { href: string; icon: keyof typeof QUICK_ICONS; label: string }) {
  return (
    <Link
      href={href}
      className="flex flex-col items-start gap-3 rounded-xl bg-slate-50 p-3.5 text-sm font-medium text-slate-800 transition-colors hover:bg-brand-50 hover:text-brand-800"
    >
      <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-lg bg-white text-brand-600 shadow-card">
        <svg viewBox="0 0 20 20" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.75">
          {QUICK_ICONS[icon]}
        </svg>
      </span>
      {label}
    </Link>
  );
}

/** "Horvath Saudi Arabia LLC" -> "HS"; legal suffixes do not count as words. */
function initialsOf(name: string): string {
  const words = name
    .replace(/\b(d\.?o\.?o\.?|llc|ltd|gmbh|doo)\b/gi, "")
    .split(/\s+/)
    .filter((w) => /\p{L}/u.test(w));
  return ((words[0]?.[0] ?? "?") + (words[1]?.[0] ?? "")).toLocaleUpperCase("bs");
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-5 py-10 text-center text-[15px] text-slate-500">{children}</p>;
}

/** Bars per month, one series; the value and count show on hover/focus, and a table carries the same numbers for screen readers. */
function MonthChart({ bars, year }: { bars: MonthBar[]; year: number }) {
  const max = Math.max(...bars.map((b) => b.bamMinor), 1);
  return (
    <div className="px-6 pb-6 pt-6">
      <div className="flex h-52 items-end gap-1.5 sm:gap-2.5" aria-hidden="true">
        {bars.map((b) => (
          <div key={b.key} tabIndex={-1} className="group relative flex h-full flex-1 items-end">
            <div
              className={cn("w-full rounded-md transition-colors", b.bamMinor > 0 ? "bg-brand-400 group-hover:bg-brand-600" : "bg-slate-100")}
              style={{ height: b.bamMinor > 0 ? `${Math.max((b.bamMinor / max) * 100, 3)}%` : "6px" }}
            />
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-2 text-[13px] text-white shadow-pop group-hover:block">
              <span className="block font-medium">{b.title}</span>
              <span className="tnum block">{groupedMoney(b.bamMinor)} BAM</span>
              <span className="block text-slate-300">{fakturaCount(b.count)}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1.5 sm:gap-2" aria-hidden="true">
        {bars.map((b) => (
          <span key={b.key} className="flex-1 text-center text-[13px] text-slate-500">
            {b.label}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Fakturisano po mjesecima {year}</caption>
        <thead>
          <tr>
            <th>Mjesec</th>
            <th>Iznos BAM</th>
            <th>Broj faktura</th>
          </tr>
        </thead>
        <tbody>
          {bars.map((b) => (
            <tr key={b.key}>
              <td>{b.title}</td>
              <td>{formatMoney(b.bamMinor)}</td>
              <td>{b.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function change(now: number, before: number): string | undefined {
  if (before === 0) return undefined;
  const pct = Math.round(((now - before) / before) * 100);
  return `${pct >= 0 ? "+" : ""}${pct}% u odnosu na isti period prošle godine`;
}

export function DashboardHome({ overview, userName, isAdmin }: { overview: Overview; userName: string; isAdmin: boolean }) {
  const { invoices, contracts, hours, documents, partners, activity } = overview;
  const totalHours = hours ? Math.round(hours.rows.reduce((s, r) => s + r.hours, 0) * 100) / 100 : 0;
  const nothing = !invoices && !contracts && !hours && !documents && !partners && !activity;

  return (
    <>
      <PageHeader
        title={`Zdravo, ${userName.split(" ")[0]}`}
        eyebrow={longDate.format(new Date(`${overview.today}T12:00:00Z`))}
      />

      {nothing && <Empty>Još nemate pristup nijednoj sekciji s podacima.</Empty>}

      {invoices && (
        <div className="grid gap-5 lg:grid-cols-3">
          {/* The hero: this year's invoicing, the number and its months together. */}
          <Card className="lg:col-span-2">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 px-6 pt-6">
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-600">Fakturisano {invoices.year}</p>
                <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
                  <span className="tnum text-[2.5rem] font-bold leading-none tracking-[-0.03em] text-slate-900 sm:text-[3rem]">{groupedMoney(invoices.invoicedMinor)}</span>{" "}
                  <span className="text-base font-semibold text-slate-500">BAM</span>
                </p>
                <p className="mt-2 text-sm text-slate-500">{change(invoices.invoicedMinor, invoices.lastYearToDateMinor) ?? fakturaCount(invoices.count)}</p>
              </div>
              <MoreLink href="/evidencija">Evidencija</MoreLink>
            </div>
            <MonthChart bars={invoices.bars} year={invoices.year} />
          </Card>

          <div className="grid content-start gap-5">
            <StatTile tone="peach" label="Neplaćeno" value={groupedMoney(invoices.unpaidMinor)} unit="BAM" note={fakturaCount(invoices.unpaidCount)} />
            <Card>
              <CardHeader title="Brze akcije" />
              <div className="grid grid-cols-2 gap-2.5 px-5 pb-5">
                <QuickLink href="/fakture/nova" icon="plus" label="Nova faktura" />
                <QuickLink href="/klijenti" icon="client" label="Klijenti" />
                {contracts ? <QuickLink href="/ugovori" icon="contract" label="Ugovori" /> : <QuickLink href="/evidencija" icon="chart" label="Evidencija" />}
                {hours ? <QuickLink href="/timesheet" icon="clock" label="Timesheet" /> : <QuickLink href="/" icon="list" label="Sve fakture" />}
              </div>
            </Card>
          </div>
        </div>
      )}

      {!invoices && (contracts || hours || documents) && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {contracts && <StatTile label="Aktivni ugovori" value={contracts.active} note={`od ukupno ${contracts.total}`} />}
          {hours && <StatTile label={`Sati, ${monthLabel(hours.month)}`} value={formatHours(totalHours)} note={isAdmin ? `${hours.rows.length} osoba` : "Vaši sati"} />}
          {documents && <StatTile label="Dokumenti" value={documents.total} note={`${documents.people} osoba`} />}
        </div>
      )}

      {invoices && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card className="overflow-hidden lg:col-span-2">
            <CardHeader title="Nedavno izdane fakture" actions={<MoreLink href="/">Sve fakture</MoreLink>} />
            {invoices.recent.length === 0 ? (
              <Empty>Još nema faktura. Napravi prvu preko dugmeta Nova faktura.</Empty>
            ) : (
              <ul>
                {invoices.recent.map((i) => (
                  <li key={i.id} className="border-t border-slate-100 first:border-t-0">
                    <Link href={`/fakture/${encodeURIComponent(i.id)}`} className="flex items-center gap-3.5 px-5 py-3 transition-colors hover:bg-brand-50/60">
                      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-[13px] font-semibold text-brand-700">
                        {initialsOf(i.client.name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium text-slate-900">{i.client.name}</span>
                        <span className="tnum block text-[13px] text-slate-500">
                          {i.number} · {formatDate(i.date)}
                        </span>
                      </span>
                      <span className="hidden w-24 sm:block">
                        <StateBadge state={i.state} />
                      </span>
                      <span className="hidden w-28 md:block">
                        <PaymentBadge status={i.paymentStatus} />
                      </span>
                      <span className="tnum w-28 shrink-0 text-right text-[15px] font-semibold text-slate-900">{formatMoney(i.amountBamMinor)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title={`Top klijenti ${invoices.year}`} description={`${invoices.clients} klijenata ukupno`} />
            {invoices.topClients.length === 0 ? (
              <Empty>Ove godine još nema faktura.</Empty>
            ) : (
              <ol className="space-y-4 px-5 pb-5 pt-1">
                {invoices.topClients.map((c) => {
                  const share = invoices.invoicedMinor ? c.amountMinor / invoices.invoicedMinor : 0;
                  return (
                    <li key={c.name}>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate text-[15px] font-medium text-slate-900">{c.name}</span>
                        <span className="tnum shrink-0 text-[15px] font-semibold text-slate-900">{groupedMoney(c.amountMinor)}</span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-brand-50" aria-hidden="true">
                        <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.round(share * 100)}%` }} />
                      </div>
                      <span className="tnum mt-1.5 block text-[13px] text-slate-500">
                        {fakturaCount(c.count)} · {Math.round(share * 100)}%
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {activity && (
          <Card className="overflow-hidden">
            <CardHeader title="Posljednje izmjene" description="Ko je šta uradio, u svim sekcijama." actions={<MoreLink href="/logovi">Svi logovi</MoreLink>} />
            {activity.length === 0 ? <Empty>Još nema zabilježenih izmjena.</Empty> : <ActivityFeed events={activity} compact />}
          </Card>
        )}

        {hours && (
          <Card>
            <CardHeader
              title={`Sati, ${monthLabel(hours.month)}`}
              description={isAdmin ? "Po osobi, iz sihterica." : "Vaša sihterica ovaj mjesec."}
              actions={<MoreLink href="/timesheet">Timesheet</MoreLink>}
            />
            {hours.rows.length === 0 ? (
              <Empty>Niko nema pristup Timesheetu.</Empty>
            ) : (
              <ul className="divide-y divide-slate-100">
                {hours.rows.map((r) => (
                  <li key={r.userId}>
                    <Link href={`/timesheet?korisnik=${encodeURIComponent(r.userId)}&mjesec=${hours.month}`} className="flex items-center gap-3 px-5 py-3 text-[15px] transition-colors hover:bg-brand-50/60">
                      <span className="min-w-0 flex-1 truncate text-slate-900">{r.name}</span>
                      <span className="tnum w-16 text-right font-medium text-slate-900">{formatHours(r.hours)} h</span>
                      <span className="tnum w-32 text-right text-slate-500">{amountText(r)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {contracts && (
          <Card>
            <CardHeader title="Ugovori koji ističu" description="Aktivni ugovori kojima je kraj u narednih 60 dana." actions={<MoreLink href="/ugovori">Ugovori</MoreLink>} />
            {contracts.ending.length === 0 ? (
              <Empty>Nijedan ugovor ne ističe uskoro.</Empty>
            ) : (
              <ul className="divide-y divide-slate-100">
                {contracts.ending.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-5 py-3 text-[15px]">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-slate-900">{c.title}</span>
                      <span className="block text-[13px] text-slate-500">{c.person?.name}</span>
                    </span>
                    <span className={cn("tnum shrink-0 text-right text-[13px]", c.daysLeft <= 14 ? "font-medium text-warning-800" : "text-slate-500")}>
                      {formatDate(c.endDate!)}
                      <span className="block">{c.daysLeft === 0 ? "ističe danas" : `za ${c.daysLeft} dana`}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {partners && partners.length > 0 && (
          <Card>
            <CardHeader title="Saldo partnera" description="Pozitivno: firma još duguje partneru." actions={<MoreLink href="/obracun">Obračun</MoreLink>} />
            <ul className="divide-y divide-slate-100">
              {partners.map((p) => (
                <li key={p.id}>
                  <Link href={`/obracun/${encodeURIComponent(p.id)}`} className="flex items-center justify-between gap-3 px-5 py-3 text-[15px] transition-colors hover:bg-brand-50/60">
                    <span className="text-slate-900">{p.name}</span>
                    <span className="tnum font-medium text-slate-900">{groupedMoney(p.saldo)} BAM</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {documents && (
          <Card>
            <CardHeader title="Nedavno dodani dokumenti" description={`${dokumenataLabel(documents.total)} · ${documents.people} osoba`} actions={<MoreLink href="/dokumenti">Dokumenti</MoreLink>} />
            {documents.recent.length === 0 ? (
              <Empty>Još nema dokumenata.</Empty>
            ) : (
              <ul className="divide-y divide-slate-100">
                {documents.recent.map((d) => (
                  <li key={d.id}>
                    <Link href={personFolderHref(d.personId)} className="flex items-center gap-3 px-5 py-3 text-[15px] transition-colors hover:bg-brand-50/60">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-slate-900">{d.title}</span>
                        <span className="block truncate text-[13px] text-slate-500">
                          {[d.personName, d.category, formatBytes(d.file.size)].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="tnum shrink-0 text-[13px] text-slate-500">{formatDate(d.createdAt.slice(0, 10))}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>
    </>
  );
}
