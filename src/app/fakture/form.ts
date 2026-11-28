/**
 * Shape of the invoice form (all strings, as typed) and its conversion to
 * the validation input. Shared by the create/edit actions, the preview
 * route and the form component so field names exist in one place.
 */
import { formatMoney, lineAmounts } from "@/domain/money";
import type { Invoice, InvoiceKind } from "@/domain/types";
import type { InvoiceInputRaw } from "@/domain/validation";

export interface LineItemFormValues {
  description: string;
  quantity: string;
  unitPrice: string;
  net: string;
  vat: string;
  total: string;
}

export interface TotalsFormValues {
  net: string;
  vat: string;
  gross: string;
  wht: string;
  payable: string;
  bam: string;
}

export interface InvoiceFormValues {
  /** Running number as typed; create only. */
  seq: string;
  date: string;
  kind: InvoiceKind;
  currency: string;
  clientId: string;
  clientName: string;
  clientAddress: string;
  clientIdNumber: string;
  clientVatNumber: string;
  items: LineItemFormValues[];
  totals: TotalsFormValues;
  paymentTermDays: string;
  deliveryTerms: string;
  rateNote: string;
  whtPercent: string;
}

export const emptyLineItem = (): LineItemFormValues => ({
  description: "",
  quantity: "1",
  unitPrice: "",
  net: "",
  vat: "0,00",
  total: "",
});

const emptyTotals = (): TotalsFormValues => ({ net: "", vat: "0,00", gross: "", wht: "", payable: "", bam: "" });

export function emptyInvoiceFormValues(today: string, seq?: number): InvoiceFormValues {
  return {
    seq: seq ? String(seq) : "",
    date: today,
    kind: "domaca",
    currency: "BAM",
    clientId: "",
    clientName: "",
    clientAddress: "",
    clientIdNumber: "",
    clientVatNumber: "",
    items: [emptyLineItem()],
    totals: emptyTotals(),
    paymentTermDays: "7",
    deliveryTerms: "",
    rateNote: "",
    whtPercent: "",
  };
}

/** Minor units -> form text ("9779,00"). */
const minorToText = (minor: number) => formatMoney(minor);

export function invoiceToFormValues(invoice: Invoice): InvoiceFormValues {
  const foreign = invoice.kind === "inostrana";
  return {
    seq: String(invoice.seq),
    date: invoice.date,
    kind: invoice.kind,
    currency: invoice.currency,
    clientId: invoice.clientId ?? "",
    clientName: invoice.client.name,
    clientAddress: invoice.client.address,
    clientIdNumber: invoice.client.idNumber ?? "",
    clientVatNumber: invoice.client.vatNumber ?? "",
    items: invoice.items.map((i) => {
      const a = lineAmounts(i);
      return {
        description: i.description,
        quantity: String(i.quantity).replace(".", ","),
        unitPrice: minorToText(i.unitPriceMinor),
        net: minorToText(a.netMinor),
        vat: minorToText(a.vatMinor),
        total: minorToText(a.totalMinor),
      };
    }),
    totals: {
      net: minorToText(invoice.totals.netMinor),
      vat: minorToText(invoice.totals.vatMinor),
      gross: minorToText(invoice.totals.grossMinor),
      wht: foreign ? minorToText(invoice.totals.whtMinor) : "",
      payable: foreign ? minorToText(invoice.totals.payableMinor) : "",
      bam: foreign ? minorToText(invoice.totals.bamMinor) : "",
    },
    paymentTermDays: String(invoice.paymentTermDays),
    deliveryTerms: invoice.deliveryTerms ?? "",
    rateNote: invoice.rateNote ?? "",
    whtPercent: invoice.whtPercent === undefined ? "" : String(invoice.whtPercent).replace(".", ","),
  };
}

const text = (fd: FormData, name: string): string => {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
};

const optional = (fd: FormData, name: string): string | undefined => {
  const v = text(fd, name).trim();
  return v ? v : undefined;
};

/** Reads the submitted form; the validation schema reports what is wrong with it. */
export function invoiceInputFromFormData(fd: FormData): InvoiceInputRaw {
  const items: InvoiceInputRaw["items"] = [];
  for (let i = 0; fd.has(`items[${i}].description`); i++) {
    items.push({
      description: text(fd, `items[${i}].description`),
      quantity: text(fd, `items[${i}].quantity`),
      unitPrice: text(fd, `items[${i}].unitPrice`),
      net: text(fd, `items[${i}].net`),
      vat: text(fd, `items[${i}].vat`),
      total: text(fd, `items[${i}].total`),
    });
  }
  const kind = text(fd, "kind") === "inostrana" ? "inostrana" : "domaca";
  return {
    date: text(fd, "date"),
    kind,
    currency: kind === "domaca" ? "BAM" : text(fd, "currency"),
    clientId: optional(fd, "clientId"),
    client: {
      name: text(fd, "clientName"),
      address: text(fd, "clientAddress"),
      idNumber: optional(fd, "clientIdNumber"),
      vatNumber: optional(fd, "clientVatNumber"),
    },
    items,
    totals: {
      net: kind === "domaca" ? text(fd, "totals.net") : undefined,
      vat: text(fd, "totals.vat"),
      gross: kind === "domaca" ? text(fd, "totals.gross") : optional(fd, "totals.gross"),
      wht: kind === "inostrana" ? optional(fd, "totals.wht") : undefined,
      payable: kind === "inostrana" ? optional(fd, "totals.payable") : undefined,
      bam: kind === "inostrana" ? optional(fd, "totals.bam") : undefined,
    },
    paymentTermDays: text(fd, "paymentTermDays").trim(),
    deliveryTerms: optional(fd, "deliveryTerms"),
    rateNote: kind === "inostrana" ? optional(fd, "rateNote") : undefined,
    whtPercent: kind === "inostrana" ? optional(fd, "whtPercent") : undefined,
    idempotencyKey: optional(fd, "idempotencyKey"),
    seq: optional(fd, "seq"),
  };
}
