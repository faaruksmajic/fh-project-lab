import type { ReactNode } from "react";
import { cn } from "./cn";

interface EmptyStateProps {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  /** Compact variant for "no results" inside a list. */
  compact?: boolean;
  className?: string;
  /** Heading level; the main empty state uses h2. */
  as?: "h2" | "h3" | "p";
}

export function EmptyState({ title, description, action, icon, compact, className, as: Heading = "h2" }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center rounded-2xl bg-white text-center shadow-card",
        compact ? "px-6 py-10" : "px-6 py-16",
        className,
      )}
    >
      {icon && (
        <div className="mb-4 flex size-11 items-center justify-center rounded-full bg-slate-100 text-slate-500">{icon}</div>
      )}
      <Heading className={cn("font-semibold text-slate-900", compact ? "text-sm" : "text-base")}>{title}</Heading>
      {description && <p className="mt-1.5 max-w-md text-sm leading-relaxed text-slate-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
