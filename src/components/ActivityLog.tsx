import Link from "next/link";
import { ACTIVITY_AREAS, type ActivityArea, type ActivityEvent } from "@/domain/activity";
import type { ActivityPage } from "@/services/activity";
import { Card, CardHeader } from "./ui/Card";
import { cn } from "./ui/cn";

const TIME_ZONE = "Europe/Sarajevo";
const dayFormat = new Intl.DateTimeFormat("bs-BA", { timeZone: TIME_ZONE, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("bs-BA", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** Events grouped by calendar day (Sarajevo time), newest day first. */
function byDay(events: ActivityEvent[]): Array<{ key: string; label: string; events: ActivityEvent[] }> {
  const groups: Array<{ key: string; label: string; events: ActivityEvent[] }> = [];
  for (const e of events) {
    const at = new Date(e.at);
    const key = dayKey.format(at);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.events.push(e);
    else groups.push({ key, label: dayFormat.format(at), events: [e] });
  }
  return groups;
}

const tabHref = (area: ActivityArea, before?: string) =>
  `/postavke?dnevnik=${area}${before ? `&prije=${encodeURIComponent(before)}` : ""}#dnevnik`;

/** Dnevnik izmjena: one tab per area of the app, each its own list. */
export function ActivityLog({
  area,
  page,
  paged,
  areas = ACTIVITY_AREAS.map((a) => a.key),
}: {
  area: ActivityArea;
  page: ActivityPage;
  paged: boolean;
  /** The tabs this viewer may open; the Korisnici log is the admin's alone. */
  areas?: readonly ActivityArea[];
}) {
  const label = ACTIVITY_AREAS.find((a) => a.key === area)?.label ?? area;
  return (
    <Card id="dnevnik" aria-labelledby="dnevnik-title" className="scroll-mt-6">
      <CardHeader
        title={<span id="dnevnik-title">Dnevnik izmjena</span>}
        description="Svaka izmjena u aplikaciji, posebno po oblasti. Vrijeme je po Sarajevu."
      />
      <nav aria-label="Oblasti dnevnika" className="flex gap-1 overflow-x-auto border-b border-slate-200 px-3">
        {ACTIVITY_AREAS.filter((a) => areas.includes(a.key)).map((a) => (
          <Link
            key={a.key}
            href={tabHref(a.key)}
            aria-current={a.key === area ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
              a.key === area ? "border-brand-700 text-brand-800" : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800",
            )}
          >
            {a.label}
          </Link>
        ))}
      </nav>

      {page.events.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-slate-500">
          {paged ? "Nema starijih izmjena." : `Još nema zabilježenih izmjena za ${label.toLowerCase()}.`}
        </p>
      ) : (
        <ol aria-label={`Izmjene: ${label}`}>
          {byDay(page.events).map((day) => (
            <li key={day.key}>
              <h3 className="sticky top-0 border-b border-slate-100 bg-slate-50 px-5 py-1.5 text-xs font-semibold capitalize text-slate-600">
                {day.label}
              </h3>
              <ul className="divide-y divide-slate-100">
                {day.events.map((e) => (
                  <li key={e.id} className="flex gap-4 px-5 py-3 text-sm">
                    <time dateTime={e.at} className="tnum w-12 shrink-0 pt-px text-slate-500">
                      {timeFormat.format(new Date(e.at))}
                    </time>
                    <div className="min-w-0 flex-1">
                      <p className="text-slate-900">
                        <span className="font-medium">{e.action}</span>
                        {e.subject && (
                          <>
                            {" · "}
                            {e.href ? (
                              <Link href={e.href} className="text-brand-700 underline-offset-2 hover:underline">
                                {e.subject}
                              </Link>
                            ) : (
                              <span className="text-slate-700">{e.subject}</span>
                            )}
                          </>
                        )}
                      </p>
                      {e.detail && <p className="mt-0.5 break-words text-xs text-slate-500">{e.detail}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}

      {(paged || page.olderThan) && (
        <div className="flex justify-between gap-3 border-t border-slate-200 px-5 py-3 text-sm">
          {paged ? (
            <Link href={tabHref(area)} className="font-medium text-brand-700 hover:underline">
              ← Najnovije
            </Link>
          ) : (
            <span />
          )}
          {page.olderThan && (
            <Link href={tabHref(area, page.olderThan)} className="font-medium text-brand-700 hover:underline">
              Starije izmjene →
            </Link>
          )}
        </div>
      )}
    </Card>
  );
}
