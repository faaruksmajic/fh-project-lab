"use client";

import { type ReactNode, useRef, useState, useTransition } from "react";
import type { ActionState } from "@/app/actionState";
import { Button, type ButtonSize, type ButtonVariant } from "./ui/Button";

interface Props {
  label: string;
  title: string;
  /** Names the consequence the user is agreeing to. */
  message: string;
  confirmLabel: string;
  onConfirm: () => Promise<ActionState>;
  onResult: (state: ActionState) => void;
  tone?: "primary" | "danger";
  /** Look of the trigger button; the confirm button always carries the tone. */
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  /** Replaces the trigger button, e.g. with a menu item; call `open` to show the dialog. */
  trigger?: (open: () => void) => ReactNode;
}

/** Button that opens a confirmation dialog and runs the action only after the user confirms. */
export function ConfirmButton({
  label,
  title,
  message,
  confirmLabel,
  onConfirm,
  onResult,
  tone = "primary",
  variant,
  size,
  className,
  trigger,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);

  const show = () => {
    setOpen(true);
    dialog.current?.showModal();
  };
  const close = () => {
    dialog.current?.close();
    setOpen(false);
  };
  const confirm = () => {
    startTransition(async () => {
      const result = await onConfirm();
      close();
      onResult(result);
    });
  };

  return (
    <>
      {trigger ? (
        trigger(show)
      ) : (
        <Button variant={variant ?? tone} size={size} className={className} onClick={show}>
          {label}
        </Button>
      )}
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-labelledby="confirm-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl bg-white p-0 text-slate-900 shadow-dialog"
      >
        {open && (
          <div className="p-6">
            <div className="flex gap-4">
              <div
                aria-hidden="true"
                className={
                  tone === "danger"
                    ? "flex size-10 shrink-0 items-center justify-center rounded-full bg-danger-50 text-danger-600"
                    : "flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"
                }
              >
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2">
                  {tone === "danger" ? (
                    <path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" strokeLinecap="round" strokeLinejoin="round" />
                  ) : (
                    <path d="M12 8h.01M11 12h1v4h1M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" strokeLinecap="round" strokeLinejoin="round" />
                  )}
                </svg>
              </div>
              <div className="min-w-0">
                <h2 id="confirm-title" className="text-base font-semibold">
                  {title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{message}</p>
              </div>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={close} disabled={pending}>
                Odustani
              </Button>
              <Button variant={tone} onClick={confirm} pending={pending}>
                {pending ? "Sačekaj…" : confirmLabel}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
