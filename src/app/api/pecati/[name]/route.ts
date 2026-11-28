/**
 * Serves the company stamp or the signature PNG. The session is verified
 * here, not only by the middleware. `?download=1` saves it as a file.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { isStampKey, STAMPS } from "@/assets/pecati";
import { errorResponse, storeForRequest } from "@/app/withStore";

export const runtime = "nodejs";

type Context = { params: Promise<{ name: string }> };

export async function GET(request: Request, { params }: Context): Promise<Response> {
  try {
    // Opening the store checks the user and that they may use Potpisivanje.
    await storeForRequest();
  } catch (e) {
    const denied = errorResponse(e);
    if (denied) return denied;
    throw e;
  }
  const { name } = await params;
  if (!isStampKey(name)) return new Response("Nije pronađeno.", { status: 404 });

  const stamp = STAMPS[name];
  const bytes = await readFile(path.join(process.cwd(), "src/assets/pecati", stamp.file));
  const download = new URL(request.url).searchParams.has("download");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(stamp.downloadName)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
