"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { previousPath } from "./navHistory";

/**
 * "Back" that returns to the list as it was left (filters, year, scroll) when
 * the user came from there, and otherwise simply opens `href`, so it never
 * leads back into a form that was just saved.
 */
export function BackLink({ href, label }: { href: string; label: string }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        if (previousPath() === new URL(href, window.location.origin).pathname) {
          e.preventDefault();
          router.back();
        }
      }}
      className="-ml-2 mb-2 inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
    >
      <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 5l-5 5 5 5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {label}
    </Link>
  );
}
