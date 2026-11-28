import type { HTMLAttributes } from "react";
import type { InvoiceState, PaymentStatus } from "@/domain/types";
import { cn } from "./cn";

export type BadgeTone = "neutral" | "brand" | "success" | "warning" | "danger";

const tones: Record<BadgeTone, string> = {
  neutral: "bg-black/[0.05] text-slate-600",
  brand: "bg-brand-50 text-brand-700",
  success: "bg-success-50 text-success-700",
  warning: "bg-warning-50 text-warning-800",
  danger: "bg-danger-50 text-danger-700",
};

const dots: Record<BadgeTone, string> = {
  neutral: "bg-slate-400",
  brand: "bg-brand-500",
  success: "bg-success-600",
  warning: "bg-warning-700",
  danger: "bg-danger-600",
};

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  /** Adds a small colored dot so the state does not rely on color alone. */
  dot?: boolean;
}

export function Badge({ tone = "neutral", dot, className, children, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium",
        tones[tone],
        className,
      )}
      {...rest}
    >
      {dot && <span aria-hidden="true" className={cn("size-1.5 rounded-full", dots[tone])} />}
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
    <Badge tone={stateTone[state]} dot className={className}>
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
