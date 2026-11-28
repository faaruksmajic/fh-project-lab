/**
 * Downloads a sihterica as the "Record of work" Excel: one sheet per month,
 * or only `mjesec`. The admin may download anyone's (`korisnik`); everyone
 * else gets their own whatever they ask for.
 */
import { monthLabel, MONTH_RE, monthOf } from "@/domain/timesheet";
import { buildRecordOfWork } from "@/import/recordOfWork";
import { ownerFor } from "@/services/timesheet";
import { errorResponse, signedForRequest } from "@/app/withStore";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  try {
    const { user, store, rawStore } = await signedForRequest();
    const params = new URL(request.url).searchParams;
    const ownerId = ownerFor(user, params.get("korisnik") ?? undefined);
    const owner = ownerId === user.id ? user : await rawStore.getUser(ownerId);
    if (!owner) return new Response("Korisnik nije pronađen.", { status: 404 });

    const month = params.get("mjesec") ?? undefined;
    if (month && !MONTH_RE.test(month)) return new Response("Mjesec nije ispravan.", { status: 400 });
    const entries = await store.listTimeEntries(owner.id);
    const months = month ? [month] : [...new Set(entries.map((e) => monthOf(e.date)))];
    if (months.length === 0) return new Response("Sihterica je prazna.", { status: 404 });

    const bytes = buildRecordOfWork({ name: owner.name, entries, months, firstWorkDay: entries[0]?.date });
    const fileName = `Record of work - ${owner.name}${month ? ` - ${monthLabel(month)}` : ""}.xlsx`;
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    const denied = errorResponse(e);
    if (denied) return denied;
    throw e;
  }
}
