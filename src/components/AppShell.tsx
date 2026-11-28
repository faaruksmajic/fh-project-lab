import type { ReactNode } from "react";
import { signOutAction } from "@/app/prijava/actions";
import { currentUser } from "@/app/withStore";
import { publicUser } from "@/domain/users";
import { Nav } from "./Nav";

/** Sidebar navigation around the page body, showing only what the user may open; the sign-in page hides it. */
export async function AppShell({ children }: { children: ReactNode }) {
  const user = await currentUser();
  return (
    <Nav signOutAction={signOutAction} user={user && publicUser(user)}>
      {children}
    </Nav>
  );
}
