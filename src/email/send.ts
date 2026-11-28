/**
 * Sends e-mail through Resend's HTTP API. Without `RESEND_API_KEY` nothing is
 * sent and the caller hears why, so a missing key never breaks the action that
 * wanted to send.
 */

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export type SendResult = { sent: true; id: string } | { sent: false; reason: string };

export type Sender = (email: OutgoingEmail) => Promise<SendResult>;

/** Overridable with `EMAIL_FROM`; the domain must be verified in Resend. */
export const DEFAULT_FROM = "FH Project Lab <noreply@newfintechnology.com>";

const RESEND_URL = "https://api.resend.com/emails";

export function createResendSender(raw: Record<string, string | undefined> = process.env, fetchImpl: typeof fetch = fetch): Sender {
  return async (email) => {
    const key = raw.RESEND_API_KEY?.trim();
    if (!key) return { sent: false, reason: "Slanje e-maila nije podešeno (nema RESEND_API_KEY)." };
    try {
      const res = await fetchImpl(RESEND_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: raw.EMAIL_FROM?.trim() || DEFAULT_FROM, to: [email.to], subject: email.subject, html: email.html, text: email.text }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!res.ok || !body.id) return { sent: false, reason: `Resend je odbio mail${body.message ? `: ${body.message}` : ` (HTTP ${res.status})`}.` };
      return { sent: true, id: body.id };
    } catch {
      return { sent: false, reason: "Resend nije odgovorio na vrijeme." };
    }
  };
}
