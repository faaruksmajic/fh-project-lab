"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { previousPath } from "./navHistory";

export interface Crumb {
  href: string;
  label: string;
}

/**
 * Where the page sits: each ancestor is a link, the page itself is plain text.
 * A crumb the user just came from goes back in history instead, so the list
 * returns as it was left (filters, year, scroll).
 */
export function Breadcrumbs({ trail, current }: { trail: Crumb[]; current?: string }) {
  const router = useRouter();
  return (
    <nav aria-label="Putanja" className="mb-3">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
        {trail.map((c) => (
          <li key={c.href} className="flex items-center gap-1.5">
            <Link
              href={c.href}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                if (previousPath() === new URL(c.href, window.location.origin).pathname) {
                  e.preventDefault();
                  router.back();
                }
              }}
              className="rounded font-medium text-brand-700 underline-offset-4 hover:text-brand-900 hover:underline"
            >
              {c.label}
            </Link>
            <svg viewBox="0 0 20 20" className="size-3.5 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M8 5l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </li>
        ))}
        {current && (
          <li aria-current="page" className="max-w-[60vw] truncate font-medium text-slate-600">
            {current}
          </li>
        )}
      </ol>
    </nav>
  );
}
