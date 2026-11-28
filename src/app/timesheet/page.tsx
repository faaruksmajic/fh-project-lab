import { TimesheetView } from "@/components/timesheet/TimesheetView";
import { Page } from "@/components/ui/Page";
import { MONTH_RE, monthOf } from "@/domain/timesheet";
import { hasAccess } from "@/domain/users";
import { sarajevoToday } from "@/mcp/timesheetServer";
import { allTimeTotals, monthSheet, ownerFor, sheetMonths } from "@/services/timesheet";
import { signedForPage } from "@/app/withStore";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ mjesec?: string; korisnik?: string }>;

export default async function TimesheetPage({ searchParams }: { searchParams: SearchParams }) {
  const { mjesec, korisnik } = await searchParams;
  const { user, store, rawStore } = await signedForPage();
  const today = sarajevoToday(new Date());

  const isAdmin = user.role === "admin";
  const everyone = isAdmin ? (await rawStore.listUsers()).filter((u) => u.active && hasAccess(u, "timesheet")) : [];
  const ownerId = ownerFor(user, korisnik);
  const owner = ownerId === user.id ? user : (everyone.find((u) => u.id === ownerId) ?? user);

  const month = mjesec && MONTH_RE.test(mjesec) ? mjesec : monthOf(today);
  const [months, withRows, sheet, allTime] = await Promise.all([
    sheetMonths(store, owner.id, today, month),
    store.listTimeEntryMonths(owner.id),
    monthSheet(store, owner.id, month),
    allTimeTotals(store, owner.id),
  ]);
  // The person's first month starts on their first day of work, as in the Excel.
  const firstMonth = withRows[withRows.length - 1];
  const periodFrom = month === firstMonth && sheet.entries[0] ? sheet.entries[0].date : `${month}-01`;

  return (
    <Page>
      <TimesheetView
        owner={{ id: owner.id, name: owner.name }}
        people={isAdmin ? everyone.map((u) => ({ id: u.id, name: u.name })) : undefined}
        isOwn={owner.id === user.id}
        months={months}
        month={month}
        periodFrom={periodFrom}
        entries={sheet.entries}
        rates={sheet.rates}
        totals={sheet.totals}
        allTime={allTime}
        today={today}
      />
    </Page>
  );
}
