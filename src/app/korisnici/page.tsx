import { UsersView } from "@/components/users/UsersView";
import { Page } from "@/components/ui/Page";
import { publicUser } from "@/domain/users";
import { signedForPage } from "@/app/withStore";

export const dynamic = "force-dynamic";

export default async function KorisniciPage() {
  const { user, rawStore } = await signedForPage("admin");
  const users = (await rawStore.listUsers()).map(publicUser);
  return (
    <Page>
      <UsersView users={users} selfId={user.id} />
    </Page>
  );
}
