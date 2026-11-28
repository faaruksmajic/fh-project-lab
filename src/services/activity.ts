/**
 * Dnevnik izmjena on top of a `Store`. Recording never fails the change it
 * describes: if the log cannot be written the change still stands and the
 * error is only reported to the server log.
 */
import type { ActivityArea, ActivityEvent, ActivityInput } from "@/domain/activity";
import type { Store } from "@/store/types";

export interface ActivityDeps {
  store: Store;
  newId?: () => string;
  now?: () => Date;
}

export async function logActivity(deps: ActivityDeps, input: ActivityInput): Promise<void> {
  const event: ActivityEvent = {
    id: (deps.newId ?? (() => crypto.randomUUID()))(),
    at: (deps.now ?? (() => new Date()))().toISOString(),
    ...input,
  };
  try {
    await deps.store.appendActivity(event);
  } catch (e) {
    console.error("Upis u dnevnik izmjena nije uspio:", e, event);
  }
}

export const ACTIVITY_PAGE_SIZE = 50;

export interface ActivityPage {
  events: ActivityEvent[];
  /** Pass as `before` to read the next, older page; absent on the last page. */
  olderThan?: string;
}

export async function activityPage(store: Store, area: ActivityArea, before?: string): Promise<ActivityPage> {
  // One extra row tells whether an older page exists.
  const rows = await store.listActivity(area, { limit: ACTIVITY_PAGE_SIZE + 1, before });
  const events = rows.slice(0, ACTIVITY_PAGE_SIZE);
  return { events, ...(rows.length > ACTIVITY_PAGE_SIZE && { olderThan: events[events.length - 1].at }) };
}

const shortValue = (v: unknown): string | undefined => {
  if (v === undefined || v === null || v === "") return "–";
  const text = String(v);
  return text.length <= 40 && !text.includes("\n") ? text : undefined;
};

/**
 * The fields whose values differ, e.g. "rok plaćanja: 30 → 45, adresa". Short
 * values are shown before and after; long or multi-line ones only by name.
 */
export function changedFields<T extends object>(before: T, after: T, labels: Partial<Record<keyof T, string>>): string[] {
  return (Object.keys(labels) as Array<keyof T>)
    .filter((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null))
    .map((k) => {
      const from = shortValue(before[k]);
      const to = shortValue(after[k]);
      return from !== undefined && to !== undefined ? `${labels[k]}: ${from} → ${to}` : labels[k]!;
    });
}
