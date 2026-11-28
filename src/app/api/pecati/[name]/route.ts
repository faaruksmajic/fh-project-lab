/**
 * Serves the company stamp or the signature: the uploaded one from
 * Podešavanje firme, else the bundled placeholder. The session is verified
 * here, not only by the middleware; Potpisivanje and Info firme may see them.
 * `?download=1` saves it as a file.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { isStampKey, STAMPS } from "@/assets/pecati";
import { errorResponse, signedForRequest } from "@/app/withStore";
import { hasAccess } from "@/domain/users";

export const runtime = "nodejs";

type Context = { params: Promise<{ name: string }> };

export async function GET(request: Request, { params }: Context): Promise<Response> {
  let store;
  try {
    const signed = await signedForRequest("any");
    if (!hasAccess(signed.user, "potpisivanje") && !hasAccess(signed.user, "firma")) return new Response("Zabranjeno.", { status: 403 });
    store = signed.store;
  } catch (e) {
    const denied = errorResponse(e);
    if (denied) return denied;
    throw e;
  }
  const { name } = await params;
  if (!isStampKey(name)) return new Response("Nije pronađeno.", { status: 404 });

  const stamp = STAMPS[name];
  const uploaded = await store.getBrandImage(name);
  const bytes = uploaded ? uploaded.bytes : new Uint8Array(await readFile(path.join(process.cwd(), "src/assets/pecati", stamp.file)));
  const type = uploaded?.contentType ?? "image/png";
  const fileName = type === "image/jpeg" ? stamp.downloadName.replace(/\.png$/, ".jpg") : stamp.downloadName;
  const download = new URL(request.url).searchParams.has("download");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
