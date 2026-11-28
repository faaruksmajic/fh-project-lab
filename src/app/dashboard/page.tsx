import { DashboardHome } from "@/components/home/DashboardHome";
import { Page } from "@/components/ui/Page";
import { buildOverview } from "@/services/overview";
import { signedForPage } from "@/app/withStore";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { user, store, rawStore } = await signedForPage();
  const overview = await buildOverview({ store, rawStore }, user);
  return (
    <Page>
      <DashboardHome overview={overview} userName={user.name} isAdmin={user.role === "admin"} />
    </Page>
  );
}
