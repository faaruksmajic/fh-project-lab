/**
 * Renders an invoice to a PDF buffer with the template for its kind. Fonts and
 * the logo are read from `src/pdf/...` relative to the process working
 * directory, which holds locally, under Vitest and inside the Vercel function
 * (the files are traced in by `next.config.ts`).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { type ReactElement, createElement } from "react";
import { type DocumentProps, Font, renderToBuffer } from "@react-pdf/renderer";
import type { InvoiceCompany } from "@/config/company";
import { DEFAULT_COMPANY_INFO } from "@/domain/companyInfo";
import { invoiceCompany } from "@/domain/setup";
import type { Invoice } from "@/domain/types";
import { FONT_FAMILY, type PdfAssets, type TemplateProps } from "./common";
import { DomesticInvoice } from "./DomesticInvoice";
import { ForeignInvoice } from "./ForeignInvoice";

const pdfDir = (...parts: string[]) => path.join(process.cwd(), "src", "pdf", ...parts);

const FONT_WEIGHTS = [400, 700] as const;

let fontsReady: Promise<void> | undefined;
let cachedAssets: PdfAssets | undefined;

/**
 * Registers and loads the fonts once. After loading, every glyph is fetched by
 * its code point: fontkit caches the first Glyph object per glyph id, and
 * decoding a composite glyph such as "Č" fetches its "C" component without any
 * code points. A glyph cached that way is written to the PDF with an empty
 * ToUnicode entry, so text extraction and copy/paste lose every later "C".
 */
async function loadFonts(): Promise<void> {
  Font.register({
    family: FONT_FAMILY,
    fonts: FONT_WEIGHTS.map((fontWeight) => ({
      src: pdfDir("fonts", fontWeight === 700 ? "Arimo-Bold.ttf" : "Arimo-Regular.ttf"),
      fontWeight,
    })),
  });
  // Keep words whole; a hyphenated amount or number would misread.
  Font.registerHyphenationCallback((word) => [word]);

  for (const fontWeight of FONT_WEIGHTS) {
    const descriptor = { fontFamily: FONT_FAMILY, fontWeight, fontStyle: "normal" as const };
    await Font.load(descriptor);
    const font = Font.getFont(descriptor).data;
    if (!font) throw new Error(`Font ${FONT_FAMILY} ${fontWeight} nije učitan.`);
    for (const codePoint of font.characterSet) font.glyphForCodePoint(codePoint);
  }
}

function loadAssets(): PdfAssets {
  cachedAssets ??= { logo: { data: readFileSync(pdfDir("assets", "logo.png")), format: "png" } };
  return cachedAssets;
}

/** The issuing company and its logo; without them the `config/company` fallbacks and the bundled logo print. */
export interface InvoiceBrand {
  company?: InvoiceCompany;
  logo?: PdfAssets["logo"];
}

export async function renderInvoicePdf(invoice: Invoice, brand: InvoiceBrand = {}): Promise<Buffer> {
  fontsReady ??= loadFonts();
  await fontsReady;
  const assets = brand.logo ? { logo: brand.logo } : loadAssets();
  const props: TemplateProps = { invoice, assets, company: brand.company ?? invoiceCompany(DEFAULT_COMPANY_INFO) };
  const Template = invoice.kind === "inostrana" ? ForeignInvoice : DomesticInvoice;
  // Each template's root element is a <Document>, which renderToBuffer expects.
  const element = createElement(Template, props) as unknown as ReactElement<DocumentProps>;
  const bytes = await renderToBuffer(element);
  return Buffer.from(bytes);
}
