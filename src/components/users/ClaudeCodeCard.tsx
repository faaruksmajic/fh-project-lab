"use client";

import { useActionState, useState } from "react";
import type { ActionState } from "@/app/actionState";
import { createTokenAction, revokeTokenAction, type TokenState } from "@/app/profil/actions";
import { formatDate } from "@/domain/timesheet";
import { ActionError } from "../ActionError";
import { ConfirmButton } from "../ConfirmButton";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Card, CardBody, CardHeader } from "../ui/Card";
import { Field, Input } from "../ui/Field";

export interface TokenRow {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt?: string;
}

const day = (iso: string) => formatDate(iso.slice(0, 10));

/** A command shown in a box with a copy button. */
function CopyBlock({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative">
      <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-slate-900 p-4 pr-24 font-mono text-[12.5px] leading-relaxed text-slate-100">{text}</pre>
      <Button
        size="sm"
        className="absolute right-2 top-2"
        aria-label={label}
        onClick={async () => {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? "Kopirano" : "Kopiraj"}
      </Button>
    </div>
  );
}

export function ClaudeCodeCard({ tokens, mcpUrl }: { tokens: TokenRow[]; mcpUrl: string }) {
  const [state, formAction, pending] = useActionState<TokenState, FormData>(createTokenAction, {});
  const [result, setResult] = useState<ActionState>({});
  const command = state.token
    ? `claude mcp add --scope user --transport http fh-sihterica ${mcpUrl} --header "Authorization: Bearer ${state.token}"`
    : undefined;

  return (
    <Card className="mt-6">
      <CardHeader
        title="Claude Code"
        description="Poveži svoj Claude Code sa sihtericom: Claude onda upisuje, ispravlja i čita tvoje sate. Vidi samo tvoju sihtericu."
      />
      <CardBody className="space-y-6">
        <ActionError state={result} />

        {command ? (
          <div className="space-y-3">
            <Alert tone="success" title="Token je napravljen">
              Kopiraj komandu ispod i pokreni je u terminalu. Token se prikazuje samo sada; ako ga izgubiš, napravi novi.
            </Alert>
            <CopyBlock text={command} label="Kopiraj komandu" />
            <div className="text-sm leading-relaxed text-slate-600">
              <p className="font-medium text-slate-800">Zatim:</p>
              <ol className="mt-1 list-decimal space-y-1 pl-5">
                <li>
                  Pokreni <code className="rounded bg-slate-100 px-1 py-0.5 text-[12.5px]">claude</code> (u bilo kojem folderu).
                </li>
                <li>
                  Napiši npr. „upiši mi u sihtericu danas 6 sati: Daily Standup (10:30), testiranje onboardinga“ ili „pokaži mi sihtericu za ovaj mjesec“.
                </li>
                <li>
                  Provjera veze: <code className="rounded bg-slate-100 px-1 py-0.5 text-[12.5px]">claude mcp list</code> treba pokazati fh-sihterica ✓.
                </li>
              </ol>
            </div>
          </div>
        ) : (
          <form action={formAction} className="flex max-w-md flex-wrap items-end gap-3">
            <ActionError state={state} className="w-full" />
            <Field label="Naziv uređaja" htmlFor="token-name" hint="Da znaš koji je token za koji računar." className="min-w-0 flex-1">
              <Input id="token-name" name="name" placeholder="npr. MacBook" autoComplete="off" />
            </Field>
            <Button type="submit" variant="primary" pending={pending} className="mb-[1.375rem]">
              {pending ? "Pravim…" : "Napravi token"}
            </Button>
          </form>
        )}

        {tokens.length > 0 && (
          <div>
            <p className="mb-1.5 text-[13px] font-medium text-slate-700">Povezani uređaji</p>
            <ul className="divide-y divide-black/[0.06] rounded-xl border border-black/[0.08]">
              {tokens.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
                  <span className="font-medium text-slate-900">{t.name}</span>
                  <code className="text-xs text-slate-400">{t.prefix}…</code>
                  <span className="flex-1 text-xs text-slate-500">
                    napravljen {day(t.createdAt)} · {t.lastUsedAt ? `zadnji put korišten ${day(t.lastUsedAt)}` : "još nije korišten"}
                  </span>
                  <ConfirmButton
                    label="Ugasi"
                    tone="danger"
                    title={`Ugasiti token „${t.name}“?`}
                    message="Claude Code na tom uređaju više ne može upisivati u sihtericu. Za ponovno spajanje napravi novi token."
                    confirmLabel="Ugasi"
                    onConfirm={() => revokeTokenAction(t.id)}
                    onResult={setResult}
                    trigger={(open) => (
                      <button type="button" onClick={open} className="text-xs font-medium text-danger-700 hover:underline">
                        Ugasi
                      </button>
                    )}
                  />
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
