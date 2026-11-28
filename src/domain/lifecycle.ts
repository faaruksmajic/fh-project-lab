/**
 * Invoice lifecycle guards.
 * Transitions: Izdata -> Poslana, Izdata -> Stornirana, Poslana -> Stornirana.
 * Content edits only while Izdata; a sent invoice can only be stornirana.
 * BF is editable in every state; payment status in Izdata and Poslana only.
 * An edit keeps the number, so the date may move only within the same month
 * and year.
 */
import { type DomainError, type InvoiceState, type IsoDate, type Result, err, ok } from "./types";

export type LifecycleErrorCode =
  | "not_editable"
  | "already_sent"
  | "stornirana"
  | "date_month_changed";

export type LifecycleError = DomainError<LifecycleErrorCode>;
export type Guard = Result<true, LifecycleError>;

const STORNIRANA: LifecycleError = {
  code: "stornirana",
  message: "Faktura je stornirana i ne može se mijenjati.",
};

const allowed: Guard = ok(true);

export function canEdit(state: InvoiceState): Guard {
  if (state === "Stornirana") return err(STORNIRANA);
  if (state === "Poslana") {
    return err({
      code: "not_editable",
      message: "Poslana faktura se ne može mijenjati. Jedina moguća izmjena je storno.",
    });
  }
  return allowed;
}

export function canSend(state: InvoiceState): Guard {
  if (state === "Stornirana") return err(STORNIRANA);
  if (state === "Poslana") {
    return err({ code: "already_sent", message: "Faktura je već označena kao poslana." });
  }
  return allowed;
}

export function canStorno(state: InvoiceState): Guard {
  return state === "Stornirana" ? err(STORNIRANA) : allowed;
}

export function canSetPayment(state: InvoiceState): Guard {
  return state === "Stornirana"
    ? err({ ...STORNIRANA, message: "Status plaćanja stornirane fakture se ne može mijenjati." })
    : allowed;
}

/** BF is register-only data and may be set in every state. */
export function canSetBf(_state: InvoiceState): Guard {
  return allowed;
}

export function validateEditDate(originalIsoDate: IsoDate, newIsoDate: IsoDate): Guard {
  if (originalIsoDate.slice(0, 7) === newIsoDate.slice(0, 7)) return allowed;
  return err({
    code: "date_month_changed",
    message:
      "Datum se može promijeniti samo unutar istog mjeseca i godine, jer broj fakture sadrži mjesec i godinu. Za drugi datum stornirajte fakturu i kreirajte novu.",
  });
}
