/**
 * Plain text of a PDF, for reading the invoice number out of the company's
 * earlier invoices. Scanned PDFs have no text layer and come back (nearly) empty.
 */
import pdfParse from "pdf-parse/lib/pdf-parse.js";

export async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const read = async () => (await pdfParse(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))).text;
  // pdf-parse's bundled pdf.js (1.10) sometimes throws "bad XRef entry" on its
  // first pass over a valid file and reads it fine on the next one.
  const text = await read().catch(read);
  return text.replace(/\s+/g, " ").trim();
}
