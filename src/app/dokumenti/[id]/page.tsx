import { notFound } from "next/navigation";
import { PersonFolderView } from "@/components/documents/PersonFolderView";
import { Page } from "@/components/ui/Page";
import { hasAccess } from "@/domain/users";
import { personFolder } from "@/services/documents";
import { signedForPage } from "@/app/withStore";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;
type SearchParams = Promise<{ prikaz?: string }>;

export default async function PersonFolderPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ id }, { prikaz }] = await Promise.all([params, searchParams]);
  const { user, store, rawStore } = await signedForPage();
  const folder = await personFolder({ store, rawStore }, { user }, decodeURIComponent(id));
  if (!folder) notFound();
  return (
    <Page>
      <PersonFolderView folder={folder} tab={prikaz} canOpenContracts={hasAccess(user, "ugovori")} />
    </Page>
  );
}
