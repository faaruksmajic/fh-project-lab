/** The uploaded company logo for the sidebar; 404 while the bundled one is in use. Any signed-in user may see it. */
import { errorResponse, storeForRequest } from "@/app/withStore";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  try {
    const logo = await (await storeForRequest()).getBrandImage("logo");
    if (!logo) return new Response("Nije pronađeno.", { status: 404 });
    return new Response(new Uint8Array(logo.bytes), {
      // The URL carries ?v=<updatedAt>, so a new upload is a new URL.
      headers: { "Content-Type": logo.contentType, "Cache-Control": "private, max-age=31536000, immutable" },
    });
  } catch (e) {
    const denied = errorResponse(e);
    if (denied) return denied;
    throw e;
  }
}
