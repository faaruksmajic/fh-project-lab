"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { createResendSender } from "@/email/send";
import { welcomeEmail } from "@/email/welcome";
import { isSection, ROLE_LABEL, SECTIONS, type Role, type User } from "@/domain/users";
import { logActivity } from "@/services/activity";
import { createUser, removeUser, resetUserPassword, updateUser } from "@/services/users";
import { fromServiceError, type ActionState } from "../actionState";
import { withUser } from "../withStore";

const text = (fd: FormData, name: string): string => {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
};

/** One line for the activity log: role, sections, and whether the account is off. */
function describe(u: User): string {
  const sections = u.role === "admin" ? "sve" : SECTIONS.filter((s) => u.access.includes(s.key)).map((s) => s.label).join(", ") || "ništa";
  return `${ROLE_LABEL[u.role]} · pristup: ${sections}${u.active ? "" : " · deaktiviran"}`;
}

/** The sign-in page the welcome mail points to: this host locally, the backoffice domain otherwise. */
async function loginUrl(): Promise<string> {
  if (!process.env.VERCEL) {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    if (host) return `${host.startsWith("localhost") ? "http" : "https"}://${host}/prijava`;
  }
  return `${(process.env.APP_URL?.trim() || "https://fh-project-lab.vercel.app").replace(/\/+$/, "")}/prijava`;
}

/** Adds a user, or edits one when the form carries an `id`. Admin only. */
export async function saveUserAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = text(formData, "id").trim() || undefined;
  const role: Role = text(formData, "role") === "admin" ? "admin" : "user";
  const profile = {
    name: text(formData, "name"),
    email: text(formData, "email"),
    role,
    access: formData.getAll("access").filter(isSection),
    active: id ? formData.get("active") === "on" : true,
  };
  return withUser(async ({ user: actor, rawStore: store }) => {
    const before = id ? await store.getUser(id) : undefined;
    const result = id ? await updateUser({ store }, actor, id, profile) : await createUser({ store }, { ...profile, password: text(formData, "password") });
    if (!result.ok) return fromServiceError(result.error);
    const u = result.value;
    const changed = !before || describe(before) !== describe(u) || before.name !== u.name || before.email !== u.email;
    if (changed) {
      await logActivity({ store }, { area: "korisnici", action: before ? "Korisnik izmijenjen" : "Korisnik dodan", subject: `${u.name} (${u.email})`, detail: describe(u), href: "/korisnici" });
    }
    revalidatePath("/korisnici");
    if (before || formData.get("sendEmail") !== "on") return { ok: true };

    const mail = await createResendSender()(welcomeEmail({ name: u.name, email: u.email, password: text(formData, "password"), loginUrl: await loginUrl() }));
    if (!mail.sent) {
      return { ok: true, notice: { tone: "warning", text: `${u.name} je dodan, ali mail nije poslan. ${mail.reason} Pošalji mu podatke za prijavu drugim putem.` } };
    }
    await logActivity({ store }, { area: "korisnici", action: "Podaci za prijavu poslani mailom", subject: `${u.name} (${u.email})`, href: "/korisnici" });
    return { ok: true, notice: { tone: "success", text: `${u.name} je dodan. Podaci za prijavu su poslani na ${u.email}.` } };
  }, "admin");
}

export async function resetPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return withUser(async ({ rawStore: store }) => {
    const result = await resetUserPassword({ store }, text(formData, "id"), text(formData, "password"));
    if (!result.ok) return fromServiceError(result.error);
    await logActivity({ store }, { area: "korisnici", action: "Lozinka postavljena", subject: `${result.value.name} (${result.value.email})`, href: "/korisnici" });
    return { ok: true };
  }, "admin");
}

export async function deleteUserAction(id: string): Promise<ActionState> {
  return withUser(async ({ user: actor, rawStore: store }) => {
    const result = await removeUser({ store }, actor, id);
    if (!result.ok) return fromServiceError(result.error);
    await logActivity({ store }, { area: "korisnici", action: "Korisnik obrisan", subject: `${result.value.name} (${result.value.email})` });
    revalidatePath("/korisnici");
    return { ok: true };
  }, "admin");
}
