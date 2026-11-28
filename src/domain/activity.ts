/**
 * Dnevnik izmjena: one line per change the user made, kept per area of the
 * app so each list can be read on its own (when a client was added, when an
 * invoice was marked paid) instead of searching one mixed log.
 */

export const ACTIVITY_AREAS = [
  { key: "fakture", label: "Fakture" },
  { key: "klijenti", label: "Klijenti" },
  { key: "obracun", label: "Obračun" },
  { key: "ugovori", label: "Ugovori" },
  { key: "dokumenti", label: "Dokumenti" },
  { key: "timesheet", label: "Timesheet" },
  { key: "postavke", label: "Postavke" },
  { key: "uvoz", label: "Uvoz" },
  { key: "korisnici", label: "Korisnici" },
] as const;

export type ActivityArea = (typeof ACTIVITY_AREAS)[number]["key"];

export function isActivityArea(value: unknown): value is ActivityArea {
  return ACTIVITY_AREAS.some((a) => a.key === value);
}

export interface ActivityEvent {
  id: string;
  /** ISO timestamp of the change. */
  at: string;
  area: ActivityArea;
  /** What happened, e.g. "Klijent dodan". */
  action: string;
  /** What it happened to, e.g. the client's name or the invoice number. */
  subject?: string;
  /** Extra detail, e.g. which fields changed. */
  detail?: string;
  /** Where the subject can be opened, while it still exists. */
  href?: string;
  /** Who made the change; absent on events logged before users were recorded. */
  actor?: { id: string; name: string };
}

export type ActivityInput = Omit<ActivityEvent, "id" | "at">;

/** Filters for reading the log; without `area`, every area. */
export interface ActivityQuery {
  limit: number;
  /** ISO time: only events older than this. */
  before?: string;
  actorId?: string;
}
