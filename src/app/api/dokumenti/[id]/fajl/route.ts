/**
 * Streams a document from a person's folder. The session is verified here,
 * not only by the middleware. `?preuzmi=1` downloads instead of opening.
 */
import { StoreError } from "@/store/types";
import { errorResponse, storeForRequest } from "@/app/withStore";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

/** Types the browser can show by itself; anything else is always downloaded. */
const INLINE = ["application/pdf", "image/jpeg", "image/png"];

export async function GET(request: Request, { params }: Context): Promise<Response> {
  const { id } = await params;
  try {
    const store = await storeForRequest();
    const doc = await store.getPersonDocument(id);
    if (!doc) return new Response("Dokument nije pronađen.", { status: 404 });
    const bytes = await store.getPersonDocumentFile(id);
    const download = new URL(request.url).searchParams.has("preuzmi") || !INLINE.includes(doc.file.type);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": doc.file.type,
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(doc.file.name)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    const denied = errorResponse(e);
    if (denied) return denied;
    if (e instanceof StoreError && e.code === "not_found") return new Response(e.message, { status: 404 });
    throw e;
  }
}
