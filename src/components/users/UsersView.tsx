"use client";

import { useActionState, useState } from "react";
import type { ActionState } from "@/app/actionState";
import { deleteUserAction, resetPasswordAction, saveUserAction } from "@/app/korisnici/actions";
import { initials, ROLE_LABEL, SECTIONS, type PublicUser, type Role } from "@/domain/users";
import { ActionError } from "../ActionError";
import { ConfirmButton } from "../ConfirmButton";
import { DialogFrame, Modal, useOnSuccess } from "../partners/PartnerForms";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card, CardHeader } from "../ui/Card";
import { Choice, Field, Hint, Input, Label } from "../ui/Field";
import { PageHeader } from "../ui/PageHeader";

type Dialog = { type: "user"; user?: PublicUser } | { type: "password"; user: PublicUser } | null;

function UserForm({ user, isSelf, onDone, onNotice }: { user?: PublicUser; isSelf: boolean; onDone: () => void; onNotice: (n: ActionState["notice"]) => void }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(saveUserAction, {});
  const [role, setRole] = useState<Role>(user?.role ?? "user");
  useOnSuccess(state, () => {
    onNotice(state.notice);
    onDone();
  });
  const fe = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="flex max-h-[inherit] flex-col">
      <DialogFrame
        title={user ? `Uredi: ${user.name}` : "Novi korisnik"}
        description={user ? undefined : "Korisnik se prijavljuje e-mailom i lozinkom koju mu ovdje postaviš; podatke može dobiti i na mail."}
        pending={pending}
        submitLabel={user ? "Sačuvaj" : "Dodaj korisnika"}
        onCancel={onDone}
      >
        <ActionError state={state} />
        {user && <input type="hidden" name="id" value={user.id} />}
        <Field label="Ime i prezime" htmlFor="user-name" error={fe.name}>
          <Input id="user-name" name="name" defaultValue={user?.name} autoFocus data-autofocus autoComplete="off" aria-invalid={fe.name ? true : undefined} />
        </Field>
        <Field label="E-mail" htmlFor="user-email" error={fe.email}>
          <Input id="user-email" name="email" type="email" defaultValue={user?.email} autoComplete="off" aria-invalid={fe.email ? true : undefined} />
        </Field>
        {!user && (
          <Field label="Početna lozinka" htmlFor="user-password" error={fe.password} hint="Najmanje 8 znakova. Korisnik je može promijeniti na svom profilu.">
            <Input id="user-password" name="password" type="text" autoComplete="new-password" aria-invalid={fe.password ? true : undefined} />
          </Field>
        )}
        {!user && <Choice type="checkbox" name="sendEmail" label="Pošalji podatke za prijavu na e-mail" defaultChecked />}

        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium text-slate-700">Uloga</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {(["user", "admin"] as const).map((r) => (
              <Choice key={r} name="role" value={r} label={ROLE_LABEL[r]} checked={role === r} onChange={() => setRole(r)} disabled={isSelf && r === "user"} />
            ))}
          </div>
          {isSelf && <Hint>Sebi ne možeš oduzeti admin prava.</Hint>}
        </fieldset>

        <fieldset disabled={role === "admin"}>
          <legend className="mb-1.5 text-[13px] font-medium text-slate-700">Šta vidi</legend>
          {role === "admin" ? (
            <p className="text-sm text-slate-500">Admin vidi sve dijelove aplikacije i upravlja korisnicima.</p>
          ) : (
            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              {SECTIONS.map((s) => (
                <Choice key={s.key} type="checkbox" name="access" value={s.key} label={s.label} defaultChecked={user?.access.includes(s.key)} />
              ))}
            </div>
          )}
        </fieldset>

        {user && !isSelf && (
          <div>
            <Label>Status</Label>
            <Choice type="checkbox" name="active" label="Aktivan (može se prijaviti)" defaultChecked={user.active} />
          </div>
        )}
        {user && isSelf && <input type="hidden" name="active" value="on" />}
      </DialogFrame>
    </form>
  );
}

function PasswordForm({ user, onDone }: { user: PublicUser; onDone: () => void }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(resetPasswordAction, {});
  useOnSuccess(state, onDone);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="flex max-h-[inherit] flex-col">
      <DialogFrame
        title={`Nova lozinka: ${user.name}`}
        description="Korisnik se odjavljuje sa svih uređaja i prijavljuje novom lozinkom."
        pending={pending}
        submitLabel="Postavi lozinku"
        onCancel={onDone}
      >
        <ActionError state={state} />
        <input type="hidden" name="id" value={user.id} />
        <Field label="Nova lozinka" htmlFor="reset-password" error={fe.password} hint="Najmanje 8 znakova.">
          <Input id="reset-password" name="password" type="text" autoFocus data-autofocus autoComplete="new-password" aria-invalid={fe.password ? true : undefined} />
        </Field>
      </DialogFrame>
    </form>
  );
}

function accessText(u: PublicUser): string {
  if (u.role === "admin") return "Sve";
  const labels = SECTIONS.filter((s) => u.access.includes(s.key)).map((s) => s.label);
  return labels.length > 0 ? labels.join(", ") : "Ništa";
}

export function UsersView({ users, selfId }: { users: PublicUser[]; selfId: string }) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const [result, setResult] = useState<ActionState>({});
  const [notice, setNotice] = useState<ActionState["notice"]>();
  const close = () => setDialog(null);

  return (
    <>
      <PageHeader
        title="Korisnici"
        description="Ko se može prijaviti i šta vidi. Admin vidi sve; ostali samo dijelove koje im označiš."
        actions={
          <Button variant="primary" onClick={() => setDialog({ type: "user" })}>
            Novi korisnik
          </Button>
        }
      />
      {notice && (
        <Alert tone={notice.tone} className="mt-6">
          {notice.text}
        </Alert>
      )}
      {result.error && (
        <Alert tone="danger" className="mt-6">
          {result.error}
        </Alert>
      )}
      <Card className="mt-6">
        <CardHeader title={`${users.length} ${users.length === 1 ? "korisnik" : "korisnika"}`} />
        <ul className="divide-y divide-black/[0.06]">
          {users.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[13px] font-semibold text-brand-700"
              >
                {initials(u.name)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900">{u.name}</span>
                  {u.id === selfId && <Badge>Ti</Badge>}
                  <Badge tone={u.role === "admin" ? "brand" : "neutral"}>{ROLE_LABEL[u.role]}</Badge>
                  {!u.active && (
                    <Badge tone="warning" dot>
                      Deaktiviran
                    </Badge>
                  )}
                </div>
                <p className="truncate text-sm text-slate-500">{u.email}</p>
                <p className="mt-0.5 text-xs text-slate-500">Vidi: {accessText(u)}</p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <Button size="sm" onClick={() => setDialog({ type: "user", user: u })}>
                  Uredi
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDialog({ type: "password", user: u })}>
                  Lozinka
                </Button>
                {u.id !== selfId && (
                  <ConfirmButton
                    label="Obriši"
                    size="sm"
                    variant="ghost"
                    tone="danger"
                    title={`Obrisati korisnika ${u.name}?`}
                    message="Korisnik se više ne može prijaviti. Ovo se ne može poništiti; ako želiš samo privremeno zabraniti pristup, deaktiviraj ga."
                    confirmLabel="Obriši"
                    onConfirm={() => deleteUserAction(u.id)}
                    onResult={setResult}
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Modal open={dialog !== null} onClose={close}>
        {dialog?.type === "user" && <UserForm user={dialog.user} isSelf={dialog.user?.id === selfId} onDone={close} onNotice={setNotice} />}
        {dialog?.type === "password" && <PasswordForm user={dialog.user} onDone={close} />}
      </Modal>
    </>
  );
}
