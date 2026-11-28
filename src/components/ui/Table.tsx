import type { HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from "react";
import { cn } from "./cn";

/**
 * Scroll container; on narrow screens the table scrolls inside it, never the
 * page. It is positioned so that absolutely placed descendants (sr-only text)
 * stay inside it instead of widening the document.
 */
export function TableContainer({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("relative overflow-x-auto rounded-xl bg-white shadow-card", className)} {...rest}>
      {children}
    </div>
  );
}

/**
 * Below the `md` breakpoint a stacked table turns every row into a card: the
 * header is hidden and the cells wrap as a flex row, so the caller arranges
 * them with `max-md:` order and width classes on each cell.
 */
const STACKED = cn(
  "max-md:block max-md:[&_tbody]:block max-md:[&_thead]:hidden",
  "max-md:[&_tbody>tr]:flex max-md:[&_tbody>tr]:flex-wrap max-md:[&_tbody>tr]:items-center",
  "max-md:[&_tbody>tr]:gap-x-2 max-md:[&_tbody>tr]:gap-y-1.5 max-md:[&_tbody>tr]:px-4 max-md:[&_tbody>tr]:py-3.5",
  "max-md:[&_td]:p-0",
);

export function Table({ className, stacked, children, ...rest }: HTMLAttributes<HTMLTableElement> & { stacked?: boolean }) {
  return (
    <table className={cn("w-full border-collapse text-sm", stacked && STACKED, className)} {...rest}>
      {children}
    </table>
  );
}

export function THead({ className, children, ...rest }: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead className={cn(className)} {...rest}>
      {children}
    </thead>
  );
}

export function TBody({ className, children, ...rest }: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody className={cn("divide-y divide-slate-100 [&>tr]:transition-colors [&>tr:hover]:bg-brand-50/60", className)} {...rest}>
      {children}
    </tbody>
  );
}

interface CellProps {
  /** Right-aligned, tabular numerals: for amounts and counts. */
  numeric?: boolean;
}

export function Th({ className, numeric, children, ...rest }: ThHTMLAttributes<HTMLTableCellElement> & CellProps) {
  return (
    <th
      scope="col"
      className={cn(
        "whitespace-nowrap border-b border-slate-100 px-4 py-3 text-left text-[13px] font-medium text-slate-500",
        numeric && "text-right",
        className,
      )}
      {...rest}
    >
      {children}
    </th>
  );
}

export function Td({ className, numeric, children, ...rest }: TdHTMLAttributes<HTMLTableCellElement> & CellProps) {
  return (
    <td className={cn("px-4 py-3 align-middle text-slate-700", numeric && "tnum text-right whitespace-nowrap", className)} {...rest}>
      {children}
    </td>
  );
}
