"use client";

import { Button, useConfig, useDocumentInfo } from "@payloadcms/ui";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * "Email this customer" in a customer's sidebar: starts a new customer email
 * addressed to just them and opens it.
 */
export function EmailCustomerButton() {
  const { id } = useDocumentInfo();
  const { config } = useConfig();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!id) return null;

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `${config.routes.api}/marketing-emails/for-customer/${id}`,
        { method: "POST", credentials: "include" },
      );
      const body = (await res.json().catch(() => null)) as {
        id?: number;
        error?: string;
        errors?: Array<{ message?: string }>;
      } | null;
      if (!res.ok || !body?.id) {
        throw new Error(
          body?.error ??
            body?.errors?.[0]?.message ??
            "Couldn't start an email.",
        );
      }
      router.push(
        `${config.routes.admin}/collections/marketing-emails/${body.id}` as Route,
      );
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="sb-email-customer">
      <Button
        buttonStyle="secondary"
        size="small"
        disabled={busy}
        onClick={start}
      >
        {busy ? "Opening…" : "Email this customer"}
      </Button>
      {error && <p className="sb-send-panel__error">{error}</p>}
    </div>
  );
}
