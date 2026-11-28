"use server";

import { revalidatePath } from "next/cache";
import { COMPANY_INFO_FIELDS, normalizeCompanyInfo } from "@/domain/companyInfo";
import { logActivity } from "@/services/activity";
import type { ActionState } from "../actionState";
import { withStore } from "../withStore";

/** Saves the whole Info firme form; the dnevnik lists which fields changed. */
export async function saveCompanyInfoAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return withStore(async (store) => {
    const before = await store.getCompanyInfo();
    const input = Object.fromEntries(COMPANY_INFO_FIELDS.map((f) => [f.key, String(formData.get(f.key) ?? "")]));
    const after = await store.saveCompanyInfo(normalizeCompanyInfo(input));
    const changed = COMPANY_INFO_FIELDS.filter((f) => before[f.key] !== after[f.key]);
    if (changed.length > 0) {
      await logActivity(
        { store },
        { area: "postavke", action: "Info firme izmijenjen", href: "/firma", detail: changed.map((f) => f.label).join(", ") },
      );
    }
    revalidatePath("/firma");
    return { ok: true };
  });
}
