/**
 * Streams the document attached to a contract. The session is verified here,
 * not only by the middleware.
 */
import { StoreError } from "@/store/types";
import { errorResponse, storeForRequest } from "@/app/withStore";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context): Promise<Response> {
  const { id } = await params;
  try {
    const store = await storeForRequest();
    const contract = await store.getContract(id);
    if (!contract) return new Response("Ugovor nije pronađen.", { status: 404 });
    if (!contract.file) return new Response("Uz ovaj ugovor nije priložen fajl.", { status: 404 });
    const bytes = await store.getContractFile(id);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": contract.file.type,
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(contract.file.name)}`,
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
