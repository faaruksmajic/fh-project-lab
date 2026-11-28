import type { HTMLAttributes } from "react";
import { cn } from "./cn";

/** The page body: one max width, one gutter, one vertical rhythm. */
export function Page({ className, children, ...rest }: HTMLAttributes<HTMLElement>) {
  return (
    <main className={cn("mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8", className)} {...rest}>
      {children}
    </main>
  );
}
