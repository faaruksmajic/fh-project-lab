/**
 * App-wide switches the user turns on and off on the Postavke page. Missing
 * keys (older saved settings) fall back to the defaults, so adding a switch
 * never needs a migration.
 */
export interface Settings {
  /** Payment status (Plaćena / Nije plaćena) and everything built on it: filter, column, switch, Nenaplaćeno. */
  showPayment: boolean;
  /** Handed over to the client with the fiscal receipt: column and filter on the register, checkbox on the invoice. */
  showHandedOver: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  showPayment: true,
  showHandedOver: true,
};

/** Fills in defaults and drops unknown keys from a stored value. */
export function normalizeSettings(value: unknown): Settings {
  const stored = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  return {
    showPayment: typeof stored.showPayment === "boolean" ? stored.showPayment : DEFAULT_SETTINGS.showPayment,
    showHandedOver: typeof stored.showHandedOver === "boolean" ? stored.showHandedOver : DEFAULT_SETTINGS.showHandedOver,
  };
}
