"use client";

import { useState } from "react";
import type { ActionState } from "@/app/actionState";
import { deleteInvoiceAction, markSentAction, regeneratePdfAction, stornoAction } from "@/app/fakture/actions";
import type { InvoiceState } from "@/domain/types";
import { ActionError } from "./ActionError";
import { ConfirmButton } from "./ConfirmButton";
import { InvoicePdf } from "./InvoicePdf";
import { ButtonLink } from "./ui/Button";
import { MenuItem, MoreMenu } from "./ui/Menu";

interface Props {
  id: string;
  number: string;
  state: InvoiceState;
  hasPdf: boolean;
  /** The invoice was created in the app but its PDF upload failed. */
  canRegeneratePdf: boolean;
}

/** Header actions: the one next step as the primary button, the PDF, and everything else behind "⋯". */
export function InvoiceToolbar({ id, number, state, hasPdf, canRegeneratePdf }: Props) {
  const [result, setResult] = useState<ActionState>({});
  const storno = state === "Stornirana";

  return (
    <div className="flex flex-col items-stretch gap-2 sm:items-end">
      <div className="flex flex-wrap items-center gap-2">
        <InvoicePdf id={id} number={number} hasPdf={hasPdf} />
        {state === "Izdata" && (
          <ButtonLink href={`/fakture/${id}/uredi`} variant="secondary">
            Uredi
          </ButtonLink>
        )}
        {state === "Izdata" && (
          <ConfirmButton
            label="Označi poslanom"
            title="Označiti fakturu kao poslanu?"
            message={`Nakon slanja faktura ${number} se ne može mijenjati. Jedina dalja izmjena sadržaja je storno.`}
            confirmLabel="Označi poslanom"
            onConfirm={() => markSentAction(id)}
            onResult={setResult}
            variant="primary"
          />
        )}
        <MoreMenu variant="secondary">
          {canRegeneratePdf && (
            <ConfirmButton
              label="Ponovo generiši PDF"
              title="Ponovo generisati PDF?"
              message={`PDF fakture ${number} se pravi iznova pod istim brojem.`}
              confirmLabel="Generiši"
              onConfirm={() => regeneratePdfAction(id)}
              onResult={setResult}
              trigger={(open) => (
                <MenuItem keepOpen onClick={open}>
                  Ponovo generiši PDF
                </MenuItem>
              )}
            />
          )}
          {!storno && (
            <ConfirmButton
              label="Storniraj"
              title={`Stornirati fakturu ${number}?`}
              message={`Broj ${number} ostaje potrošen, storno se ne može poništiti. Faktura ostaje u evidenciji kao STORNO i ne ulazi u zbirove.`}
              confirmLabel="Storniraj"
              tone="danger"
              trigger={(open) => (
                <MenuItem tone="danger" keepOpen onClick={open}>
                  Storniraj
                </MenuItem>
              )}
              onConfirm={() => stornoAction(id)}
              onResult={setResult}
            />
          )}
          <ConfirmButton
            label="Obriši fakturu"
            title={`Obrisati fakturu ${number}?`}
            message={`Faktura i njen PDF se brišu iz evidencije i to se ne može vratiti. Broj ${number} postaje slobodan i može se ponovo dodijeliti novoj fakturi.`}
            confirmLabel="Obriši"
            tone="danger"
            trigger={(open) => (
              <MenuItem tone="danger" keepOpen onClick={open}>
                Obriši fakturu
              </MenuItem>
            )}
            onConfirm={() => deleteInvoiceAction(id)}
            onResult={setResult}
          />
        </MoreMenu>
      </div>
      <ActionError state={result} />
    </div>
  );
}
