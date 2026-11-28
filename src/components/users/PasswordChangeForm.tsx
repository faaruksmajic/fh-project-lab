"use client";

import { useActionState, useEffect, useRef } from "react";
import type { ActionState } from "@/app/actionState";
import { changePasswordAction } from "@/app/profil/actions";
import { ActionError } from "../ActionError";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Field, Input } from "../ui/Field";

export function PasswordChangeForm() {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(changePasswordAction, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state]);
  const fe = state.fieldErrors ?? {};
  return (
    <form ref={form} action={formAction} className="max-w-sm space-y-5">
      <ActionError state={state} />
      {state.ok && <Alert tone="success">Lozinka je promijenjena. Ostali uređaji su odjavljeni.</Alert>}
      <Field label="Trenutna lozinka" htmlFor="pw-current" error={fe.current}>
        <Input id="pw-current" name="current" type="password" autoComplete="current-password" required aria-invalid={fe.current ? true : undefined} />
      </Field>
      <Field label="Nova lozinka" htmlFor="pw-next" error={fe.next} hint="Najmanje 8 znakova.">
        <Input id="pw-next" name="next" type="password" autoComplete="new-password" required aria-invalid={fe.next ? true : undefined} />
      </Field>
      <Field label="Ponovi novu lozinku" htmlFor="pw-confirm" error={fe.confirm}>
        <Input id="pw-confirm" name="confirm" type="password" autoComplete="new-password" required aria-invalid={fe.confirm ? true : undefined} />
      </Field>
      <Button type="submit" variant="primary" pending={pending}>
        {pending ? "Spremam…" : "Promijeni lozinku"}
      </Button>
    </form>
  );
}
