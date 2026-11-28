import { SIGN_IN_PATH } from "@/auth/routeGuard";
import type { ActionState } from "@/app/actionState";
import { Alert } from "./ui/Alert";

/** Inline error for a failed action; an expired session gets a sign-in link in a new tab so the form is not lost. */
export function ActionError({ state, className }: { state: ActionState; className?: string }) {
  if (!state.error) return null;
  return (
    <Alert tone="danger" role="alert" className={className}>
      {state.error}
      {state.sessionExpired && (
        <>
          {" "}
          <a href={SIGN_IN_PATH} target="_blank" rel="noopener" className="font-medium underline underline-offset-2">
            Prijavi se u novom tabu
          </a>
          , pa pokušaj ponovo ovdje.
        </>
      )}
    </Alert>
  );
}
