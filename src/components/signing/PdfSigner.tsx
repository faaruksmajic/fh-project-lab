"use client";

import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { STAMPS, type StampKey } from "@/assets/pecati";
import { hasDigitalSignature, type Placement, StampingError, stampPdf } from "@/domain/stamping";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { cn } from "../ui/cn";

/** A page's size in PDF points as viewers show it (rotation applied). */
type PageSize = { width: number; height: number };

/** Default printed width, in points, of each image when first added (stamp ≈ 3.4 cm, signature ≈ 3 cm). */
const DEFAULT_WIDTH_PT: Record<StampKey, number> = { "pecat": 96, "potpis": 85 };
/** Where a new image lands on the page, as fractions: stamp bottom right, signature bottom left. */
const DEFAULT_SPOT: Record<StampKey, { left: number; top: number }> = {
  "pecat": { left: 0.62, top: 0.74 },
  "potpis": { left: 0.18, top: 0.76 },
};
const MAX_FILE_BYTES = 50 * 1024 * 1024;

const imageUrl = (key: StampKey) => `/api/pecati/${key}`;

async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  return pdfjs;
}

/** Height ÷ width of each image, read once from the files themselves. */
function useAspectRatios(): Record<StampKey, number> | null {
  const [ratios, setRatios] = useState<Record<StampKey, number> | null>(null);
  useEffect(() => {
    const keys = Object.keys(STAMPS) as StampKey[];
    Promise.all(
      keys.map(
        (k) =>
          new Promise<number>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img.naturalHeight / img.naturalWidth);
            img.onerror = reject;
            img.src = imageUrl(k);
          }),
      ),
    ).then(
      (values) => setRatios(Object.fromEntries(keys.map((k, i) => [k, values[i]])) as Record<StampKey, number>),
      () => setRatios(null),
    );
  }, []);
  return ratios;
}

/** Draws one PDF page onto a canvas that fills its container's width. */
function PageCanvas({ pdf, index }: { pdf: PDFDocumentProxy; index: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<void> } | undefined;
    (async () => {
      const page = await pdf.getPage(index + 1);
      const canvas = ref.current;
      if (cancelled || !canvas) return;
      // Sharp on retina without drawing huge bitmaps: about 1000 CSS px wide, at most 2× density.
      const base = page.getViewport({ scale: 1 });
      const scale = (1000 / base.width) * Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      task = page.render({ canvas, viewport });
      await task.promise.catch(() => {});
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdf, index]);
  return <canvas ref={ref} className="block h-full w-full" />;
}

type Gesture = {
  id: string;
  mode: "move" | "resize";
  startX: number;
  startY: number;
  start: Placement;
  rect: DOMRect;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

/**
 * Potpisivanje: upload a PDF, drop the stamp and/or the signature on any page,
 * drag and resize them, then download the stamped copy. Everything happens in
 * the browser; the document is never sent to the server.
 */
export function PdfSigner() {
  const ratios = useAspectRatios();
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pages, setPages] = useState<PageSize[]>([]);
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"loading" | "saving" | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const gesture = useRef<Gesture | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /** The pdf.js loading task; destroying it frees the open document and its worker. */
  const loading = useRef<{ destroy: () => Promise<void> } | null>(null);

  const signed = file ? hasDigitalSignature(file.bytes) : false;

  async function open(f: File) {
    setError(null);
    if (f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) {
      setError("Može se učitati samo PDF. Word dokument prvo sačuvaj kao PDF.");
      return;
    }
    if (f.size > MAX_FILE_BYTES) {
      setError("Fajl je veći od 50 MB.");
      return;
    }
    setBusy("loading");
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const pdfjs = await loadPdfjs();
      // pdf.js takes ownership of the buffer it gets, so it reads a copy and the original stays for saving.
      const task = pdfjs.getDocument({ data: bytes.slice() });
      const doc = await task.promise;
      const sizes: PageSize[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const vp = (await doc.getPage(i)).getViewport({ scale: 1 });
        sizes.push({ width: vp.width, height: vp.height });
      }
      await loading.current?.destroy();
      loading.current = task;
      setFile({ name: f.name, bytes });
      setPdf(doc);
      setPages(sizes);
      setPlacements([]);
      setSelected(null);
    } catch (e) {
      setError(e instanceof Error && e.name === "PasswordException" ? "PDF je zaključan lozinkom; otključaj ga pa pokušaj ponovo." : "Ovaj PDF se ne može otvoriti.");
    } finally {
      setBusy(null);
    }
  }

  function reset() {
    loading.current?.destroy();
    loading.current = null;
    setFile(null);
    setPdf(null);
    setPages([]);
    setPlacements([]);
    setSelected(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  /** The page that takes up most of the screen right now; new images go there. */
  function visiblePage(): number {
    let best = 0;
    let bestVisible = -1;
    pageRefs.current.forEach((el, i) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      const visible = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
      if (visible > bestVisible) {
        bestVisible = visible;
        best = i;
      }
    });
    return best;
  }

  function add(image: StampKey) {
    if (!ratios || pages.length === 0) return;
    const page = visiblePage();
    const size = pages[page];
    const widthPt = Math.min(DEFAULT_WIDTH_PT[image], size.width * 0.4);
    const width = widthPt / size.width;
    const height = (widthPt * ratios[image]) / size.height;
    const spot = DEFAULT_SPOT[image];
    const placement: Placement = {
      id: crypto.randomUUID(),
      page,
      image,
      width,
      height,
      left: clamp(spot.left, 0, 1 - width),
      top: clamp(spot.top, 0, 1 - height),
    };
    setPlacements((ps) => [...ps, placement]);
    setSelected(placement.id);
  }

  const remove = useCallback((id: string) => {
    setPlacements((ps) => ps.filter((p) => p.id !== id));
    setSelected((s) => (s === id ? null : s));
  }, []);

  // Delete or Backspace removes the selected image.
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable]")) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        remove(selected);
      } else if (e.key === "Escape") {
        setSelected(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, remove]);

  function startGesture(e: ReactPointerEvent, p: Placement, mode: Gesture["mode"]) {
    const pageEl = pageRefs.current[p.page];
    if (!pageEl) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSelected(p.id);
    gesture.current = { id: p.id, mode, startX: e.clientX, startY: e.clientY, start: p, rect: pageEl.getBoundingClientRect() };
  }

  function moveGesture(e: ReactPointerEvent) {
    const g = gesture.current;
    if (!g) return;
    const dx = (e.clientX - g.startX) / g.rect.width;
    const dy = (e.clientY - g.startY) / g.rect.height;
    setPlacements((ps) =>
      ps.map((p) => {
        if (p.id !== g.id) return p;
        const s = g.start;
        if (g.mode === "move") {
          return { ...p, left: clamp(s.left + dx, 0, 1 - s.width), top: clamp(s.top + dy, 0, 1 - s.height) };
        }
        // Resize from the bottom-right corner, keeping the image's proportions and inside the page.
        const aspect = (s.height * g.rect.height) / (s.width * g.rect.width);
        const minWidth = 24 / g.rect.width;
        const maxWidth = Math.min(1 - s.left, ((1 - s.top) * g.rect.height) / (aspect * g.rect.width));
        const width = clamp(s.width + dx, minWidth, maxWidth);
        return { ...p, width, height: (width * g.rect.width * aspect) / g.rect.height };
      }),
    );
  }

  function endGesture() {
    gesture.current = null;
  }

  async function download() {
    if (!file) return;
    setError(null);
    setBusy("saving");
    try {
      const used = [...new Set(placements.map((p) => p.image))];
      const fetched = await Promise.all(
        used.map(async (k) => {
          const res = await fetch(imageUrl(k), { cache: "no-store" });
          if (res.status === 401) throw new StampingError("Sesija je istekla. Prijavi se ponovo pa pokušaj.");
          if (!res.ok) throw new StampingError("Pečat ili potpis se ne može učitati.");
          return [k, new Uint8Array(await res.arrayBuffer())] as const;
        }),
      );
      const out = await stampPdf(file.bytes, placements, Object.fromEntries(fetched) as Record<StampKey, Uint8Array>);
      const url = URL.createObjectURL(new Blob([out as BlobPart], { type: "application/pdf" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${file.name.replace(/\.pdf$/i, "")} - potpisano.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setError(e instanceof StampingError ? e.message : "Potpisani PDF se nije mogao napraviti.");
    } finally {
      setBusy(null);
    }
  }

  if (!file || !pdf) {
    return (
      <div className="space-y-4">
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const f = e.dataTransfer.files[0];
            if (f) open(f);
          }}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed bg-white px-6 py-16 text-center transition-colors",
            dragOver ? "border-brand-500 bg-brand-50" : "border-slate-300 hover:border-brand-400 hover:bg-slate-50",
          )}
        >
          <svg viewBox="0 0 24 24" className="size-8 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M12 16V4m0 0-4 4m4-4 4 4M5 15v4h14v-4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="text-sm font-medium text-slate-900">{busy === "loading" ? "Učitavam…" : "Prevuci PDF ovdje ili klikni za izbor"}</span>
          <span className="text-xs text-slate-500">Dokument ostaje na tvom računaru; ništa se ne šalje na server.</span>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            disabled={busy !== null}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) open(f);
            }}
          />
        </label>
        {error && (
          <Alert tone="danger" role="alert">
            {error}
          </Alert>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="sticky top-16 z-10 flex flex-wrap items-center gap-2 px-4 py-3 lg:top-4">
        <p className="mr-auto min-w-0 truncate text-sm font-medium text-slate-900" title={file.name}>
          {file.name}
          <span className="ml-2 font-normal text-slate-500">
            {pages.length} {pages.length === 1 ? "stranica" : pages.length % 10 >= 2 && pages.length % 10 <= 4 && (pages.length % 100 < 12 || pages.length % 100 > 14) ? "stranice" : "stranica"}
          </span>
        </p>
        <Button onClick={() => add("pecat")} disabled={!ratios}>
          + Pečat
        </Button>
        <Button onClick={() => add("potpis")} disabled={!ratios}>
          + Potpis
        </Button>
        <Button variant="ghost" onClick={reset} disabled={busy !== null}>
          Novi dokument
        </Button>
        <Button variant="primary" onClick={download} disabled={placements.length === 0} pending={busy === "saving"}>
          Preuzmi potpisani PDF
        </Button>
      </Card>

      {signed && (
        <Alert tone="warning" title="Dokument je već digitalno potpisan">
          Ima digitalni potpis (npr. DocuSign). Pečat i potpis će se vidjeti, ali će programi taj digitalni potpis prikazati kao nevažeći jer se dokument mijenja.
        </Alert>
      )}
      {error && (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      )}
      <p className="text-xs text-slate-500">
        Pečat ili potpis se dodaje na stranicu koja je trenutno na ekranu. Prevuci ga gdje treba, povlačenjem donjeg desnog ugla mijenjaš veličinu, a × ili tipka Delete ga briše.
      </p>

      <div className="space-y-6" onPointerDown={() => setSelected(null)}>
        {pages.map((size, i) => (
          <div key={i} className="mx-auto max-w-[1000px]">
            <div
              ref={(el) => {
                pageRefs.current[i] = el;
              }}
              className="relative w-full touch-none select-none overflow-hidden bg-white shadow-card ring-1 ring-slate-200"
              style={{ aspectRatio: `${size.width} / ${size.height}` }}
            >
              <PageCanvas pdf={pdf} index={i} />
              {placements
                .filter((p) => p.page === i)
                .map((p) => {
                  const isSelected = selected === p.id;
                  return (
                    <div
                      key={p.id}
                      role="button"
                      tabIndex={0}
                      aria-label={STAMPS[p.image].label}
                      onPointerDown={(e) => startGesture(e, p, "move")}
                      onPointerMove={moveGesture}
                      onPointerUp={endGesture}
                      onPointerCancel={endGesture}
                      onFocus={() => setSelected(p.id)}
                      className={cn(
                        "absolute cursor-move outline-none",
                        isSelected ? "ring-2 ring-brand-500 ring-offset-0" : "hover:ring-1 hover:ring-brand-300",
                      )}
                      style={{ left: `${p.left * 100}%`, top: `${p.top * 100}%`, width: `${p.width * 100}%`, height: `${p.height * 100}%` }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={imageUrl(p.image)} alt="" draggable={false} className="pointer-events-none size-full" />
                      {isSelected && (
                        <>
                          <button
                            type="button"
                            aria-label="Ukloni"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => remove(p.id)}
                            className="absolute -right-3 -top-3 flex size-6 items-center justify-center rounded-full bg-danger-600 text-sm leading-none text-white shadow"
                          >
                            ×
                          </button>
                          <span
                            aria-hidden="true"
                            onPointerDown={(e) => startGesture(e, p, "resize")}
                            onPointerMove={moveGesture}
                            onPointerUp={endGesture}
                            onPointerCancel={endGesture}
                            className="absolute -bottom-1.5 -right-1.5 size-3.5 cursor-nwse-resize rounded-sm border-2 border-white bg-brand-600 shadow"
                          />
                        </>
                      )}
                    </div>
                  );
                })}
            </div>
            <p className="mt-1.5 text-center text-xs text-slate-500">Stranica {i + 1}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
