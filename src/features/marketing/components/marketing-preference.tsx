"use client";

import { useActionState, useId } from "react";
import { focusRing } from "@/features/account/components/styles";
import { idle } from "@/features/account/schema";
import { cn } from "@/lib/utils";
import { updateMarketingPreference } from "../actions";

/** Account page opt-in for offer and news emails. Saves on change. */
export function MarketingPreference({ subscribed }: { subscribed: boolean }) {
  const id = useId();
  const [state, action, pending] = useActionState(
    updateMarketingPreference,
    idle,
  );

  return (
    <section aria-labelledby={`${id}-heading`} className="mt-10">
      <h2 id={`${id}-heading`} className="text-body-1 font-semibold">
        Emails
      </h2>
      <form action={action} className="mt-4">
        <label className="flex cursor-pointer items-start gap-3 text-body-2">
          <input
            type="checkbox"
            name="subscribed"
            defaultChecked={subscribed}
            disabled={pending}
            onChange={(e) => e.currentTarget.form?.requestSubmit()}
            className={cn("mt-1 size-4 shrink-0 accent-primary", focusRing)}
          />
          <span>
            Email me about offers, new drops and sales.
            <span className="mt-1 block text-body-3 text-muted">
              Unsubscribe any time. Order emails are sent either way.
            </span>
          </span>
        </label>
        {state.message && (
          <p
            role={state.status === "error" ? "alert" : "status"}
            className={cn(
              "mt-2 text-body-3",
              state.status === "error" ? "text-red-600" : "text-muted",
            )}
          >
            {state.message}
          </p>
        )}
      </form>
    </section>
  );
}
