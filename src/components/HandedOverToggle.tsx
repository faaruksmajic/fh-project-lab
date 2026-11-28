"use client";

import { useOptimistic, useTransition } from "react";
import { setHandedOverAction } from "@/app/fakture/actions";
import { cn } from "./ui/cn";

/** One-click mark in the register: the invoice was handed over to the client with the fiscal receipt. */
export function HandedOverToggle({ id, number, handedOver }: { id: string; number: string; handedOver: boolean }) {
  const [pending, startTransition] = useTransition();
  const [checked, setChecked] = useOptimistic(handedOver);

  const toggle = () =>
    startTransition(async () => {
      setChecked(!checked);
      const result = await setHandedOverAction(id, !checked);
      if (result.error) window.alert(result.error);
    });

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={`Faktura ${number} predata klijentu s fiskalnim`}
      title={checked ? "Predata klijentu s fiskalnim; klikni da odznačiš" : "Klikni kad je predaš klijentu s fiskalnim"}
      disabled={pending}
      onClick={toggle}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors disabled:opacity-60",
        checked
          ? "border-success-600/30 bg-success-50 text-success-700 hover:bg-success-100"
          : "border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-800",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex size-3.5 items-center justify-center rounded-sm border",
          checked ? "border-success-600 bg-success-600 text-white" : "border-slate-300",
        )}
      >
        {checked && (
          <svg viewBox="0 0 20 20" className="size-3" fill="none" stroke="currentColor" strokeWidth="3">
            <path d="M5 10.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
      {checked ? "Predata" : "Nije"}
    </button>
  );
}
