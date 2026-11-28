/**
 * The mail a new user gets when an admin makes their account: where to sign
 * in, with which e-mail and password.
 */
import type { OutgoingEmail } from "./send";

const escapeHtml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function welcomeEmail(input: { name: string; email: string; password: string; loginUrl: string }): OutgoingEmail {
  const { name, email, password, loginUrl } = input;
  const h = { name: escapeHtml(name), email: escapeHtml(email), password: escapeHtml(password), url: escapeHtml(loginUrl) };

  const text = [
    `Zdravo ${name},`,
    "",
    "napravljen ti je nalog na FH Project Lab.",
    "",
    `Prijava: ${loginUrl}`,
    `E-mail: ${email}`,
    `Lozinka: ${password}`,
    "",
    "Nakon prve prijave promijeni lozinku na Moj profil.",
    "",
    "FH Project Lab",
  ].join("\n");

  const row = (label: string, value: string, mono = false) =>
    `<tr><td style="padding:6px 0;color:#64748b;font-size:14px;width:90px">${label}</td><td style="padding:6px 0;color:#0f172a;font-size:14px;font-weight:600${mono ? ";font-family:ui-monospace,Menlo,Consolas,monospace" : ""}">${value}</td></tr>`;

  const html = `<!doctype html>
<html lang="bs">
<body style="margin:0;background:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;padding:32px 16px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;padding:32px">
        <tr><td>
          <p style="margin:0 0 4px;color:#0f172a;font-size:20px;font-weight:700">Dobrodošli u FH Project Lab</p>
          <p style="margin:0 0 24px;color:#475569;font-size:15px;line-height:1.5">Zdravo ${h.name}, napravljen ti je nalog. Ovo su tvoji podaci za prijavu:</p>
          <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;margin-bottom:24px">
            ${row("E-mail", h.email)}
            ${row("Lozinka", h.password, true)}
          </table>
          <a href="${h.url}" style="display:inline-block;background:#0b3d91;color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:12px 22px;border-radius:999px">Prijavi se</a>
          <p style="margin:16px 0 0;color:#64748b;font-size:13px;line-height:1.5">Ili otvori: <a href="${h.url}" style="color:#0b3d91">${h.url}</a></p>
          <p style="margin:24px 0 0;color:#64748b;font-size:13px;line-height:1.5">Nakon prve prijave promijeni lozinku na <strong>Moj profil</strong>.</p>
        </td></tr>
      </table>
      <p style="margin:16px 0 0;color:#94a3b8;font-size:12px">FH Project Lab</p>
    </td></tr>
  </table>
</body>
</html>`;

  return { to: email, subject: "Tvoj nalog na FH Project Lab", html, text };
}
