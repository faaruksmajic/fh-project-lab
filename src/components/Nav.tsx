"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { SIGN_IN_PATH } from "@/auth/routeGuard";
import { hasAccess, homePath, initials, mayOpen, ruleForPath, type PublicUser } from "@/domain/users";
import { Button } from "./ui/Button";
import { cn } from "./ui/cn";
import { Menu, MenuItem, MenuLink } from "./ui/Menu";
import { useTrackNavigation } from "./navHistory";
import { Logo } from "./ui/Logo";

const ICONS: Record<string, ReactNode> = {
  register: <path d="M4 5h12M4 10h12M4 15h8" strokeLinecap="round" />,
  home: (
    <>
      <rect x="3" y="3" width="6" height="7" rx="1.5" />
      <rect x="11" y="3" width="6" height="4" rx="1.5" />
      <rect x="3" y="12" width="6" height="5" rx="1.5" />
      <rect x="11" y="9" width="6" height="8" rx="1.5" />
    </>
  ),
  folder: <path d="M2.5 5.5a1 1 0 0 1 1-1h4l1.5 2h7.5a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1z" strokeLinejoin="round" />,
  logs: (
    <>
      <path d="M7 5h9M7 10h9M7 15h9" strokeLinecap="round" />
      <path d="M3.5 5h.01M3.5 10h.01M3.5 15h.01" strokeLinecap="round" strokeWidth="2.5" />
    </>
  ),
  create: <path d="M10 4v12M4 10h12" strokeLinecap="round" />,
  clients: (
    <>
      <circle cx="10" cy="7" r="3" />
      <path d="M4 16c.8-2.6 3.1-4 6-4s5.2 1.4 6 4" strokeLinecap="round" />
    </>
  ),
  import: <path d="M10 3v9m0 0-3.5-3.5M10 12l3.5-3.5M4 14v2h12v-2" strokeLinecap="round" strokeLinejoin="round" />,
  analytics: <path d="M4 16V10M8 16V5M12 16v-4M16 16V8" strokeLinecap="round" />,
  partners: (
    <>
      <circle cx="7" cy="7" r="2.5" />
      <circle cx="14" cy="8" r="2" />
      <path d="M2.5 16c.6-2.4 2.3-3.7 4.5-3.7s3.9 1.3 4.5 3.7M12 12.6c.6-.2 1.3-.3 2-.3 1.8 0 3 1 3.5 3" strokeLinecap="round" />
    </>
  ),
  settings: (
    <>
      <path d="M4 6h7M15 6h1M4 14h1M9 14h7" strokeLinecap="round" />
      <circle cx="13" cy="6" r="2" />
      <circle cx="7" cy="14" r="2" />
    </>
  ),
  company: (
    <path d="M3.5 17V4.5h8V17M11.5 8.5h5V17M2.5 17h15M6 7.5h3M6 10.5h3M6 13.5h3M14 11.5h0M14 14h0" strokeLinecap="round" strokeLinejoin="round" />
  ),
  contracts: (
    <path d="M6 2.5h5.5L15 6v11.5H6zM11.5 2.5V6H15M8.5 10h4M8.5 13h4" strokeLinecap="round" strokeLinejoin="round" />
  ),
  user: (
    <>
      <circle cx="10" cy="7" r="3" />
      <path d="M4 17c.8-2.8 3.1-4.3 6-4.3s5.2 1.5 6 4.3" strokeLinecap="round" />
    </>
  ),
  sign: (
    <path d="M3 16.5c2-1 3.2-3.6 4.6-6.6.8-1.8 2.6-1.3 2 .7-.7 2.5-2.2 5.4-.6 5.4 1.2 0 2-2.4 3-2.4.9 0 .5 1.8 1.6 1.8.6 0 1.4-.6 2.4-1.2M3 18.5h14" strokeLinecap="round" strokeLinejoin="round" />
  ),
  clock: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 6v4.2l2.8 1.8" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  users: (
    <>
      <circle cx="8" cy="7" r="2.75" />
      <path d="M2.5 16.5c.7-2.6 2.8-4 5.5-4s4.8 1.4 5.5 4" strokeLinecap="round" />
      <path d="M13 4.6a2.6 2.6 0 0 1 0 4.8M15 12.8c1.3.5 2.1 1.8 2.5 3.7" strokeLinecap="round" />
    </>
  ),
  signOut: <path d="M8 4H5v12h3M12 6l4 4-4 4M16 10H8" strokeLinecap="round" strokeLinejoin="round" />,
};

/** Sidebar sections, macOS source-list style: a small grey heading over each group. */
type NavSection = { title?: string; links: { href: string; label: string; icon: string; exact?: boolean }[] };

const allSections: NavSection[] = [
  {
    links: [
      { href: "/dashboard", label: "Dashboard", icon: "home" },
      { href: "/", label: "Fakture", icon: "register", exact: true },
      { href: "/klijenti", label: "Klijenti", icon: "clients" },
      { href: "/evidencija", label: "Evidencija", icon: "analytics" },
      { href: "/obracun", label: "Obračun", icon: "partners" },
      { href: "/timesheet", label: "Timesheet", icon: "clock" },
    ],
  },
  {
    title: "Dokumenti",
    links: [
      { href: "/dokumenti", label: "Dokumenti", icon: "folder" },
      { href: "/ugovori", label: "Ugovori", icon: "contracts" },
      { href: "/potpisivanje", label: "Potpisivanje", icon: "sign" },
    ],
  },
  {
    title: "Firma",
    links: [
      { href: "/firma", label: "Info firme", icon: "company" },
      { href: "/uvoz", label: "Uvoz", icon: "import" },
      { href: "/postavke", label: "Postavke", icon: "settings" },
    ],
  },
  {
    title: "Admin",
    links: [
      { href: "/korisnici", label: "Korisnici", icon: "users" },
      { href: "/logovi", label: "Logovi", icon: "logs" },
    ],
  },
];

/** The sections with only the links the user may open; empty sections drop out. */
function sectionsFor(user: PublicUser | undefined): NavSection[] {
  if (!user) return [];
  return allSections
    .map((s) => ({ ...s, links: s.links.filter((l) => mayOpen(user, ruleForPath(l.href))) }))
    .filter((s) => s.links.length > 0);
}

function Icon({ name, className }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={cn("size-[18px] shrink-0", className)} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

/** The logo, linking home; `compact` is the small top bar on phones. */
function Brand({ compact, href, logoSrc }: { compact?: boolean; href: string; logoSrc?: string }) {
  return (
    <Link href={href} className="flex items-center rounded-md py-1 pr-1" aria-label="Početna">
      <Logo className={compact ? "h-7" : "h-9"} priority src={logoSrc} />
    </Link>
  );
}

/** Podešavanje firme progress; set only while steps are left and the user may fill them in. */
export type SetupBadge = { finished: number; total: number; /** Titles of the steps still to do. */ remaining: string[] };

/** The setup checklist entry at the top of the menu, until every step is done or skipped. */
function SetupCard({ setup, active, large }: { setup: SetupBadge; active: boolean; large?: boolean }) {
  const left = setup.total - setup.finished;
  return (
    <Link
      href="/podesavanje"
      aria-current={active ? "page" : undefined}
      className={cn(
        "block rounded-xl bg-white ring-1 ring-inset transition-colors",
        active ? "ring-brand-500/50" : "ring-black/[0.06] hover:ring-brand-500/40",
        large ? "rounded-2xl px-4 py-3.5 shadow-card" : "px-3 py-2.5",
      )}
    >
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className="flex size-5 items-center justify-center rounded-full bg-brand-700 text-white">
          <svg viewBox="0 0 20 20" className="size-3" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M10 5v10M5 10h10" strokeLinecap="round" />
          </svg>
        </span>
        <span className={cn("flex-1 font-semibold text-slate-900", large ? "text-[17px]" : "text-[13px]")}>Podešavanje firme</span>
        <span className={cn("tabular-nums text-slate-500", large ? "text-[15px]" : "text-xs")}>
          {setup.finished}/{setup.total}
        </span>
      </span>
      <span className="mt-2 block h-1 overflow-hidden rounded-full bg-black/[0.06]" aria-hidden="true">
        <span className="block h-full rounded-full bg-brand-700" style={{ width: `${(setup.finished / setup.total) * 100}%` }} />
      </span>
      <span className={cn("mt-1.5 block text-slate-500", large ? "text-[13px]" : "text-[11.5px]")}>
        {left === 1 ? "Ostao je 1 korak" : `Ostalo je ${left} koraka`}: {setup.remaining.join(", ").toLocaleLowerCase("bs")}
      </span>
    </Link>
  );
}

/** Who is signed in, with sign-out, at the foot of the desktop sidebar. */
function ProfileMenu({ signOutAction, user }: { signOutAction: () => Promise<void>; user: PublicUser }) {
  return (
    <Menu
      label="Profil"
      placement="top"
      widthClassName="w-56"
      triggerClassName="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-black/[0.05]"
      trigger={
        <>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-700 text-[12px] font-semibold text-white">{initials(user.name)}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-slate-900">{user.name}</span>
            <span className="block truncate text-xs text-slate-500">{user.role === "admin" ? "Admin" : user.email}</span>
          </span>
          <svg viewBox="0 0 20 20" className="size-4 shrink-0 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
            <path d="m7 8 3-3 3 3M7 12l3 3 3-3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </>
      }
    >
      {() => (
        <>
          <MenuLink href="/profil">
            <Icon name="user" />
            Moj profil
          </MenuLink>
          {hasAccess(user, "postavke") && (
            <MenuLink href="/postavke">
              <Icon name="settings" />
              Postavke
            </MenuLink>
          )}
          <form action={signOutAction}>
            <MenuItem type="submit">
              <Icon name="signOut" />
              Odjava
            </MenuItem>
          </form>
        </>
      )}
    </Menu>
  );
}

const chevron = (
  <svg viewBox="0 0 20 20" className="size-4 shrink-0 text-slate-300" fill="none" stroke="currentColor" strokeWidth="2.25" aria-hidden="true">
    <path d="m8 5 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * App frame. Large screens: a translucent sidebar in the macOS source-list
 * style (grouped links, the profile at its foot) and the page on the canvas
 * beside it, with no top bar. Small screens: a translucent top bar whose menu
 * button opens a full-screen sheet in the iOS Settings style (grouped white
 * lists, large touch rows, the profile and sign-out at the bottom) while the
 * page underneath stays put. The sign-in page gets neither.
 */
export function Nav({
  signOutAction,
  user,
  setup,
  logoSrc,
  children,
}: {
  signOutAction: () => Promise<void>;
  setup?: SetupBadge;
  /** The uploaded logo; the bundled one otherwise. */
  logoSrc?: string;
  /** Undefined only where the frame is not shown (sign-in) or the session just ended. */
  user?: PublicUser;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useTrackNavigation();
  const signIn = pathname.startsWith(SIGN_IN_PATH);

  // The mobile menu closes after every navigation.
  useEffect(() => setOpen(false), [pathname]);

  // While the sheet is open the page under it does not scroll, and Escape closes it.
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (signIn || !user) return <>{children}</>;
  const sections = sectionsFor(user);
  const home = homePath(user);
  const canInvoice = hasAccess(user, "fakture");

  // "Fakture" covers the list and every invoice page, the create form included.
  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href || pathname.startsWith("/fakture/") : pathname === href || pathname.startsWith(`${href}/`);

  const navList = (
    <div className="space-y-5">
      {sections.map((section, i) => (
        <div key={section.title ?? i}>
          {section.title && <p className="mb-1 px-2.5 text-[11px] font-semibold text-slate-400">{section.title}</p>}
          <ul className="space-y-0.5">
            {section.links.map((l) => {
              const active = isActive(l.href, l.exact);
              return (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] transition-colors duration-100",
                      active ? "bg-black/[0.07] font-semibold text-slate-900" : "font-medium text-slate-700 hover:bg-black/[0.04]",
                    )}
                  >
                    <Icon name={l.icon} className={active ? "text-brand-700" : "text-brand-600/80"} />
                    {l.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );

  const newInvoice = canInvoice && (
    <Link
      href="/fakture/nova"
      className="flex h-9 items-center justify-center gap-2 rounded-full bg-brand-700 px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-brand-800 active:scale-[0.97] motion-reduce:active:scale-100"
    >
      <Icon name="create" className="size-4" />
      Nova faktura
    </Link>
  );

  const mobileSheet = (
    <div
      id="mobile-nav"
      className="fixed inset-x-0 bottom-0 top-14 z-30 animate-[sheet-in_200ms_ease-out] overflow-y-auto overscroll-contain bg-[#f5f5f7] px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-4 lg:hidden"
    >
      {canInvoice && (
        <Link
          href="/fakture/nova"
          className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-brand-700 text-[17px] font-semibold text-white transition-[background-color,transform] duration-150 active:scale-[0.98] active:bg-brand-800 motion-reduce:active:scale-100"
        >
          <Icon name="create" className="size-5" />
          Nova faktura
        </Link>
      )}

      {setup && (
        <div className="mt-4">
          <SetupCard setup={setup} active={pathname === "/podesavanje"} large />
        </div>
      )}

      <nav aria-label="Glavna navigacija" className={cn("space-y-6", (canInvoice || setup) && "mt-6")}>
        {sections.map((section, i) => (
          <div key={section.title ?? i}>
            {section.title && <p className="mb-1.5 px-4 text-[13px] font-medium uppercase tracking-[0.02em] text-slate-500">{section.title}</p>}
            <ul className="overflow-hidden rounded-2xl bg-white shadow-card">
              {section.links.map((l) => {
                const active = isActive(l.href, l.exact);
                return (
                  <li key={l.href} className="group">
                    <Link
                      href={l.href}
                      aria-current={active ? "page" : undefined}
                      className="flex h-12 items-center gap-3.5 pl-4 transition-colors active:bg-black/[0.05]"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex size-[30px] shrink-0 items-center justify-center rounded-lg",
                          active ? "bg-brand-700 text-white" : "bg-brand-50 text-brand-700",
                        )}
                      >
                        <Icon name={l.icon} className="size-[18px]" />
                      </span>
                      {/* Hairline between rows starts at the label, iOS style. */}
                      <span className="flex h-full min-w-0 flex-1 items-center gap-2 border-b border-black/[0.06] pr-4 group-last:border-b-0">
                        <span className={cn("flex-1 truncate text-[17px] tracking-[-0.01em]", active ? "font-semibold text-slate-900" : "text-slate-900")}>{l.label}</span>
                        {active && <span className="size-2 rounded-full bg-brand-700" aria-hidden="true" />}
                        {chevron}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="mt-6 overflow-hidden rounded-2xl bg-white shadow-card">
        <div className="flex items-center gap-3.5 border-b border-black/[0.06] px-4 py-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-700 text-[15px] font-semibold text-white">{initials(user.name)}</span>
          <span className="min-w-0">
            <span className="block truncate text-[17px] font-semibold tracking-[-0.01em] text-slate-900">{user.name}</span>
            <span className="block truncate text-[13px] text-slate-500">{user.email}</span>
          </span>
        </div>
        <Link href="/profil" className="flex h-12 items-center border-b border-black/[0.06] px-4 text-[17px] text-slate-900 transition-colors active:bg-black/[0.05]">
          Moj profil
        </Link>
        <form action={signOutAction}>
          <button type="submit" className="flex h-12 w-full items-center px-4 text-left text-[17px] text-danger-600 transition-colors active:bg-black/[0.05]">
            Odjava
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-black/[0.06] bg-[#ececee]/80 backdrop-blur-2xl backdrop-saturate-150 lg:flex">
        <div className="flex h-16 items-center px-5 pt-2">
          <Brand href={home} logoSrc={logoSrc} />
        </div>
        {newInvoice && <div className="px-4 pb-2 pt-3">{newInvoice}</div>}
        <nav aria-label="Glavna navigacija" className="flex-1 overflow-y-auto px-3 py-4">
          {setup && (
            <div className="mb-5">
              <SetupCard setup={setup} active={pathname === "/podesavanje"} />
            </div>
          )}
          {navList}
        </nav>
        <div className="border-t border-black/[0.06] p-2">
          <ProfileMenu signOutAction={signOutAction} user={user} />
        </div>
      </aside>

      <header
        className={cn(
          "sticky top-0 z-40 border-b lg:hidden",
          open ? "border-black/[0.06] bg-[#f5f5f7]" : "border-black/[0.06] bg-[#f5f5f7]/80 backdrop-blur-xl backdrop-saturate-150",
        )}
      >
        <div className="flex h-14 items-center gap-2 px-4 sm:px-6">
          <Brand compact href={home} logoSrc={logoSrc} />
          <div className="ml-auto flex items-center">
            <Button variant="ghost" size="icon" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((o) => !o)} className="size-10 text-slate-800">
              <span className="sr-only">{open ? "Zatvori meni" : "Otvori meni"}</span>
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                {open ? <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" strokeLinecap="round" /> : <path d="M4.5 8h15M4.5 16h15" strokeLinecap="round" />}
              </svg>
            </Button>
          </div>
        </div>
      </header>
      {open && mobileSheet}

      <div className="lg:pl-64">{children}</div>
    </>
  );
}
