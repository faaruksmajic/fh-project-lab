/**
 * Renders the invoice form as a preview PDF with the predicted next number.
 * Nothing is stored: the form posts here and shows the PDF in a dialog
 * before the user confirms the invoice; invalid input returns the messages.
 */
import { ForbiddenError, UnauthorizedError } from "@/auth/session";
import { previewInvoice } from "@/services/invoices";
import { invoiceInputFromFormData } from "@/app/fakture/form";
import { storeForRequest } from "@/app/withStore";

export const runtime = "nodejs";

const FIELD_LABELS: Record<string, string> = {
  description: "Opis",
  quantity: "Količina",
  unitPrice: "Jed. cijena",
  net: "Iznos bez PDV",
  vat: "PDV",
  total: "Ukupno sa PDV",
  "totals.net": "Ukupno bez PDV-a",
  "totals.vat": "PDV",
  "totals.gross": "Ukupno / iznos fakture",
  "totals.wht": "WHT iznos",
  "totals.payable": "Za plaćanje",
  "totals.bam": "Ukupno BAM",
  whtPercent: "WHT (%)",
  date: "Datum",
  currency: "Valuta",
  paymentTermDays: "Rok plaćanja",
  "client.name": "Naziv klijenta",
};

/** Puts the field's name in front of its message: "Stavka 2, PDV: Unesite broj…". */
function withFieldLabel(field: string, message: string): string {
  const item = field.match(/^items\.(\d+)\.(\w+)$/);
  if (item) return `Stavka ${Number(item[1]) + 1}, ${FIELD_LABELS[item[2]] ?? item[2]}: ${message}`;
  const label = FIELD_LABELS[field];
  return label ? `${label}: ${message}` : message;
}

export async function POST(request: Request): Promise<Response> {
  try {
    const store = await storeForRequest();
    const input = invoiceInputFromFormData(await request.formData());
    const result = await previewInvoice({ store }, input);
    if (!result.ok) {
      const errors =
        result.error.code === "validation"
          ? Object.entries(result.error.fieldErrors).map(([field, message]) => withFieldLabel(field, message))
          : [result.error.message];
      return Response.json({ errors }, { status: 400 });
    }
    return new Response(new Uint8Array(result.value), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "inline; filename=\"pregled.pdf\"",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof UnauthorizedError) return Response.json({ errors: [e.message] }, { status: 401 });
    if (e instanceof ForbiddenError) return Response.json({ errors: [e.message] }, { status: 403 });
    throw e;
  }
}
