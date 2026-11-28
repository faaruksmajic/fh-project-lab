/**
 * Users and what they may open. The admin sees everything and manages the
 * users; everyone else sees only the sections the admin ticked for them.
 * Paths outside every known section are admin-only, so a new page stays
 * closed until it is given a section here.
 */

export const SECTIONS = [
  { key: "dashboard", label: "Dashboard", href: "/dashboard" },
  { key: "fakture", label: "Fakture", href: "/" },
  { key: "klijenti", label: "Klijenti", href: "/klijenti" },
  { key: "evidencija", label: "Evidencija", href: "/evidencija" },
  { key: "obracun", label: "Obračun", href: "/obracun" },
  { key: "timesheet", label: "Timesheet", href: "/timesheet" },
  { key: "ugovori", label: "Ugovori", href: "/ugovori" },
  { key: "dokumenti", label: "Dokumenti", href: "/dokumenti" },
  { key: "potpisivanje", label: "Potpisivanje", href: "/potpisivanje" },
  { key: "firma", label: "Info firme", href: "/firma" },
  { key: "uvoz", label: "Uvoz", href: "/uvoz" },
  { key: "postavke", label: "Postavke", href: "/postavke" },
] as const;

export type Section = (typeof SECTIONS)[number]["key"];

export function isSection(value: unknown): value is Section {
  return SECTIONS.some((s) => s.key === value);
}

export type Role = "admin" | "user";

export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", user: "Korisnik" };

export interface User {
  /** URL-safe, so it can sit in the session cookie as is. */
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Sections a non-admin may open; ignored for admins, who open everything. */
  access: Section[];
  /** `scrypt$<salt>$<hash>`, see `auth/password`. */
  passwordHash: string;
  /** Bumped on a password change or deactivation, which signs the user out everywhere. */
  sessionVersion: number;
  active: boolean;
  createdAt: string;
}

/** What the UI may see of a user. */
export type PublicUser = Omit<User, "passwordHash" | "sessionVersion">;

export function publicUser({ passwordHash: _hash, sessionVersion: _version, ...rest }: User): PublicUser {
  return rest;
}

export function hasAccess(user: Pick<User, "role" | "access">, section: Section): boolean {
  return user.role === "admin" || user.access.includes(section);
}

/** Who a page or route is for: a section, any signed-in user, or the admin alone. */
export type PathRule = Section | "any" | "admin";

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

export function ruleForPath(pathname: string): PathRule {
  if (pathname === "/" || under(pathname, "/fakture") || under(pathname, "/api/pdf") || under(pathname, "/api/preview")) return "fakture";
  if (under(pathname, "/profil") || under(pathname, "/api/logo")) return "any";
  if (under(pathname, "/podesavanje")) return "firma";
  if (under(pathname, "/api/ugovori")) return "ugovori";
  if (under(pathname, "/api/dokumenti")) return "dokumenti";
  if (under(pathname, "/api/timesheet")) return "timesheet";
  if (under(pathname, "/api/pecati")) return "potpisivanje";
  for (const s of SECTIONS) if (s.href !== "/" && under(pathname, s.href)) return s.key;
  return "admin";
}

export function mayOpen(user: Pick<User, "role" | "access">, rule: PathRule): boolean {
  if (user.role === "admin" || rule === "any") return true;
  if (rule === "admin") return false;
  return user.access.includes(rule);
}

/** Where the user lands after signing in or when a page is closed to them. */
export function homePath(user: Pick<User, "role" | "access">): string {
  return SECTIONS.find((s) => hasAccess(user, s.key))?.href ?? "/profil";
}

/** Initials for the avatar, e.g. "Faruk Smajić" → "FS". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? "?").slice(0, 2);
  return letters.toLocaleUpperCase("bs");
}
