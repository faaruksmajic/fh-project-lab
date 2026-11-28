import type { ReactNode } from "react";
import { signOutAction } from "@/app/prijava/actions";
import { currentSigned } from "@/app/withStore";
import { BRAND_IMAGE_KEYS, SETUP_STEPS, setupProgress, stepStatus } from "@/domain/setup";
import { hasAccess, publicUser } from "@/domain/users";
import { Nav, type SetupBadge } from "./Nav";

/** Sidebar navigation around the page body, showing only what the user may open; the sign-in page hides it. */
export async function AppShell({ children }: { children: ReactNode }) {
  const signed = await currentSigned();
  let setup: SetupBadge | undefined;
  let logoSrc: string | undefined;
  if (signed) {
    try {
      const [state, images] = await Promise.all([signed.store.getSetup(), signed.store.listBrandImages()]);
      if (images.logo) logoSrc = `/api/logo?v=${encodeURIComponent(images.logo)}`;
      const uploaded = new Set(BRAND_IMAGE_KEYS.filter((k) => images[k]));
      const progress = setupProgress(state, uploaded);
      // Only someone who may fill it in (Info firme) sees the checklist.
      if (progress.open && hasAccess(signed.user, "firma")) {
        const remaining = SETUP_STEPS.filter((s) => stepStatus(state, s.key, uploaded) === "todo").map((s) => s.title);
        setup = { finished: progress.finished, total: progress.total, remaining };
      }
    } catch (e) {
      // The frame must still render if this lookup fails; the page shows the real error, if any.
      console.error("Podešavanje firme nije učitano:", e);
    }
  }
  return (
    <Nav signOutAction={signOutAction} user={signed && publicUser(signed.user)} setup={setup} logoSrc={logoSrc}>
      {children}
    </Nav>
  );
}
