import { SetupWizard } from "@/components/setup/SetupWizard";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import { storeForPage } from "@/app/withStore";
import { BRAND_IMAGE_KEYS, SETUP_STEPS, stepStatus, type BrandImageKey } from "@/domain/setup";

export const dynamic = "force-dynamic";

export default async function PodesavanjePage() {
  const store = await storeForPage();
  const [setup, info, images] = await Promise.all([store.getSetup(), store.getCompanyInfo(), store.listBrandImages()]);
  const uploaded = new Set(BRAND_IMAGE_KEYS.filter((k) => images[k]));
  const statuses = Object.fromEntries(SETUP_STEPS.map((s) => [s.key, stepStatus(setup, s.key, uploaded)]));

  return (
    <Page className="max-w-3xl">
      <PageHeader
        title="Podešavanje firme"
        description="Dodaj podatke i slike koje idu na fakture i dokumente. Svaki korak možeš preskočiti i vratiti mu se kasnije."
      />
      <SetupWizard
        info={info}
        statuses={statuses as Record<(typeof SETUP_STEPS)[number]["key"], "done" | "skipped" | "todo">}
        imageVersions={images as Partial<Record<BrandImageKey, string>>}
      />
    </Page>
  );
}
