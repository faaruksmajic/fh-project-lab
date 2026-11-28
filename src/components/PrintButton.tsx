"use client";

import { Button } from "./ui/Button";

/** Opens the browser's print dialog; only the `.print-area` on the page is printed. */
export function PrintButton({ label = "Printaj" }: { label?: string }) {
  return (
    <Button onClick={() => window.print()}>
      <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
        <path d="M6 7V3h8v4M6 14H4V8h12v6h-2M6 11h8v6H6z" strokeLinejoin="round" />
      </svg>
      {label}
    </Button>
  );
}
