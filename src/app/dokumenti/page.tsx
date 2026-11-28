import { FoldersView } from "@/components/documents/FoldersView";
import { Page } from "@/components/ui/Page";
import { documentFolders } from "@/services/documents";
import { signedForPage } from "@/app/withStore";

export const dynamic = "force-dynamic";

export default async function DokumentiPage() {
  const { user, store } = await signedForPage();
  const folders = await documentFolders(store, { user });
  return (
    <Page>
      <FoldersView folders={folders} />
    </Page>
  );
}
