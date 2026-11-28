"use client";

import { useState } from "react";
import { PdfDialog, type PdfDialogState } from "./PdfDialog";
import { Button } from "./ui/Button";

/** The invoice's PDF, previewed in a dialog over the invoice page. */
export function InvoicePdf({ id, number, hasPdf }: { id: string; number: string; hasPdf: boolean }) {
  const [preview, setPreview] = useState<PdfDialogState | null>(null);
  if (!hasPdf) return null;
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setPreview({ src: `/api/pdf/${encodeURIComponent(id)}` })}>
        <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <path d="M11 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5zm0 0v4h4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Pregled PDF-a
      </Button>
      <PdfDialog title={`Faktura ${number}`} state={preview} onClose={() => setPreview(null)} />
    </>
  );
}
