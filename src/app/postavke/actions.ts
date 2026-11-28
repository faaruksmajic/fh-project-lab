"use server";

import { revalidatePath } from "next/cache";
import { normalizeSettings, type Settings } from "@/domain/settings";
import { logActivity } from "@/services/activity";
import type { ActionState } from "../actionState";
import { withStore } from "../withStore";

const SETTING_LABELS: Partial<Record<keyof Settings, string>> = {
  showPayment: "Praćenje plaćanja",
  showHandedOver: "Predaja klijentu",
};

/** Saves one switch; the rest of the stored settings stay as they are. */
export async function setSettingAction<K extends keyof Settings>(key: K, value: Settings[K]): Promise<ActionState> {
  return withStore(async (store) => {
    const current = await store.getSettings();
    await store.saveSettings(normalizeSettings({ ...current, [key]: value }));
    if (current[key] !== value) {
      const label = SETTING_LABELS[key] ?? String(key);
      await logActivity({ store }, { area: "postavke", action: `${label}: ${value ? "uključeno" : "isključeno"}` });
    }
    // Settings change what every page shows.
    revalidatePath("/", "layout");
    return { ok: true };
  });
}
