import type { HTMLAttributes } from "react";
import type { InvoiceState, PaymentStatus } from "@/domain/types";
import { cn } from "./cn";

export type BadgeTone = "neutral" | "brand" | "success" | "warning" | "danger";

const tones: Record<BadgeTone, string> = {
  neutral: "text-slate-500",
  brand: "text-brand-600",
  success: "text-success-700",
  warning: "text-warning-700",
  danger: "text-danger-700",
};


interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  /** Ignored: statuses are colored words, never pills with dots (UI8 rule). */
  dot?: boolean;
}

export function Badge({ tone = "neutral", dot: _dot, className, children, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap text-[13px] font-semibold",
        tones[tone],
        className,
      )}
      {...rest}
    >
      {children}
    </span>
  );
}

const stateTone: Record<InvoiceState, BadgeTone> = {
  Izdata: "brand",
  Poslana: "success",
  Stornirana: "danger",
};

/** Lifecycle state of an invoice; the stornirana state prints as STORNO. */
export function StateBadge({ state, className }: { state: InvoiceState; className?: string }) {
  return (
    <Badge tone={stateTone[state]} className={className}>
      {state === "Stornirana" ? "STORNO" : state}
    </Badge>
  );
}

export function PaymentBadge({ status, className }: { status: PaymentStatus; className?: string }) {
  return (
    <Badge tone={status === "Plaćena" ? "neutral" : "warning"} className={className}>
      {status}
    </Badge>
  );
}

/** The fiscal receipt number of an invoice made in the app is not entered yet. */
export function MissingBfBadge({ className }: { className?: string }) {
  return (
    <Badge tone="warning" className={className}>
      Nema BF
    </Badge>
  );
}

export function ReviewBadge({ title, className }: { title?: string; className?: string }) {
  return (
    <Badge tone="warning" title={title} className={className}>
      Za provjeru
    </Badge>
  );
}
