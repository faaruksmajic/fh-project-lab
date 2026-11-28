"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE } from "@/auth/cookie";
import { startSession } from "@/auth/startSession";
import { WRONG_PASSWORD_DELAY_MS } from "@/auth/password";
import { SIGN_IN_PATH } from "@/auth/routeGuard";
import { homePath } from "@/domain/users";
import { isDevBypassAllowed } from "@/env";
import { signIn } from "@/services/users";
import { getStoreWithoutSession } from "@/store";

export type SignInState = { error?: string; email?: string };

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function signInAction(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const email = formData.get("email");
  const password = formData.get("password");
  const given = { email: typeof email === "string" ? email : "", password: typeof password === "string" ? password : "" };
  if (!process.env.AUTH_SECRET) return { error: "Prijava nije podešena na serveru (AUTH_SECRET).", email: given.email };

  const result = await signIn({ store: getStoreWithoutSession() }, given, process.env.APP_PASSWORD);
  if (!result.ok) {
    await sleep(WRONG_PASSWORD_DELAY_MS);
    return { error: result.error.message, email: given.email };
  }
  await startSession(result.value);
  redirect(homePath(result.value));
}

export async function signOutAction(): Promise<void> {
  if (!isDevBypassAllowed()) {
    (await cookies()).set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  }
  redirect(SIGN_IN_PATH);
}
