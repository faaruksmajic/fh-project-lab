import { CompanyInfoView } from "@/components/CompanyInfoView";
import { StampsCard } from "@/components/StampsCard";
import { ButtonLink } from "@/components/ui/Button";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import { storeForPage } from "@/app/withStore";

export const dynamic = "force-dynamic";

export default async function FirmaPage() {
  const store = await storeForPage();
  const info = await store.getCompanyInfo();

  return (
    <Page>
      <PageHeader
        title="Info firme"
        description="Interni podaci o firmi: registracija, porezni brojevi, banka. Pogledaj, uredi ili printaj."
        actions={<ButtonLink href="/podesavanje">Logo, pečat i potpis</ButtonLink>}
      />
      <div className="space-y-6">
        <CompanyInfoView info={info} />
        <StampsCard />
      </div>
    </Page>
  );
}
