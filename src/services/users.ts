/**
 * Korisnici: sign-in, the admin's user management and each user's own
 * password. The first sign-in, while there are no users yet, takes the old
 * shared `APP_PASSWORD` and turns whoever signs in with it into the admin.
 */
import { z } from "zod";
import { hashPassword, MIN_PASSWORD_LENGTH, passwordMatches, verifyPassword } from "@/auth/password";
import { err, ok, type Result } from "@/domain/types";
import { SECTIONS, type Section, type User } from "@/domain/users";
import { StoreError, type Store } from "@/store/types";
import { fieldErrorsOf, validationError, type ServiceError } from "./errors";

export interface UserDeps {
  /** The unguarded store: user management checks the actor itself. */
  store: Store;
  now?: () => Date;
  newId?: () => string;
}

const sectionKeys = SECTIONS.map((s) => s.key) as [Section, ...Section[]];

const email = z.string().trim().toLowerCase().email("Unesite ispravan e-mail.");
const password = z.string().min(MIN_PASSWORD_LENGTH, `Lozinka mora imati najmanje ${MIN_PASSWORD_LENGTH} znakova.`);

const profileSchema = z.object({
  name: z.string().trim().min(1, "Unesite ime i prezime.").max(120),
  email,
  role: z.enum(["admin", "user"]),
  access: z.array(z.enum(sectionKeys)).transform((a) => [...new Set(a)]),
  active: z.boolean(),
});

export type UserProfileInput = z.input<typeof profileSchema>;

const conflict = (message: string): ServiceError => ({ code: "conflict", message });
const notFound: ServiceError = { code: "not_found", message: "Korisnik nije pronađen." };

const SIGN_IN_FAILED: ServiceError = { code: "validation", message: "Pogrešan e-mail ili lozinka.", fieldErrors: {} };

/** The user for these credentials, or the new admin on the very first sign-in. */
export async function signIn(
  deps: UserDeps,
  input: { email: string; password: string },
  appPassword: string | undefined,
): Promise<Result<User, ServiceError>> {
  const parsedEmail = email.safeParse(input.email);
  if (!parsedEmail.success || !input.password) return err(SIGN_IN_FAILED);

  const user = await deps.store.getUserByEmail(parsedEmail.data);
  if (user) {
    if (!user.active || !(await verifyPassword(input.password, user.passwordHash))) return err(SIGN_IN_FAILED);
    return ok(user);
  }

  const noUsersYet = (await deps.store.listUsers()).length === 0;
  if (!noUsersYet || !passwordMatches(input.password, appPassword)) return err(SIGN_IN_FAILED);
  const admin: User = {
    id: (deps.newId ?? (() => crypto.randomUUID()))(),
    email: parsedEmail.data,
    name: parsedEmail.data.split("@")[0],
    role: "admin",
    access: [],
    passwordHash: await hashPassword(input.password),
    sessionVersion: 1,
    active: true,
    createdAt: (deps.now ?? (() => new Date()))().toISOString(),
  };
  return ok(await deps.store.saveUser(admin));
}

async function save(deps: UserDeps, user: User): Promise<Result<User, ServiceError>> {
  try {
    return ok(await deps.store.saveUser(user));
  } catch (e) {
    if (e instanceof StoreError && e.code === "conflict") return err(validationError({ email: e.message }));
    throw e;
  }
}

/** True when removing this user's admin rights would leave no active admin. */
async function isLastAdmin(store: Store, user: User): Promise<boolean> {
  if (user.role !== "admin" || !user.active) return false;
  return (await store.listUsers()).filter((u) => u.role === "admin" && u.active).length <= 1;
}

export async function createUser(
  deps: UserDeps,
  input: UserProfileInput & { password: string },
): Promise<Result<User, ServiceError>> {
  const parsed = profileSchema.safeParse(input);
  const pw = password.safeParse(input.password);
  if (!parsed.success || !pw.success) {
    return err(validationError({ ...(parsed.success ? {} : fieldErrorsOf(parsed.error)), ...(pw.success ? {} : { password: pw.error.issues[0].message }) }));
  }
  const user: User = {
    id: (deps.newId ?? (() => crypto.randomUUID()))(),
    ...parsed.data,
    access: parsed.data.role === "admin" ? [] : parsed.data.access,
    passwordHash: await hashPassword(pw.data),
    sessionVersion: 1,
    createdAt: (deps.now ?? (() => new Date()))().toISOString(),
  };
  return save(deps, user);
}

/** Name, e-mail, role, sections and whether the account is active. */
export async function updateUser(
  deps: UserDeps,
  actor: User,
  id: string,
  input: UserProfileInput,
): Promise<Result<User, ServiceError>> {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return err(validationError(fieldErrorsOf(parsed.error)));
  const before = await deps.store.getUser(id);
  if (!before) return err(notFound);

  const losesAdmin = before.role === "admin" && (parsed.data.role !== "admin" || !parsed.data.active);
  if (losesAdmin && before.id === actor.id) return err(conflict("Ne možete sebi oduzeti admin prava niti deaktivirati svoj nalog."));
  if (losesAdmin && (await isLastAdmin(deps.store, before))) return err(conflict("Mora ostati barem jedan aktivan admin."));

  const user: User = {
    ...before,
    ...parsed.data,
    access: parsed.data.role === "admin" ? [] : parsed.data.access,
    // Deactivating signs the user out everywhere.
    sessionVersion: before.active && !parsed.data.active ? before.sessionVersion + 1 : before.sessionVersion,
  };
  return save(deps, user);
}

/** The admin sets a new password for someone; their open sessions end. */
export async function resetUserPassword(deps: UserDeps, id: string, newPassword: string): Promise<Result<User, ServiceError>> {
  const pw = password.safeParse(newPassword);
  if (!pw.success) return err(validationError({ password: pw.error.issues[0].message }));
  const before = await deps.store.getUser(id);
  if (!before) return err(notFound);
  return save(deps, { ...before, passwordHash: await hashPassword(pw.data), sessionVersion: before.sessionVersion + 1 });
}

/** The user changes their own password; other sessions end, the caller re-signs this one. */
export async function changeOwnPassword(
  deps: UserDeps,
  user: User,
  input: { current: string; next: string },
): Promise<Result<User, ServiceError>> {
  if (!(await verifyPassword(input.current, user.passwordHash))) return err(validationError({ current: "Trenutna lozinka nije tačna." }));
  const pw = password.safeParse(input.next);
  if (!pw.success) return err(validationError({ next: pw.error.issues[0].message }));
  return save(deps, { ...user, passwordHash: await hashPassword(pw.data), sessionVersion: user.sessionVersion + 1 });
}

export async function removeUser(deps: UserDeps, actor: User, id: string): Promise<Result<User, ServiceError>> {
  const user = await deps.store.getUser(id);
  if (!user) return err(notFound);
  if (user.id === actor.id) return err(conflict("Ne možete obrisati svoj nalog."));
  if (await isLastAdmin(deps.store, user)) return err(conflict("Mora ostati barem jedan aktivan admin."));
  await deps.store.deleteUser(id);
  return ok(user);
}
