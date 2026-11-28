"use client";

import { useState, useTransition } from "react";
import type { ActionState } from "@/app/actionState";
import { setSettingAction } from "@/app/postavke/actions";
import type { Settings } from "@/domain/settings";
import { ActionError } from "./ActionError";
import { Card, CardHeader } from "./ui/Card";
import { cn } from "./ui/cn";

type BooleanKey = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];

const SWITCHES: { key: BooleanKey; label: string; description: string }[] = [
  {
    key: "showPayment",
    label: "Plaćanje",
    description:
      "Status plaćanja (Plaćena / Nije plaćena): filter i kolona na listi faktura, prekidač na fakturi i Nenaplaćeno u Evidenciji. Kad je isključeno, sačuvani statusi ostaju, samo se ne prikazuju.",
  },
  {
    key: "showHandedOver",
    label: "Predaja klijentu",
    description:
      "Da li je faktura predata klijentu s fiskalnim: kolona Predata i filter na listi faktura i kvačica na fakturi. Kad je isključeno, sačuvane oznake ostaju, samo se ne prikazuju.",
  },
];

function Switch({ checked, disabled, onChange, labelledBy, describedBy }: {
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
  labelledBy: string;
  describedBy: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 focus-visible:ring-offset-2 disabled:opacity-60",
        checked ? "bg-brand-700" : "bg-slate-300",
      )}
    >
      <span
        aria-hidden="true"
        className={cn("inline-block size-5 rounded-full bg-white shadow-sm transition-transform", checked ? "translate-x-5.5" : "translate-x-0.5")}
      />
    </button>
  );
}

/** One switch per setting; each change is saved on its own, right away. */
export function SettingsForm({ settings }: { settings: Settings }) {
  const [values, setValues] = useState(settings);
  const [result, setResult] = useState<ActionState>({});
  const [pending, startTransition] = useTransition();

  const toggle = (key: BooleanKey, value: boolean) => {
    const previous = values[key];
    setValues((v) => ({ ...v, [key]: value }));
    startTransition(async () => {
      const state = await setSettingAction(key, value);
      if (state.error) setValues((v) => ({ ...v, [key]: previous }));
      setResult(state);
    });
  };

  return (
    <Card>
      <CardHeader title="Prikaz" description="Šta se vidi u aplikaciji." />
      <ul className="divide-y divide-slate-100">
        {SWITCHES.map((s) => (
          <li key={s.key} className="flex items-start justify-between gap-6 px-5 py-4">
            <div className="min-w-0">
              <p id={`${s.key}-label`} className="text-sm font-medium text-slate-900">
                {s.label}
              </p>
              <p id={`${s.key}-description`} className="mt-0.5 text-xs leading-relaxed text-slate-500">
                {s.description}
              </p>
            </div>
            <Switch
              checked={values[s.key]}
              disabled={pending}
              onChange={(v) => toggle(s.key, v)}
              labelledBy={`${s.key}-label`}
              describedBy={`${s.key}-description`}
            />
          </li>
        ))}
      </ul>
      {result.error && (
        <div className="px-5 pb-4">
          <ActionError state={result} />
        </div>
      )}
    </Card>
  );
}
