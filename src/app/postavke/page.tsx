import { ActivityLog } from "@/components/ActivityLog";
import { SettingsForm } from "@/components/SettingsForm";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import { signedForPage } from "@/app/withStore";
import { ACTIVITY_AREAS, isActivityArea, type ActivityArea } from "@/domain/activity";
import { activityPage } from "@/services/activity";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function PostavkePage({ searchParams }: Props) {
  const params = await searchParams;
  const { store, user } = await signedForPage();
  const areas = ACTIVITY_AREAS.map((a) => a.key).filter((a) => a !== "korisnici" || user.role === "admin");
  const requested = one(params.dnevnik);
  const area: ActivityArea = isActivityArea(requested) && areas.includes(requested) ? requested : "fakture";
  const before = one(params.prije);
  const validBefore = before && !Number.isNaN(Date.parse(before)) ? before : undefined;
  const [settings, page] = await Promise.all([store.getSettings(), activityPage(store, area, validBefore)]);

  return (
    <Page>
      <PageHeader title="Postavke" description="Uključi ili isključi dijelove aplikacije i pregledaj dnevnik izmjena." />
      <SettingsForm settings={settings} />
      <ActivityLog area={area} page={page} paged={Boolean(validBefore)} areas={areas} />
    </Page>
  );
}
