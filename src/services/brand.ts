/**
 * What invoices print about the issuing company: the saved Info firme values
 * and the uploaded logo, read fresh for each PDF so a change applies at once.
 */
import { invoiceCompany } from "@/domain/setup";
import type { InvoiceBrand } from "@/pdf/render";
import type { Store } from "@/store/types";

export async function invoiceBrand(store: Store): Promise<InvoiceBrand> {
  const [info, logo] = await Promise.all([store.getCompanyInfo(), store.getBrandImage("logo")]);
  return {
    company: invoiceCompany(info),
    logo: logo && { data: Buffer.from(logo.bytes), format: logo.contentType === "image/jpeg" ? "jpg" : "png" },
  };
}
