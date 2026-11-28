/**
 * Result of a server action as rendered by the form that called it. Every
 * action resolves to one of these instead of throwing, so the form keeps its
 * values and shows the message inline.
 */
import type { FieldErrors, ServiceError } from "@/services/errors";

export interface ActionState {
  ok?: boolean;
  error?: string;
  fieldErrors?: FieldErrors;
  /** The session is missing or expired: the UI offers a sign-in link in a new tab. */
  sessionExpired?: boolean;
  /** Server-side only: where the action navigates after success. */
  redirectTo?: string;
  /** Said after the dialog closes, e.g. whether a mail went out. */
  notice?: { tone: "success" | "warning"; text: string };
}

export function fromServiceError(error: ServiceError): ActionState {
  return {
    error: error.message,
    fieldErrors: error.code === "validation" ? error.fieldErrors : undefined,
  };
}
