"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useTransition } from "react";
import type { ClientOption } from "@/services/dashboard";
import { Select } from "../ui/Field";
import { Spinner } from "../ui/Button";
import { cn } from "../ui/cn";

export interface FilterValues {
  /** `sve` or a four-digit year. */
  godina: string;
  klijent: string;
  placanje: string;
  predaja: string;
  bezbf: boolean;
  provjera: boolean;
}

/**
 * Filters that apply the moment they change: the year as a segmented control,
 * the rest as compact menus and a toggle. Values live in the URL, so a filtered
 * list can be bookmarked; without JavaScript the hidden submit button still works.
 */
export function DashboardFilters({
  values,
  years,
  clients,
  currentYear,
  showPayment,
  showHandedOver,
  shown,
}: {
  values: FilterValues;
  years: number[];
  clients: ClientOption[];
  currentYear: number;
  showPayment: boolean;
  showHandedOver: boolean;
  /** How many invoices the list shows right now. */
  shown: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const active =
    values.godina !== String(currentYear) || !!values.klijent || !!values.placanje || !!values.predaja || values.bezbf || values.provjera;

  function apply(form: HTMLFormElement) {
    const params = new URLSearchParams();
    for (const [key, value] of new FormData(form)) {
      // The current year is the default, and empty menus mean "all": both stay out of the URL.
      if (typeof value !== "string" || value === "" || (key === "godina" && value === String(currentYear))) continue;
      params.set(key, value);
    }
    const query = params.toString();
    startTransition(() => router.replace(query ? `/?${query}` : "/", { scroll: false }));
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    apply(e.currentTarget);
  }

  const segments = [...years.map((y) => ({ value: String(y), label: String(y) })), { value: "sve", label: "Sve" }];

  return (
    <form
      method="get"
      action="/"
      aria-label="Filteri"
      onSubmit={onSubmit}
      onChange={(e) => apply(e.currentTarget)}
      className="flex flex-wrap items-center gap-x-3 gap-y-3"
    >
      <fieldset className="min-w-0 max-w-full overflow-x-auto">
        <legend className="sr-only">Godina</legend>
        <div className="inline-flex rounded-xl bg-slate-200/70 p-1">
          {segments.map((s) => (
            <label key={s.value} className="relative">
              <input
                type="radio"
                name="godina"
                value={s.value}
                defaultChecked={values.godina === s.value}
                className="peer sr-only"
              />
              <span
                className={cn(
                  "tnum block cursor-pointer select-none rounded-lg px-3.5 py-1.5 text-sm font-medium text-slate-600 transition-[background-color,color,box-shadow,transform] duration-150 ease-out",
                  "hover:text-slate-900 active:scale-[0.97] motion-reduce:active:scale-100",
                  "peer-checked:bg-white peer-checked:text-slate-900 peer-checked:shadow-sm",
                  "peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500",
                )}
              >
                {s.label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <Select name="klijent" aria-label="Klijent" defaultValue={values.klijent} className="w-full sm:w-52">
        <option value="">Svi klijenti</option>
        {clients.map((c) => (
          <option key={c.key} value={c.key}>
            {c.name}
          </option>
        ))}
      </Select>
      {showPayment && (
        <Select name="placanje" aria-label="Plaćanje" defaultValue={values.placanje} className="max-sm:w-[calc(50%-0.375rem)] sm:w-40">
          <option value="">Sva plaćanja</option>
          <option value="neplacena">Nije plaćena</option>
          <option value="placena">Plaćena</option>
        </Select>
      )}
      {showHandedOver && (
        <Select name="predaja" aria-label="Predaja klijentu" defaultValue={values.predaja} className="max-sm:w-[calc(50%-0.375rem)] sm:w-44">
          <option value="">Sve predaje</option>
          <option value="predate">Predate s fiskalnim</option>
          <option value="nepredate">Nisu predate</option>
        </Select>
      )}
      <label className="relative">
        <input type="checkbox" name="bezbf" value="1" defaultChecked={values.bezbf} className="peer sr-only" />
        <span
          className={cn(
            "inline-flex h-9 cursor-pointer select-none items-center rounded-full border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 transition-[background-color,border-color,color,transform] duration-150 ease-out",
            "hover:border-slate-400 active:scale-[0.97] motion-reduce:active:scale-100",
            "peer-checked:border-brand-700 peer-checked:bg-brand-700 peer-checked:text-white",
            "peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 peer-focus-visible:ring-offset-1",
          )}
        >
          Bez BF-a
        </span>
      </label>
      {/* Review filter only arrives from the overview link; keep it while other filters change. */}
      {values.provjera && <input type="hidden" name="provjera" value="1" />}

      <div className="ml-auto flex items-center gap-3 text-sm">
        {pending && <Spinner className="text-slate-400" />}
        <span className="text-slate-500" aria-live="polite">
          {shown}
        </span>
        {active && (
          <Link href="/" scroll={false} className="font-medium text-brand-700 hover:underline">
            Poništi
          </Link>
        )}
      </div>
      <noscript>
        <button type="submit" className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">
          Primijeni
        </button>
      </noscript>
    </form>
  );
}
