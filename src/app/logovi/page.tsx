import Link from "next/link";
import { ActivityFeed } from "@/components/ActivityFeed";
import { Card } from "@/components/ui/Card";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/EmptyState";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import { ACTIVITY_AREAS, isActivityArea } from "@/domain/activity";
import { signedForPage } from "@/app/withStore";
import { LogFilters } from "./LogFilters";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 100;

type SearchParams = Promise<{ oblast?: string; korisnik?: string; prije?: string }>;

const hrefOf = (q: { oblast?: string; korisnik?: string; prije?: string }) => {
  const p = new URLSearchParams();
  if (q.oblast) p.set("oblast", q.oblast);
  if (q.korisnik) p.set("korisnik", q.korisnik);
  if (q.prije) p.set("prije", q.prije);
  const s = p.toString();
  return s ? `/logovi?${s}` : "/logovi";
};

/** Every change in the app by every user; the admin's alone (the path is in no section). */
export default async function LogoviPage({ searchParams }: { searchParams: SearchParams }) {
  const { oblast, korisnik, prije } = await searchParams;
  const { rawStore } = await signedForPage();
  const area = isActivityArea(oblast) ? oblast : undefined;
  const before = prije && !Number.isNaN(Date.parse(prije)) ? prije : undefined;
  const actorId = korisnik || undefined;

  const [rows, users] = await Promise.all([rawStore.listActivity(area, { limit: PAGE_SIZE + 1, before, actorId }), rawStore.listUsers()]);
  const events = rows.slice(0, PAGE_SIZE);
  const older = rows.length > PAGE_SIZE ? events[events.length - 1].at : undefined;

  return (
    <Page>
      <PageHeader title="Logovi" description="Sve izmjene i upisi u aplikaciji, od svih korisnika: ko je, kada i šta uradio. Vrijeme je po Sarajevu." />
      <LogFilters
        areas={ACTIVITY_AREAS.map((a) => ({ key: a.key, label: a.label }))}
        users={users.map((u) => ({ id: u.id, name: u.name }))}
        area={area ?? ""}
        user={actorId ?? ""}
      />
      {events.length === 0 ? (
        <EmptyState compact as="p" title={before ? "Nema starijih izmjena" : "Nema izmjena za ovaj filter"} />
      ) : (
        <Card className="overflow-hidden">
          <ActivityFeed events={events} />
          {(before || older) && (
            <div className="flex justify-between gap-3 border-t border-slate-200 px-5 py-3 text-sm">
              {before ? (
                <Link href={hrefOf({ oblast: area, korisnik: actorId })} className="font-medium text-brand-700 hover:underline">
                  ← Najnovije
                </Link>
              ) : (
                <span />
              )}
              {older && (
                <Link href={hrefOf({ oblast: area, korisnik: actorId, prije: older })} className={cn("font-medium text-brand-700 hover:underline")}>
                  Starije izmjene →
                </Link>
              )}
            </div>
          )}
        </Card>
      )}
      <p className="text-xs text-slate-500">Izmjene upisane prije uvođenja logova po korisniku nemaju ime (prikazane kao „Nepoznato“).</p>
    </Page>
  );
}
