"use client";

import { useState, useTransition } from "react";
import type { ActionState } from "@/app/actionState";
import { markReviewedAction } from "@/app/fakture/actions";
import { ActionError } from "./ActionError";
import { Alert } from "./ui/Alert";
import { Button } from "./ui/Button";

/** The import's note on a flagged row, with the one action it asks for. */
export function ReviewNotice({ id, note }: { id: string; note: string }) {
  const [result, setResult] = useState<ActionState>({});
  const [pending, startTransition] = useTransition();
  return (
    <Alert tone="warning" title="Za provjeru nakon uvoza">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>{note}</span>
        <Button size="sm" variant="secondary" pending={pending} onClick={() => startTransition(async () => setResult(await markReviewedAction(id)))}>
          Provjereno
        </Button>
      </div>
      <ActionError state={result} />
    </Alert>
  );
}
