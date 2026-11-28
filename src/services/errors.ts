/**
 * Error shapes shared by the invoice and client services. Services return
 * `Result` values instead of throwing so server actions can render the
 * message inline next to the form that caused it.
 */
import type { z } from "zod";
import type { LifecycleErrorCode } from "@/domain/lifecycle";

/** Field path (e.g. `items.0.quantity`) -> first message for that field. */
export type FieldErrors = Record<string, string>;

export type ServiceError =
  | { code: "validation"; message: string; fieldErrors: FieldErrors }
  | { code: "empty_register" | "not_found" | "conflict" | "imported" | LifecycleErrorCode; message: string };

export function validationError(fieldErrors: FieldErrors): ServiceError {
  return { code: "validation", message: "Provjerite označena polja.", fieldErrors };
}

export function fieldErrorsOf(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "_";
    out[key] ??= issue.message;
  }
  return out;
}

export function notFound(what = "Faktura"): ServiceError {
  return { code: "not_found", message: `${what} nije pronađena.` };
}
