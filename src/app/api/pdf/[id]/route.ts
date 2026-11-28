/**
 * Streams the stored PDF of an invoice from the database. The session is
 * verified here, not only by the middleware.
 */
import { invoicePdfFileName } from "@/pdf/filename";
import { StoreError } from "@/store/types";
import { errorResponse, storeForRequest } from "@/app/withStore";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context): Promise<Response> {
  const { id } = await params;
  try {
    const store = await storeForRequest();
    const invoice = await store.getInvoice(id);
    if (!invoice) return new Response("Faktura nije pronađena.", { status: 404 });
    if (!invoice.pdfFileId) return new Response("PDF za ovu fakturu još nije generisan.", { status: 404 });
    const bytes = await store.getPdf(invoice.pdfFileId);
    const fileName = invoicePdfFileName(invoice.client.name, invoice.number);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    const denied = errorResponse(e);
    if (denied) return denied;
    if (e instanceof StoreError && e.code === "not_found") return new Response(e.message, { status: 404 });
    throw e;
  }
}

