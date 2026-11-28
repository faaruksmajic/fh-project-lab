import type { ReactNode } from "react";
import { cn } from "./cn";

interface StatTileProps {
  /** Sentence case, no trailing colon. */
  label: ReactNode;
  value: ReactNode;
  /** Unit printed after the value, e.g. BAM. */
  unit?: string;
  /** Qualifier under the label, e.g. which period the value covers. */
  note?: ReactNode;
  /** Optional breakdown rows under the value (label/value pairs). */
  rows?: Array<{ label: string; value: string }>;
  className?: string;
  /** Tinted hero surface: money in (mint) or money still owed (peach). */
  tone?: "plain" | "mint" | "peach";
}

/**
 * Headline number. The value uses proportional figures (large standalone
 * numbers); only the breakdown rows align as a column with tabular figures.
 */
export function StatTile({ label, value, unit, note, rows, className, tone = "plain" }: StatTileProps) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-2xl px-5 py-4 sm:px-6 sm:py-5",
        tone === "mint" && "bg-mint-50 shadow-[0_0_0_1px_oklch(0.6_0.1_162/0.14)]",
        tone === "peach" && "bg-peach-50 shadow-[0_0_0_1px_oklch(0.6_0.1_45/0.14)]",
        tone === "plain" && "bg-white shadow-card",
        className,
      )}
    >
      <p className="text-sm font-medium text-slate-600">{label}</p>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5">
        <span className="tnum text-[1.625rem] font-bold leading-none tracking-[-0.02em] text-slate-900 sm:text-[2.125rem]">{value}</span>
        {/* The literal space keeps "1234,56 BAM" as one phrase for assistive tech and text matching. */}
        {unit && (
          <>
            {" "}
            <span className="text-sm font-semibold text-slate-500">{unit}</span>
          </>
        )}
      </p>
      {note && <p className="mt-2 text-[13px] text-slate-600">{note}</p>}
      {rows && rows.length > 0 && (
        <dl className="mt-3 divide-y divide-slate-100 border-t border-slate-100 text-sm">
          {rows.map((r) => (
            <div key={r.label} className="flex items-center justify-between gap-4 py-1.5">
              <dt className="text-slate-500">{r.label}</dt>
              <dd className="tnum font-medium text-slate-800">{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
