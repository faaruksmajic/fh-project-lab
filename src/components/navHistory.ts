"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Paths visited inside the app during this page load. Client navigations do
 * not update `document.referrer`, so this is how a back link knows whether
 * the browser's previous entry is the page it would link to anyway.
 */
const visited: string[] = [];

export function useTrackNavigation(): void {
  const pathname = usePathname();
  useEffect(() => {
    if (visited.at(-1) !== pathname) visited.push(pathname);
  }, [pathname]);
}

export function previousPath(): string | undefined {
  return visited.at(-2);
}
