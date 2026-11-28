/**
 * Schema for invoice create/edit input as submitted from the form. Numeric
 * fields arrive as strings with "," or "." decimals and are converted to
 * domain values (quantity as number, amounts as minor units). Every amount
 * is entered by the user; nothing is computed or converted.
 */
import { z } from "zod";
import { decimalToMinor, parseDecimalInput } from "./money";

/** String or number -> canonical decimal string, reporting a field error otherwise. */
const decimal = z.union([z.string(), z.number()]).transform((v, ctx) => {
  const r = parseDecimalInput(String(v));
  if (!r.ok) {
    ctx.addIssue({ code: "custom", message: r.error.message });
    return z.NEVER;
  }
  return r.value;
});

const isoDate = z
  .string()
  .min(1, "Datum je obavezan.")
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Neispravan datum.")
  .refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s), "Neispravan datum.");

const optionalText = z
  .string()
  .optional()
  .transform((s) => (s && s.trim() ? s.trim() : undefined));

/** Amount as typed -> integer minor units. */
const amount = decimal.transform(decimalToMinor);

export const lineItemInputSchema = z.object({
  description: z.string().trim().min(1, "Opis je obavezan."),
  quantity: decimal.pipe(
    z.string().refine((d) => Number(d) > 0, "Količina mora biti veća od nule.").transform(Number),
  ),
  unitPrice: amount,
  net: amount,
  vat: amount,
  total: amount,
});

/** All amounts are entered by the user; the app checks only that each is a number. */
export const invoiceInputSchema = z
  .object({
    date: isoDate,
    kind: z.enum(["domaca", "inostrana"]),
    currency: z.string().trim().min(1, "Valuta je obavezna."),
    clientId: z.string().optional(),
    client: z.object({
      name: z.string().trim().min(1, "Naziv klijenta je obavezan."),
      address: z.string(),
      idNumber: optionalText,
      vatNumber: optionalText,
    }),
    items: z.array(lineItemInputSchema).min(1, "Dodajte barem jednu stavku."),
    totals: z.object({
      net: amount.optional(),
      vat: amount,
      gross: amount.optional(),
      wht: amount.optional(),
      payable: amount.optional(),
      bam: amount.optional(),
    }),
    paymentTermDays: z.coerce.number().int().min(0),
    deliveryTerms: optionalText,
    rateNote: optionalText,
    whtPercent: decimal
      .pipe(z.string().refine((d) => Number(d) <= 100, "WHT ne može biti veći od 100%.").transform(Number))
      .optional(),
    /** Running number typed by the user; empty means the next one in order. */
    seq: z
      .union([z.string(), z.number()])
      .optional()
      .transform((v, ctx) => {
        const s = v === undefined ? "" : String(v).trim();
        if (!s) return undefined;
        if (!/^\d{1,6}$/.test(s) || Number(s) < 1) {
          ctx.addIssue({ code: "custom", message: "Redni broj mora biti cijeli broj veći od nule." });
          return z.NEVER;
        }
        return Number(s);
      }),
    idempotencyKey: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.kind !== "inostrana") {
      if (v.totals.net === undefined) {
        ctx.addIssue({ code: "custom", path: ["totals", "net"], message: "Iznos bez PDV-a je obavezan." });
      }
      if (v.totals.gross === undefined) {
        ctx.addIssue({ code: "custom", path: ["totals", "gross"], message: "Ukupan iznos sa PDV-om je obavezan." });
      }
      return;
    }
    const required = { payable: "Iznos za plaćanje je obavezan.", bam: "Iznos u BAM je obavezan." } as const;
    for (const [key, message] of Object.entries(required)) {
      if (v.totals[key as keyof typeof required] === undefined) {
        ctx.addIssue({ code: "custom", path: ["totals", key], message });
      }
    }
  })
  .transform(({ items, ...rest }) => ({
    ...rest,
    items: items.map((i) => ({
      description: i.description,
      quantity: i.quantity,
      unitPriceMinor: i.unitPrice,
      netMinor: i.net,
      vatMinor: i.vat,
      totalMinor: i.total,
    })),
  }));

export type InvoiceInputRaw = z.input<typeof invoiceInputSchema>;
export type InvoiceInput = z.output<typeof invoiceInputSchema>;
