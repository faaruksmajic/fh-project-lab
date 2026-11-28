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
    <Link href={href} className="whitespace-nowrap text-xs font-medium text-brand-700 hover:underline">
      {children}
    </Link>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-5 py-8 text-center text-sm text-slate-500">{children}</p>;
}

/** Bars per month, one series; the value and count show on hover/focus, and a table carries the same numbers for screen readers. */
function MonthChart({ bars, year }: { bars: MonthBar[]; year: number }) {
  const max = Math.max(...bars.map((b) => b.bamMinor), 1);
  return (
    <div className="px-5 pb-5 pt-4">
      <div className="flex h-44 items-end gap-1.5 border-b border-slate-200 sm:gap-2" aria-hidden="true">
        {bars.map((b) => (
          <div key={b.key} tabIndex={-1} className="group relative flex h-full flex-1 items-end">
            <div
              className={cn("w-full rounded-t-[4px] transition-colors", b.bamMinor > 0 ? "bg-brand-600 group-hover:bg-brand-800" : "bg-slate-100")}
              style={{ height: b.bamMinor > 0 ? `${Math.max((b.bamMinor / max) * 100, 2)}%` : "2px" }}
            />
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs text-white shadow-lg group-hover:block">
              <span className="block font-medium">{b.title}</span>
              <span className="tnum block">{groupedMoney(b.bamMinor)} BAM</span>
              <span className="block text-slate-300">{fakturaCount(b.count)}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1.5 sm:gap-2" aria-hidden="true">
        {bars.map((b) => (
          <span key={b.key} className="flex-1 text-center text-[11px] text-slate-500">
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
        eyebrow={longDate.format(new Date(`${overview.today}T12:00:00Z`))}
        title={`Zdravo, ${userName.split(" ")[0]}`}
        description="Pregled svega na jednom mjestu: fakture, ugovori, sati, dokumenti i posljednje izmjene."
      />

      {nothing && <Empty>Još nemate pristup nijednoj sekciji s podacima.</Empty>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {invoices && (
          <StatTile
            label={`Fakturisano ${invoices.year}`}
            value={groupedMoney(invoices.invoicedMinor)}
            unit="BAM"
            note={change(invoices.invoicedMinor, invoices.lastYearToDateMinor) ?? fakturaCount(invoices.count)}
          />
        )}
        {invoices && <StatTile label="Neplaćeno" value={groupedMoney(invoices.unpaidMinor)} unit="BAM" note={fakturaCount(invoices.unpaidCount)} />}
        {contracts && <StatTile label="Aktivni ugovori" value={contracts.active} note={`od ukupno ${contracts.total}`} />}
        {hours && <StatTile label={`Sati, ${monthLabel(hours.month)}`} value={formatHours(totalHours)} note={isAdmin ? `${hours.rows.length} osoba` : "Vaši sati"} />}
        {documents && !hours && <StatTile label="Dokumenti" value={documents.total} note={`${documents.people} osoba`} />}
      </div>

      {invoices && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader
              title={`Fakturisano po mjesecima, ${invoices.year}`}
              description={`${fakturaCount(invoices.count)} · ${invoices.clients} klijenata ukupno${invoices.withoutBfCount ? ` · ${invoices.withoutBfCount} bez BF` : ""}`}
              actions={<MoreLink href="/evidencija">Evidencija →</MoreLink>}
            />
            <MonthChart bars={invoices.bars} year={invoices.year} />
          </Card>
          <Card>
            <CardHeader title={`Top klijenti ${invoices.year}`} />
            {invoices.topClients.length === 0 ? (
              <Empty>Ove godine još nema faktura.</Empty>
            ) : (
              <ol className="divide-y divide-slate-100">
                {invoices.topClients.map((c, i) => {
                  const share = invoices.invoicedMinor ? c.amountMinor / invoices.invoicedMinor : 0;
                  return (
                    <li key={c.name} className="px-5 py-3 text-sm">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 truncate text-slate-900">
                          <span className="mr-1.5 text-slate-400">{i + 1}.</span>
                          {c.name}
                        </span>
                        <span className="tnum shrink-0 font-medium text-slate-900">{groupedMoney(c.amountMinor)}</span>
                      </div>
                      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                        <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.round(share * 100)}%` }} />
                      </div>
                      <span className="mt-1 block text-xs text-slate-500">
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

      <div className="grid gap-4 lg:grid-cols-2">
        {invoices && (
          <Card>
            <CardHeader title="Nedavno izdane fakture" description="Posljednje upisane u evidenciju." actions={<MoreLink href="/">Sve fakture →</MoreLink>} />
            {invoices.recent.length === 0 ? (
              <Empty>Još nema faktura.</Empty>
            ) : (
              <ul className="divide-y divide-slate-100">
                {invoices.recent.map((i) => (
                  <li key={i.id}>
                    <Link href={`/fakture/${encodeURIComponent(i.id)}`} className="flex items-center gap-3 px-5 py-2.5 text-sm hover:bg-slate-50">
                      <span className="tnum w-20 shrink-0 font-medium text-brand-700">{i.number}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-slate-900">{i.client.name}</span>
                        <span className="tnum block text-xs text-slate-500">{formatDate(i.date)}</span>
                      </span>
                      <span className="hidden gap-1 sm:inline-flex">
                        <StateBadge state={i.state} />
                        <PaymentBadge status={i.paymentStatus} />
                      </span>
                      <span className="tnum w-24 shrink-0 text-right text-slate-900">{formatMoney(i.amountBamMinor)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {activity && (
          <Card className="overflow-hidden">
            <CardHeader title="Posljednje izmjene" description="Ko je šta uradio, u svim sekcijama." actions={<MoreLink href="/logovi">Svi logovi →</MoreLink>} />
            {activity.length === 0 ? <Empty>Još nema zabilježenih izmjena.</Empty> : <ActivityFeed events={activity} compact />}
          </Card>
        )}

        {hours && (
          <Card>
            <CardHeader
              title={`Sati, ${monthLabel(hours.month)}`}
              description={isAdmin ? "Po osobi, iz sihterica." : "Vaša sihterica ovaj mjesec."}
              actions={<MoreLink href="/timesheet">Timesheet →</MoreLink>}
            />
            {hours.rows.length === 0 ? (
              <Empty>Niko nema pristup Timesheetu.</Empty>
            ) : (
              <ul className="divide-y divide-slate-100">
                {hours.rows.map((r) => (
                  <li key={r.userId}>
                    <Link href={`/timesheet?korisnik=${encodeURIComponent(r.userId)}&mjesec=${hours.month}`} className="flex items-center gap-3 px-5 py-2.5 text-sm hover:bg-slate-50">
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
            <CardHeader title="Ugovori koji ističu" description="Aktivni ugovori kojima je kraj u narednih 60 dana." actions={<MoreLink href="/ugovori">Ugovori →</MoreLink>} />
            {contracts.ending.length === 0 ? (
              <Empty>Nijedan ugovor ne ističe uskoro.</Empty>
            ) : (
              <ul className="divide-y divide-slate-100">
                {contracts.ending.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-slate-900">{c.title}</span>
                      <span className="block text-xs text-slate-500">{c.person?.name}</span>
                    </span>
                    <span className={cn("tnum shrink-0 text-right text-xs", c.daysLeft <= 14 ? "font-medium text-warning-800" : "text-slate-500")}>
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
            <CardHeader title="Saldo partnera" description="Pozitivno: firma još duguje partneru." actions={<MoreLink href="/obracun">Obračun →</MoreLink>} />
            <ul className="divide-y divide-slate-100">
              {partners.map((p) => (
                <li key={p.id}>
                  <Link href={`/obracun/${encodeURIComponent(p.id)}`} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm hover:bg-slate-50">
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
            <CardHeader title="Nedavno dodani dokumenti" description={`${dokumenataLabel(documents.total)} · ${documents.people} osoba`} actions={<MoreLink href="/dokumenti">Dokumenti →</MoreLink>} />
            {documents.recent.length === 0 ? (
              <Empty>Još nema dokumenata.</Empty>
            ) : (
              <ul className="divide-y divide-slate-100">
                {documents.recent.map((d) => (
                  <li key={d.id}>
                    <Link href={personFolderHref(d.personId)} className="flex items-center gap-3 px-5 py-2.5 text-sm hover:bg-slate-50">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-slate-900">{d.title}</span>
                        <span className="block truncate text-xs text-slate-500">
                          {[d.personName, d.category, formatBytes(d.file.size)].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="tnum shrink-0 text-xs text-slate-500">{formatDate(d.createdAt.slice(0, 10))}</span>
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
