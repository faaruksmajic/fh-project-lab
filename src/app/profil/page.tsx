import { headers } from "next/headers";
import { ClaudeCodeCard } from "@/components/users/ClaudeCodeCard";
import { PasswordChangeForm } from "@/components/users/PasswordChangeForm";
import { MCP_PATH } from "@/auth/routeGuard";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import { ROLE_LABEL, SECTIONS, hasAccess } from "@/domain/users";
import { signedForPage } from "@/app/withStore";

export const dynamic = "force-dynamic";

export default async function ProfilPage() {
  const { user, rawStore } = await signedForPage("any");
  const withClaude = hasAccess(user, "timesheet");
  const tokens = withClaude ? await rawStore.listAgentTokens(user.id) : [];
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const sections = SECTIONS.filter((s) => hasAccess(user, s.key)).map((s) => s.label);
  return (
    <Page>
      <PageHeader title="Moj profil" description={`${user.name} · ${user.email}`} />
      <Card className="mt-6">
        <CardHeader title="Pristup" description="Šta vidiš u aplikaciji; mijenja ga admin." />
        <CardBody>
          <dl className="grid gap-4 text-sm sm:grid-cols-[10rem_1fr]">
            <dt className="text-slate-500">Uloga</dt>
            <dd className="font-medium text-slate-900">{ROLE_LABEL[user.role]}</dd>
            <dt className="text-slate-500">Dijelovi aplikacije</dt>
            <dd className="text-slate-900">{sections.length > 0 ? sections.join(", ") : "Još ništa. Javi se adminu."}</dd>
          </dl>
        </CardBody>
      </Card>
      {withClaude && (
        <ClaudeCodeCard
          mcpUrl={`${proto}://${host}${MCP_PATH}`}
          tokens={tokens.map(({ id, name, prefix, createdAt, lastUsedAt }) => ({ id, name, prefix, createdAt, lastUsedAt }))}
        />
      )}
      <Card className="mt-6">
        <CardHeader title="Lozinka" />
        <CardBody>
          <PasswordChangeForm />
        </CardBody>
      </Card>
    </Page>
  );
}
