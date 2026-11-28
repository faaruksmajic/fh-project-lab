"use client";

import { useActionState, useEffect, useState } from "react";
import type { ActionState } from "@/app/actionState";
import { saveCompanyInfoAction } from "@/app/firma/actions";
import { COMPANY_INFO_GROUPS, type CompanyInfo } from "@/domain/companyInfo";
import { ActionError } from "./ActionError";
import { PrintButton } from "./PrintButton";
import { Button } from "./ui/Button";
import { Card, CardFooter, CardHeader } from "./ui/Card";
import { Field, Input, Textarea } from "./ui/Field";

/**
 * Info firme: read-only by default so it can be looked up and printed; "Uredi"
 * turns every value into an input and the whole form is saved at once.
 * Empty values show a dash on screen and are left out of the printout.
 */
export function CompanyInfoView({ info }: { info: CompanyInfo }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState<ActionState, FormData>(saveCompanyInfoAction, {});

  // Back to the view once a save went through; the page re-renders with the saved values.
  useEffect(() => {
    if (state.ok) setEditing(false);
  }, [state]);

  if (editing) {
    return (
      <form action={action}>
        <Card>
          <CardHeader title="Uredi podatke o firmi" description="Prazna polja se ne printaju." />
          <div className="space-y-6 px-5 py-5">
            {COMPANY_INFO_GROUPS.map((g) => (
              <fieldset key={g.title}>
                <legend className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{g.title}</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  {g.fields.map((f) => {
                    const multiline = "multiline" in f && f.multiline;
                    const placeholder = "placeholder" in f ? f.placeholder : undefined;
                    return (
                      <Field key={f.key} label={f.label} htmlFor={`ci-${f.key}`} className={multiline ? "sm:col-span-2" : undefined}>
                        {multiline ? (
                          <Textarea id={`ci-${f.key}`} name={f.key} defaultValue={info[f.key]} placeholder={placeholder} rows={3} />
                        ) : (
                          <Input id={`ci-${f.key}`} name={f.key} defaultValue={info[f.key]} placeholder={placeholder} />
                        )}
                      </Field>
                    );
                  })}
                </div>
              </fieldset>
            ))}
            <ActionError state={state} />
          </div>
          <CardFooter>
            <Button type="submit" variant="primary" pending={pending}>
              Sačuvaj
            </Button>
            <Button variant="ghost" disabled={pending} onClick={() => setEditing(false)}>
              Odustani
            </Button>
          </CardFooter>
        </Card>
      </form>
    );
  }

  return (
    <div className="print-area space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-2 print:hidden">
        <Button onClick={() => setEditing(true)}>Uredi</Button>
        <PrintButton />
      </div>
      {/* Heading only on paper; on screen the page header already says it. */}
      <h2 className="hidden text-lg font-semibold print:block">
        {info.legalName || "Podaci o firmi"}
      </h2>
      {COMPANY_INFO_GROUPS.map((g) => {
        const filled = g.fields.filter((f) => info[f.key]);
        return (
          <Card key={g.title} className={filled.length === 0 ? "print:hidden" : "break-inside-avoid"}>
            <CardHeader title={g.title} />
            <dl className="divide-y divide-slate-100">
              {g.fields.map((f) => (
                <div
                  key={f.key}
                  className={`grid gap-1 px-5 py-3 sm:grid-cols-[14rem_1fr] sm:gap-4 print:grid-cols-[14rem_1fr] print:py-1.5 ${info[f.key] ? "" : "print:hidden"}`}
                >
                  <dt className="text-sm text-slate-500">{f.label}</dt>
                  <dd className="whitespace-pre-line text-sm font-medium text-slate-900">
                    {info[f.key] ? <span className="select-all">{info[f.key]}</span> : <span className="text-slate-400">—</span>}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
        );
      })}
    </div>
  );
}
