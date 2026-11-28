import Link from "next/link";
import { ACTIVITY_AREAS, type ActivityEvent } from "@/domain/activity";
import { initials } from "@/domain/users";
import { Badge } from "./ui/Badge";

const TIME_ZONE = "Europe/Sarajevo";
const dayFormat = new Intl.DateTimeFormat("bs-BA", { timeZone: TIME_ZONE, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("bs-BA", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

const areaLabel = (area: string) => ACTIVITY_AREAS.find((a) => a.key === area)?.label ?? area;

function byDay(events: ActivityEvent[]) {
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

/** Changes from every area, each with who made it; grouped by day (Sarajevo time). */
export function ActivityFeed({ events, compact }: { events: ActivityEvent[]; compact?: boolean }) {
  return (
    <ol aria-label="Izmjene">
      {byDay(events).map((day) => (
        <li key={day.key}>
          <h3 className="sticky top-0 border-b border-slate-100 bg-slate-50 px-5 py-1.5 text-xs font-semibold capitalize text-slate-600">{day.label}</h3>
          <ul className="divide-y divide-slate-100">
            {day.events.map((e) => (
              <li key={e.id} className="flex gap-3 px-5 py-3 text-sm">
                <time dateTime={e.at} className="tnum w-11 shrink-0 pt-0.5 text-slate-500">
                  {timeFormat.format(new Date(e.at))}
                </time>
                <span
                  aria-hidden="true"
                  title={e.actor?.name}
                  className="mt-px flex size-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600"
                >
                  {e.actor ? initials(e.actor.name) : "–"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-slate-900">
                    <span className="text-slate-500">{e.actor?.name ?? "Nepoznato"}</span>
                    {" · "}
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
                  {e.detail && !compact && <p className="mt-0.5 break-words text-xs text-slate-500">{e.detail}</p>}
                </div>
                <Badge className="hidden shrink-0 self-start sm:inline-flex">{areaLabel(e.area)}</Badge>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
