import { readFileSync } from "node:fs";
import path from "node:path";
import { degrees, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { displaySize, displayToPdf, hasDigitalSignature, type Placement, stampPdf, StampingError } from "@/domain/stamping";

const asset = (f: string) => new Uint8Array(readFileSync(path.join(process.cwd(), "src/assets/pecati", f)));
const images = { "pecat": asset("pecat.png"), "potpis": asset("potpis.png") };

const box = { x: 10, y: 20, width: 600, height: 800 };

describe("displayToPdf", () => {
  // The displayed top-left corner must land on the PDF corner that viewers show top-left.
  it.each([
    [0, { x: 10, y: 820 }],
    [90, { x: 10, y: 20 }],
    [180, { x: 610, y: 20 }],
    [270, { x: 610, y: 820 }],
  ])("maps the shown top-left corner for /Rotate %i", (rotation, expected) => {
    expect(displayToPdf(0, 0, box, rotation)).toEqual(expected);
  });

  it.each([0, 90, 180, 270])("maps the shown bottom-right corner to the opposite PDF corner for /Rotate %i", (rotation) => {
    const shown = displaySize(box, rotation);
    const topLeft = displayToPdf(0, 0, box, rotation);
    const bottomRight = displayToPdf(shown.width, shown.height, box, rotation);
    expect(topLeft.x + bottomRight.x).toBe(2 * box.x + box.width);
    expect(topLeft.y + bottomRight.y).toBe(2 * box.y + box.height);
  });

  it("swaps width and height for quarter turns", () => {
    expect(displaySize(box, 90)).toEqual({ width: 800, height: 600 });
    expect(displaySize(box, -90)).toEqual({ width: 800, height: 600 });
    expect(displaySize(box, 180)).toEqual({ width: 600, height: 800 });
  });
});

async function blankPdf(rotations: number[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const r of rotations) doc.addPage([595, 842]).setRotation(degrees(r));
  return doc.save();
}

function imageCount(doc: PDFDocument): number {
  return doc.context
    .enumerateIndirectObjects()
    .filter(([, o]) => o instanceof PDFRawStream && o.dict.get(PDFName.of("Subtype")) === PDFName.of("Image")).length;
}

describe("stampPdf", () => {
  const place = (page: number, image: Placement["image"]): Placement => ({ id: `${page}-${image}`, page, image, left: 0.6, top: 0.8, width: 0.2, height: 0.1 });

  it("draws placements on their pages and embeds each image once", async () => {
    const input = await blankPdf([0, 90]);
    const out = await stampPdf(input, [place(0, "pecat"), place(1, "pecat"), place(1, "potpis")], images);
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(2);
    // Each PNG has an alpha channel, embedded as an image plus its soft mask.
    expect(imageCount(doc)).toBe(4);
  });

  it("returns the document unchanged in content when there is nothing to place", async () => {
    const out = await stampPdf(await blankPdf([0]), [], images);
    expect(imageCount(await PDFDocument.load(out))).toBe(0);
  });

  it("rejects a placement on a page that does not exist", async () => {
    await expect(stampPdf(await blankPdf([0]), [place(3, "pecat")], images)).rejects.toThrow(StampingError);
  });

  it("rejects bytes that are not a PDF", async () => {
    await expect(stampPdf(new TextEncoder().encode("hello"), [], images)).rejects.toThrow("Ovo nije ispravan PDF fajl.");
  });
});

describe("hasDigitalSignature", () => {
  it("spots the signature dictionary", () => {
    expect(hasDigitalSignature(new TextEncoder().encode("<< /Type /Sig /ByteRange [0 10 20 30] >>"))).toBe(true);
    expect(hasDigitalSignature(new TextEncoder().encode("%PDF-1.7 plain"))).toBe(false);
  });
});
