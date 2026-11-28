import type { ReactNode } from "react";
import { Breadcrumbs, type Crumb } from "../Breadcrumbs";
import { cn } from "./cn";

interface PageHeaderProps {
  title: ReactNode;
  /** Small label above the title saying what kind of page this is, e.g. "Kartica partnera". */
  eyebrow?: ReactNode;
  description?: ReactNode;
  /** Badges or other inline elements shown next to the title. */
  meta?: ReactNode;
  actions?: ReactNode;
  /** The pages above this one, outermost first; the breadcrumb ends with this page's title. */
  crumbs?: Crumb[];
  /** The breadcrumb's last item when the title is not plain text. */
  crumbLabel?: string;
  className?: string;
}

/**
 * Large title, Apple style: the page name in big, tightly tracked type on the
 * canvas itself, with its actions on the right; no banner competes with the
 * content below.
 */
export function PageHeader({ title, eyebrow, description, meta, actions, crumbs, crumbLabel, className }: PageHeaderProps) {
  return (
    <div className={className}>
      {crumbs && crumbs.length > 0 && <Breadcrumbs trail={crumbs} current={crumbLabel ?? (typeof title === "string" ? title : undefined)} />}
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 pt-1">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-[1.625rem] font-bold leading-tight tracking-[-0.02em] text-slate-900 sm:text-[1.875rem]">{title}</h1>
            {meta}
          </div>
          {/* What kind of page this is (or the date) follows the title as quiet context, never as a label above it. */}
          {eyebrow && <p className="mt-1 text-[15px] font-medium text-slate-500">{eyebrow}</p>}
          {description && <p className={cn("mt-1 max-w-2xl text-[15px] leading-relaxed text-slate-500")}>{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
    </div>
  );
}
