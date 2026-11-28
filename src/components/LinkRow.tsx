"use client";

import { useRouter } from "next/navigation";
import type { HTMLAttributes, MouseEvent } from "react";
import { cn } from "./ui/cn";

interface Props extends HTMLAttributes<HTMLTableRowElement> {
  href: string;
}

/**
 * Table row that opens `href` on click, while real links and buttons inside it
 * keep working. The row's primary cell still holds a real link for keyboards
 * and screen readers.
 */
export function LinkRow({ href, className, onClick, children, ...rest }: Props) {
  const router = useRouter();

  const handle = (e: MouseEvent<HTMLTableRowElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const target = e.target as HTMLElement;
    if (target.closest("a, button, input, select, textarea, label")) return;
    router.push(href);
  };

  return (
    <tr className={cn("cursor-pointer transition-colors hover:bg-slate-50", className)} onClick={handle} {...rest}>
      {children}
    </tr>
  );
}
