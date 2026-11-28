"use server";

import { revalidatePath } from "next/cache";
import { startSession } from "@/auth/startSession";
import { logActivity } from "@/services/activity";
import { createAgentToken, revokeAgentToken } from "@/services/timesheet";
import { changeOwnPassword } from "@/services/users";
import { fromServiceError, type ActionState } from "../actionState";
import { withUser } from "../withStore";

const text = (fd: FormData, name: string): string => {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
};

/** The signed-in user changes their own password; other devices are signed out, this one stays. */
export async function changePasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (text(formData, "next") !== text(formData, "confirm")) return { fieldErrors: { confirm: "Lozinke se ne podudaraju." }, error: "Provjerite označena polja." };
  return withUser(async ({ user, rawStore: store }) => {
    const result = await changeOwnPassword({ store }, user, { current: text(formData, "current"), next: text(formData, "next") });
    if (!result.ok) return fromServiceError(result.error);
    await startSession(result.value);
    return { ok: true };
  }, "any");
}

export interface TokenState extends ActionState {
  /** The new token, shown once. */
  token?: string;
}

/** A Claude Code token for the signed-in user. */
export async function createTokenAction(_prev: TokenState, formData: FormData): Promise<TokenState> {
  let token: string | undefined;
  const state = await withUser(async ({ user, rawStore: store }) => {
    const result = await createAgentToken({ store }, user, text(formData, "name"));
    if (!result.ok) return fromServiceError(result.error);
    token = result.value.token;
    await logActivity({ store }, { area: "timesheet", action: "Claude Code povezan", subject: user.name, detail: result.value.record.name });
    revalidatePath("/profil");
    return { ok: true };
  }, "any");
  return { ...state, token };
}

export async function revokeTokenAction(id: string): Promise<ActionState> {
  return withUser(async ({ user, rawStore: store }) => {
    const result = await revokeAgentToken({ store }, user.id, id);
    if (!result.ok) return fromServiceError(result.error);
    await logActivity({ store }, { area: "timesheet", action: "Claude Code token ugašen", subject: user.name, detail: result.value.name });
    revalidatePath("/profil");
    return { ok: true };
  }, "any");
}
