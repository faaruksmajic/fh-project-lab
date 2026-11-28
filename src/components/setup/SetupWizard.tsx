"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import type { ActionState } from "@/app/actionState";
import {
  reopenSetupStepAction,
  saveSetupDetailsAction,
  skipAllSetupAction,
  skipSetupStepAction,
  uploadBrandImageAction,
} from "@/app/podesavanje/actions";
import type { CompanyInfo } from "@/domain/companyInfo";
import {
  type BrandImageKey,
  REQUIRED_SETUP_FIELDS,
  SETUP_FIELDS,
  SETUP_STEPS,
  type SetupStepKey,
  type StepStatus,
} from "@/domain/setup";
import { ActionError } from "../ActionError";
import { Button, ButtonLink } from "../ui/Button";
import { cn } from "../ui/cn";
import { Field, Hint, Input, Textarea } from "../ui/Field";
import placeholderLogo from "@/assets/logo.png";

type Statuses = Record<SetupStepKey, StepStatus>;

const STATUS_LABEL: Record<StepStatus, string> = {
  done: "Urađeno",
  skipped: "Preskočeno",
  todo: "",
};

/** Where an image step's current picture comes from (the placeholder until something is uploaded). */
function imageSrc(key: BrandImageKey, version?: string): string {
  if (key === "logo")
    return version
      ? `/api/logo?v=${encodeURIComponent(version)}`
      : placeholderLogo.src;
  return `/api/pecati/${key}${version ? `?v=${encodeURIComponent(version)}` : ""}`;
}

function StepMarker({
  index,
  status,
  active,
}: {
  index: number;
  status: StepStatus;
  active: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold",
        status === "done" && "bg-success-600 text-white",
        status === "skipped" && "bg-slate-200 text-slate-500",
        status === "todo" &&
          (active
            ? "bg-brand-700 text-white"
            : "bg-white text-slate-500 ring-1 ring-inset ring-black/[0.12]"),
      )}
    >
      {status === "done" ? (
        <svg
          viewBox="0 0 20 20"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
        >
          <path
            d="m5 10.5 3.2 3L15 6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : status === "skipped" ? (
        <svg
          viewBox="0 0 20 20"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
        >
          <path d="M6 10h8" strokeLinecap="round" />
        </svg>
      ) : (
        index + 1
      )}
    </span>
  );
}

/** "Preskoči" for one step; a small form so it works like every other action. */
function SkipButton({
  step,
  onDone,
}: {
  step: SetupStepKey;
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    skipSetupStepAction,
    {},
  );
  useEffect(() => {
    if (state.ok) onDone();
  }, [state, onDone]);
  return (
    <form action={action}>
      <input type="hidden" name="key" value={step} />
      <Button type="submit" variant="ghost" pending={pending}>
        Preskoči
      </Button>
    </form>
  );
}

function DetailsStep({
  info,
  onDone,
}: {
  info: CompanyInfo;
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    saveSetupDetailsAction,
    {},
  );
  useEffect(() => {
    if (state.ok) onDone();
  }, [state, onDone]);
  return (
    <div>
      <form
        action={action}
        id="setup-details"
        className="grid gap-4 sm:grid-cols-2"
      >
        {SETUP_FIELDS.map((f) => {
          const required = REQUIRED_SETUP_FIELDS.includes(f.key);
          const error = state.fieldErrors?.[f.key];
          return (
            <Field
              key={f.key}
              label={required ? `${f.label} *` : f.label}
              htmlFor={`setup-${f.key}`}
              error={error}
              className={f.wide ? "sm:col-span-2" : undefined}
            >
              {f.multiline ? (
                <Textarea id={`setup-${f.key}`} name={f.key} defaultValue={info[f.key]} placeholder={f.placeholder} rows={2} aria-invalid={error ? true : undefined} />
              ) : (
                <Input
                id={`setup-${f.key}`}
                name={f.key}
                defaultValue={info[f.key]}
                placeholder={f.placeholder}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `setup-${f.key}-error` : undefined}
              />
              )}
            </Field>
          );
        })}
      </form>
      <ActionError state={state} className="mt-4" />
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          form="setup-details"
          variant="primary"
          pending={pending}
        >
          Sačuvaj i nastavi
        </Button>
        <SkipButton step="podaci" onDone={onDone} />
        <span className="ml-auto text-xs text-slate-500">
          * obavezno. Ostalo možeš dopuniti u Info firme.
        </span>
      </div>
    </div>
  );
}

function ImageStep({
  step,
  version,
  onDone,
}: {
  step: BrandImageKey;
  version?: string;
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    uploadBrandImageAction,
    {},
  );
  const [preview, setPreview] = useState<string>();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state.ok) {
      setPreview(undefined);
      if (input.current) input.current.value = "";
      onDone();
    }
  }, [state, onDone]);
  useEffect(
    () => () => void (preview && URL.revokeObjectURL(preview)),
    [preview],
  );

  const current = preview ?? imageSrc(step, version);
  const error = state.fieldErrors?.file;

  return (
    <div>
      <form action={action} id={`setup-image-${step}`}>
        <input type="hidden" name="key" value={step} />
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="flex h-32 w-full shrink-0 items-center justify-center rounded-xl bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#fff_0%_50%)] bg-[length:16px_16px] p-3 ring-1 ring-inset ring-black/[0.06] sm:w-48">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={current}
              alt={
                preview
                  ? "Nova slika"
                  : version
                    ? "Trenutna slika"
                    : "Privremena slika"
              }
              className="max-h-full max-w-full object-contain"
            />
          </div>
          <div className="min-w-0 flex-1">
            <Field
              label={version ? "Zamijeni sliku" : "Izaberi sliku"}
              htmlFor={`setup-file-${step}`}
              error={error}
            >
              <input
                ref={input}
                id={`setup-file-${step}`}
                name="file"
                type="file"
                accept="image/png,image/jpeg"
                required
                aria-invalid={error ? true : undefined}
                aria-describedby={
                  error ? `setup-file-${step}-error` : undefined
                }
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  setPreview(f ? URL.createObjectURL(f) : undefined);
                }}
                className="block w-full text-sm text-slate-600 file:mr-3 file:h-9 file:cursor-pointer file:rounded-full file:border-0 file:bg-brand-50 file:px-4 file:text-sm file:font-medium file:text-brand-700 hover:file:bg-brand-100"
              />
              {!error && (
                <Hint>
                  PNG ili JPG, najviše 2 MB.{" "}
                  {step === "logo"
                    ? "Najbolje vodoravni logo s prozirnom pozadinom."
                    : "PNG s prozirnom pozadinom da se ne vidi bijeli okvir na dokumentu."}
                </Hint>
              )}
            </Field>
          </div>
        </div>
      </form>
      {!error && <ActionError state={state} className="mt-4" />}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          form={`setup-image-${step}`}
          variant="primary"
          pending={pending}
        >
          Učitaj i nastavi
        </Button>
        <SkipButton step={step} onDone={onDone} />
      </div>
    </div>
  );
}

function ReopenButton({ step }: { step: SetupStepKey }) {
  const [, action, pending] = useActionState<ActionState, FormData>(
    reopenSetupStepAction,
    {},
  );
  return (
    <form action={action}>
      <input type="hidden" name="key" value={step} />
      <Button type="submit" variant="ghost" size="sm" pending={pending}>
        Vrati na listu
      </Button>
    </form>
  );
}

/**
 * Podešavanje firme: four steps in a column. The first open step is expanded;
 * a finished or skipped step collapses to one line and can be opened again.
 * Once nothing is left to do the sidebar entry disappears.
 */
export function SetupWizard({
  info,
  statuses,
  imageVersions,
}: {
  info: CompanyInfo;
  statuses: Statuses;
  imageVersions: Partial<Record<BrandImageKey, string>>;
}) {
  const firstOpen = SETUP_STEPS.find((s) => statuses[s.key] === "todo")?.key;
  const [expanded, setExpanded] = useState<SetupStepKey | undefined>(firstOpen);
  const [skipAll, skipAllAction, skippingAll] = useActionState<
    ActionState,
    FormData
  >(skipAllSetupAction, {});

  // After a save or skip the server sends new statuses: move on to the next open step.
  useEffect(() => setExpanded(firstOpen), [firstOpen]);
  const advance = () => setExpanded(firstOpen);

  const finished = SETUP_STEPS.filter((s) => statuses[s.key] !== "todo").length;
  const allDone = finished === SETUP_STEPS.length;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4">
        <div
          className="h-2 flex-1 overflow-hidden rounded-full bg-black/[0.06]"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={SETUP_STEPS.length}
          aria-valuenow={finished}
          aria-label="Napredak"
        >
          <div
            className="h-full rounded-full bg-brand-700 transition-[width] duration-300"
            style={{ width: `${(finished / SETUP_STEPS.length) * 100}%` }}
          />
        </div>
        <span className="text-sm font-medium tabular-nums text-slate-600">
          {finished} od {SETUP_STEPS.length}
        </span>
      </div>

      {allDone && (
        <div className="rounded-2xl bg-success-50 px-5 py-4 ring-1 ring-inset ring-success-600/20">
          <p className="text-[15px] font-semibold text-slate-900">
            Podešavanje je završeno
          </p>
          <p className="mt-0.5 text-sm text-slate-600">
            Stavka je nestala iz menija. Podatke mijenjaš u{" "}
            <Link
              href="/firma"
              className="font-medium text-brand-700 underline underline-offset-2"
            >
              Info firme
            </Link>
            , a slike ovdje u bilo kojem trenutku.
          </p>
          <ButtonLink href="/fakture/nova" variant="primary" className="mt-3">
            Napravi prvu fakturu
          </ButtonLink>
        </div>
      )}

      <ol className="overflow-hidden rounded-2xl bg-white shadow-card">
        {SETUP_STEPS.map((step, i) => {
          const status = statuses[step.key];
          const open = expanded === step.key;
          return (
            <li
              key={step.key}
              className="border-b border-black/[0.06] last:border-b-0"
            >
              <div className="flex items-center gap-3.5 px-5 py-4">
                <StepMarker index={i} status={status} active={open} />
                <button
                  type="button"
                  onClick={() => setExpanded(open ? undefined : step.key)}
                  aria-expanded={open}
                  aria-controls={`step-${step.key}`}
                  className="min-w-0 flex-1 text-left"
                >
                  <span
                    className={cn(
                      "block text-[15px] font-semibold tracking-[-0.01em]",
                      status === "skipped"
                        ? "text-slate-500"
                        : "text-slate-900",
                    )}
                  >
                    {step.title}
                  </span>
                  <span className="block text-[13px] text-slate-500">
                    {step.description}
                  </span>
                </button>
                {status !== "todo" && (
                  <span className="hidden text-xs font-medium text-slate-500 sm:inline">
                    {STATUS_LABEL[status]}
                  </span>
                )}
                {status === "skipped" && !open && (
                  <ReopenButton step={step.key} />
                )}
                <svg
                  viewBox="0 0 20 20"
                  className={cn(
                    "size-4 shrink-0 text-slate-400 transition-transform",
                    open && "rotate-180",
                  )}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path
                    d="m6 8 4 4 4-4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              {open && (
                <div
                  id={`step-${step.key}`}
                  className="px-5 pb-5 sm:pl-[3.875rem]"
                >
                  {step.key === "podaci" ? (
                    <DetailsStep info={info} onDone={advance} />
                  ) : (
                    <ImageStep
                      step={step.key}
                      version={imageVersions[step.key]}
                      onDone={advance}
                    />
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {!allDone && (
        <form
          action={skipAllAction}
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <p className="text-sm text-slate-500">
            Nije sad vrijeme? Preskoči sve i makni ovo iz menija.
          </p>
          <Button type="submit" variant="secondary" pending={skippingAll}>
            Preskoči sve
          </Button>
          <ActionError state={skipAll} className="w-full" />
        </form>
      )}
    </div>
  );
}
