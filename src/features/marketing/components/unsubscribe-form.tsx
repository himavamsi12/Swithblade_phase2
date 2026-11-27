"use client";

import { useActionState } from "react";
import { primaryButton } from "@/features/account/components/styles";
import { idle } from "@/features/account/schema";
import { PendingLabel } from "@/components/ui/spinner";
import { confirmUnsubscribe } from "../actions";

/** A button, not the link itself: mail scanners open links, never click. */
export function UnsubscribeForm({
  customerId,
  token,
}: {
  customerId: string;
  token: string;
}) {
  const [state, action, pending] = useActionState(confirmUnsubscribe, idle);

  if (state.status === "success") {
    return (
      <p role="status" className="text-center text-body-1">
        You&apos;re unsubscribed. You won&apos;t get any more offer or news
        emails. Order emails still arrive as usual.
      </p>
    );
  }

  return (
    <form action={action} className="flex flex-col items-center gap-4">
      <input type="hidden" name="c" value={customerId} />
      <input type="hidden" name="t" value={token} />
      <button type="submit" disabled={pending} className={primaryButton}>
        {pending ? <PendingLabel>Unsubscribing…</PendingLabel> : "Unsubscribe"}
      </button>
      {state.message && (
        <p role="alert" className="text-body-3 text-red-600">
          {state.message}
        </p>
      )}
    </form>
  );
}
