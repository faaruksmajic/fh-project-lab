/**
 * Plain text of a PDF, for reading the invoice number out of the company's
 * earlier invoices. Scanned PDFs have no text layer and come back (nearly) empty.
 */
import pdfParse from "pdf-parse/lib/pdf-parse.js";

export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const parsed = await pdfParse(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  return parsed.text.replace(/\s+/g, " ").trim();
}
