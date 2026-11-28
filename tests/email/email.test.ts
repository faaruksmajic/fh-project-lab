import { describe, expect, it, vi } from "vitest";
import { createResendSender, DEFAULT_FROM } from "@/email/send";
import { welcomeEmail } from "@/email/welcome";

const mail = { to: "amra@newfin.ba", subject: "S", html: "<p>h</p>", text: "t" };

describe("welcome mail", () => {
  it("carries the e-mail, password and sign-in link, escaped in HTML", () => {
    const m = welcomeEmail({ name: "Amra <b>", email: "amra@newfin.ba", password: "a<b&c'd", loginUrl: "https://backoffice.newfintechnology.com/prijava" });
    expect(m.to).toBe("amra@newfin.ba");
    expect(m.text).toContain("Lozinka: a<b&c'd");
    expect(m.text).toContain("https://backoffice.newfintechnology.com/prijava");
    expect(m.html).toContain("a&lt;b&amp;c&#39;d");
    expect(m.html).toContain("Amra &lt;b&gt;");
    expect(m.html).not.toContain("<b>");
  });
});

describe("Resend sender", () => {
  it("does not send without an API key", async () => {
    const f = vi.fn();
    expect(await createResendSender({}, f)(mail)).toEqual({ sent: false, reason: expect.stringContaining("RESEND_API_KEY") });
    expect(f).not.toHaveBeenCalled();
  });

  it("posts to Resend with the key and the default sender", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ id: "em_1" }), { status: 200 }));
    expect(await createResendSender({ RESEND_API_KEY: "re_x" }, f as unknown as typeof fetch)(mail)).toEqual({ sent: true, id: "em_1" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_x");
    expect(JSON.parse(init.body as string)).toMatchObject({ from: DEFAULT_FROM, to: ["amra@newfin.ba"], subject: "S" });
  });

  it("reports Resend's refusal", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ message: "The newfintechnology.com domain is not verified." }), { status: 403 }));
    const r = await createResendSender({ RESEND_API_KEY: "re_x" }, f as unknown as typeof fetch)(mail);
    expect(r).toEqual({ sent: false, reason: expect.stringContaining("not verified") });
  });
});
