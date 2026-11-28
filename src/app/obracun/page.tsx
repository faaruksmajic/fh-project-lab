import { PartnersView } from "@/components/partners/PartnersView";
import { Page } from "@/components/ui/Page";
import { partnersOverview } from "@/services/partners";
import { storeForPage } from "@/app/withStore";

export const dynamic = "force-dynamic";

export default async function ObracunPage() {
  const store = await storeForPage();
  return (
    <Page>
      <PartnersView overview={await partnersOverview(store)} />
    </Page>
  );
}
