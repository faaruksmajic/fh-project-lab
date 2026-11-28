import { ContractsView } from "@/components/contracts/ContractsView";
import { Page } from "@/components/ui/Page";
import { contractsOverview } from "@/services/contracts";
import { storeForPage } from "@/app/withStore";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ prikaz?: string; osoba?: string }>;

export default async function UgovoriPage({ searchParams }: { searchParams: SearchParams }) {
  const { prikaz, osoba } = await searchParams;
  const store = await storeForPage();
  const overview = await contractsOverview({ store });
  return (
    <Page>
      <ContractsView overview={overview} tab={prikaz === "osobe" ? "osobe" : "ugovori"} personId={osoba || undefined} />
    </Page>
  );
}
