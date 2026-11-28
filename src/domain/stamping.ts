/**
 * Places the company stamp and the signature onto an uploaded PDF. Runs in the
 * browser, so the document never leaves the user's machine.
 *
 * A placement is stored as fractions of the page as it is shown on screen
 * (left/top from the top-left corner), so it survives any zoom and works the
 * same on pages with a /Rotate entry.
 */
import { degrees, PDFDocument } from "pdf-lib";
import type { StampKey } from "@/assets/pecati";

export interface Placement {
  id: string;
  /** Zero-based page index. */
  page: number;
  image: StampKey;
  /** Fractions (0–1) of the displayed page width/height. */
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Maps a point given in displayed-page units (origin top-left, y down) to PDF
 * user space (origin bottom-left, y up) for a page whose visible box is `box`
 * and that viewers turn clockwise by `rotation` degrees.
 */
export function displayToPdf(X: number, Y: number, box: Box, rotation: number): { x: number; y: number } {
  const { x: cx, y: cy, width: cw, height: ch } = box;
  switch (((rotation % 360) + 360) % 360) {
    case 90:
      return { x: cx + Y, y: cy + X };
    case 180:
      return { x: cx + cw - X, y: cy + Y };
    case 270:
      return { x: cx + cw - Y, y: cy + ch - X };
    default:
      return { x: cx + X, y: cy + ch - Y };
  }
}

/** Width and height of the page as viewers show it, rotation applied. */
export function displaySize(box: Box, rotation: number): { width: number; height: number } {
  const quarter = (((rotation % 360) + 360) % 360) % 180 === 90;
  return quarter ? { width: box.height, height: box.width } : { width: box.width, height: box.height };
}

/** True when the file carries a digital signature (DocuSign, Adobe Sign, qualified e-signature …). */
export function hasDigitalSignature(bytes: Uint8Array): boolean {
  const needle = "/ByteRange";
  // Latin-1 keeps one char per byte; decode in chunks so huge files do not build one giant string.
  const chunk = 1 << 20;
  for (let start = 0; start < bytes.length; start += chunk) {
    const end = Math.min(bytes.length, start + chunk + needle.length);
    if (new TextDecoder("latin1").decode(bytes.subarray(start, end)).includes(needle)) return true;
  }
  return false;
}

export class StampingError extends Error {}

/** Returns a new PDF with every placement drawn on its page; the input is left untouched. */
export async function stampPdf(
  pdfBytes: Uint8Array,
  placements: Placement[],
  images: Record<StampKey, Uint8Array>,
): Promise<Uint8Array> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(pdfBytes, { updateMetadata: false });
  } catch (e) {
    if (e instanceof Error && e.name === "EncryptedPDFError") {
      throw new StampingError("PDF je zaključan lozinkom; otključaj ga pa pokušaj ponovo.");
    }
    throw new StampingError("Ovo nije ispravan PDF fajl.");
  }

  const pages = doc.getPages();
  const embedded = new Map<StampKey, Awaited<ReturnType<PDFDocument["embedPng"]>>>();

  for (const p of placements) {
    const page = pages[p.page];
    if (!page) throw new StampingError(`Stranica ${p.page + 1} ne postoji u dokumentu.`);
    let image = embedded.get(p.image);
    if (!image) {
      image = await doc.embedPng(images[p.image]);
      embedded.set(p.image, image);
    }

    const box = page.getCropBox();
    const rotation = page.getRotation().angle;
    const shown = displaySize(box, rotation);
    const w = p.width * shown.width;
    const h = p.height * shown.height;
    // The image's own bottom-left corner, as seen on screen, is where pdf-lib anchors and rotates it.
    const anchor = displayToPdf(p.left * shown.width, (p.top + p.height) * shown.height, box, rotation);
    page.drawImage(image, { x: anchor.x, y: anchor.y, width: w, height: h, rotate: degrees(rotation) });
  }

  return doc.save();
}
