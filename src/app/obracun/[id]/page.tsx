import { notFound } from "next/navigation";
import { PartnerLedgerView } from "@/components/partners/PartnerLedgerView";
import { Page } from "@/components/ui/Page";
import { partnerLedger } from "@/services/partners";
import { storeForPage } from "@/app/withStore";

export const dynamic = "force-dynamic";

export default async function PartnerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ledger = await partnerLedger(await storeForPage(), decodeURIComponent(id));
  if (!ledger) notFound();
  return (
    <Page>
      <PartnerLedgerView ledger={ledger} />
    </Page>
  );
}
