"use client";

import { useEffect, useRef } from "react";
import { Button, buttonClasses } from "./ui/Button";

export interface PdfDialogState {
  /** URL of the PDF to show (a stored PDF or a blob URL of a preview). */
  src?: string;
  loading?: boolean;
  /** Messages shown instead of the PDF, e.g. why a preview is not possible. */
  errors?: string[];
}

interface Props {
  title: string;
  state: PdfDialogState | null;
  onClose: () => void;
}

/**
 * PDF shown in a dialog over the current page. Phones that render only the
 * first page inside a frame can still open the whole file in a new tab.
 */
export function PdfDialog({ title, state, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const open = state !== null;

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-label={title}
      className="m-auto h-[calc(100dvh-1rem)] max-h-none w-[calc(100%-1rem)] max-w-5xl overflow-hidden rounded-xl bg-white p-0 text-slate-900 shadow-dialog sm:h-[calc(100dvh-4rem)] sm:w-[calc(100%-4rem)]"
    >
      {open && (
        <div className="flex h-full flex-col">
          <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-2.5">
            <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h2>
            {state.src && (
              <a href={state.src} target="_blank" rel="noopener" className={buttonClasses("ghost", "sm")}>
                Nova kartica
              </a>
            )}
            <Button variant="secondary" size="sm" onClick={onClose} autoFocus>
              Zatvori
            </Button>
          </div>
          <div className="min-h-0 flex-1 bg-slate-100">
            {state.loading && (
              <p className="p-6 text-sm text-slate-500" role="status">
                Pripremam PDF…
              </p>
            )}
            {state.errors && (
              <div className="p-6" role="alert">
                <p className="text-sm font-medium text-danger-700">Pregled nije moguć:</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                  {state.errors.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>
              </div>
            )}
            {state.src && <iframe src={state.src} title={title} className="size-full border-0 bg-white" />}
          </div>
        </div>
      )}
    </dialog>
  );
}
