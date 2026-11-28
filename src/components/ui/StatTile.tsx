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
}

/**
 * Headline number. The value uses proportional figures (large standalone
 * numbers); only the breakdown rows align as a column with tabular figures.
 */
export function StatTile({ label, value, unit, note, rows, className }: StatTileProps) {
  return (
    <div className={cn("min-w-0 rounded-2xl bg-white px-4 py-3.5 shadow-card sm:px-5 sm:py-4", className)}>
      <p className="text-[13px] font-medium text-slate-600">{label}</p>
      <p className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5">
        <span className="text-xl font-semibold leading-none tracking-tight text-slate-900 sm:text-[1.75rem]">{value}</span>
        {/* The literal space keeps "1234,56 BAM" as one phrase for assistive tech and text matching. */}
        {unit && (
          <>
            {" "}
            <span className="text-sm font-medium text-slate-500">{unit}</span>
          </>
        )}
      </p>
      {note && <p className="mt-1.5 text-xs text-slate-500">{note}</p>}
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
