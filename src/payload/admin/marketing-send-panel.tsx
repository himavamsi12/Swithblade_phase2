"use client";

import {
  Button,
  useAuth,
  useConfig,
  useDocumentInfo,
  useFormModified,
} from "@payloadcms/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/*
 * The "Send" box beside a marketing email: how many people it will reach,
 * a preview, a test send to yourself, then Send (asked twice). While it is
 * sending it shows progress, which also keeps the send going if it pauses.
 */

type Audience = {
  count: number;
  /** Subscribed customers, or for a service message the picked ones. */
  reachable: number;
  service: boolean;
  /** Picked for an offer but not subscribed, so left out. */
  notSubscribed: string[];
  sample: string[];
  emailEnabled: boolean;
};

type Status = {
  status: "draft" | "sending" | "sent";
  stats: {
    recipients?: number | null;
    sent?: number | null;
    failed?: number | null;
  };
  failures: Array<{ email: string; error: string | null }>;
  failedTotal: number;
};

const POLL_MS = 4000;

async function call<T>(url: string, method = "GET"): Promise<T> {
  const res = await fetch(url, { method, credentials: "include" });
  const body = (await res.json().catch(() => null)) as
    (T & { error?: string; errors?: Array<{ message?: string }> }) | null;
  if (!res.ok) {
    throw new Error(
      body?.error ??
        body?.errors?.[0]?.message ??
        `Request failed (${res.status})`,
    );
  }
  return body as T;
}

async function load(
  base: string,
): Promise<{ status: Status; audience: Audience | null } | { error: string }> {
  try {
    const status = await call<Status>(`${base}/status`);
    const audience =
      status.status === "draft"
        ? await call<Audience>(`${base}/audience`)
        : null;
    return { status, audience };
  } catch (error) {
    return { error: (error as Error).message };
  }
}

export function MarketingSendPanel() {
  const { id } = useDocumentInfo();
  const { config } = useConfig();
  const { user } = useAuth();
  const modified = useFormModified();
  const router = useRouter();
  // Same-origin path: the admin is also used on preview and local domains.
  const base = `${config.routes.api}/marketing-emails/${id}`;

  const [audience, setAudience] = useState<Audience | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [message, setMessage] = useState<{
    text: string;
    error?: boolean;
  } | null>(null);
  const [busy, setBusy] = useState<"test" | "send" | null>(null);
  const [confirming, setConfirming] = useState(false);

  const [loads, setLoads] = useState(0);
  const reload = () => setLoads((n) => n + 1);

  // Load on open, after each save, and after starting a send.
  useEffect(() => {
    if (!id || modified) return;
    let live = true;
    load(base).then((result) => {
      if (!live) return;
      if ("error" in result) {
        setMessage({ text: result.error, error: true });
        return;
      }
      setStatus(result.status);
      setAudience(result.audience);
    });
    return () => {
      live = false;
    };
  }, [base, id, modified, loads]);

  // Follow progress while sending; reload the form once it's done.
  useEffect(() => {
    if (status?.status !== "sending") return;
    const timer = setInterval(async () => {
      try {
        const next = await call<Status>(`${base}/status`);
        setStatus(next);
        if (next.status !== "sending") router.refresh();
      } catch {
        // Try again on the next tick.
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [status?.status, base, router]);

  if (!id) {
    return (
      <div className="sb-send-panel">
        <p className="sb-send-panel__note">
          Save the email to see who it will go to and send it.
        </p>
      </div>
    );
  }

  const sendTest = async () => {
    setBusy("test");
    setMessage(null);
    try {
      const { to } = await call<{ to: string }>(`${base}/test`, "POST");
      setMessage({ text: `Test sent to ${to}.` });
    } catch (error) {
      setMessage({ text: (error as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  };

  const send = async () => {
    setBusy("send");
    setMessage(null);
    try {
      await call(`${base}/send`, "POST");
      setConfirming(false);
      reload();
    } catch (error) {
      setMessage({ text: (error as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  };

  const stats = status?.stats ?? {};
  const done = (stats.sent ?? 0) + (stats.failed ?? 0);

  return (
    <div className="sb-send-panel">
      <h4 className="sb-send-panel__title">Send</h4>

      {status?.status === "draft" && (
        <>
          {audience ? (
            <p className="sb-send-panel__count">
              <strong>{audience.count}</strong>{" "}
              {audience.count === 1 ? "person" : "people"} will get this
              <span className="sb-send-panel__note">
                {" "}
                {audience.service
                  ? "(service message)"
                  : `(${audience.reachable} subscribed in total)`}
              </span>
            </p>
          ) : (
            <p className="sb-send-panel__note">Counting recipients…</p>
          )}
          {audience && audience.sample.length > 0 && (
            <p className="sb-send-panel__note">
              e.g. {audience.sample.join(", ")}
              {audience.count > audience.sample.length ? "…" : ""}
            </p>
          )}
          {audience && audience.notSubscribed.length > 0 && (
            <p className="sb-send-panel__error">
              Left out, not subscribed to offers:{" "}
              {audience.notSubscribed.join(", ")}. If this is about their order,
              make it a Service message. If they agreed to offers, tick
              “Subscribed to offers and news” on their customer page.
            </p>
          )}
          {audience && !audience.service && audience.reachable === 0 && (
            <p className="sb-send-panel__note">
              No customers have subscribed yet. Customers subscribe from their
              account page; staff can tick “Subscribed to offers and news” on a
              customer who has agreed.
            </p>
          )}
          {audience && !audience.emailEnabled && (
            <p className="sb-send-panel__error">
              Email isn&apos;t set up: add RESEND_API_KEY and EMAIL_FROM.
            </p>
          )}
          {modified && (
            <p className="sb-send-panel__note">
              Save your changes to update the count, preview and sending.
            </p>
          )}

          <div className="sb-send-panel__actions">
            <a
              className="sb-send-panel__link"
              href={`${base}/preview`}
              target="_blank"
              rel="noreferrer"
            >
              Preview email ↗
            </a>
            <Button
              buttonStyle="secondary"
              size="small"
              disabled={modified || busy !== null}
              onClick={sendTest}
            >
              {busy === "test"
                ? "Sending test…"
                : `Send test to ${user?.email ?? "me"}`}
            </Button>
            {!confirming ? (
              <Button
                size="small"
                disabled={
                  modified ||
                  busy !== null ||
                  !audience?.count ||
                  !audience.emailEnabled
                }
                onClick={() => setConfirming(true)}
              >
                Send to {audience?.count ?? 0}{" "}
                {audience?.count === 1 ? "person" : "people"}
              </Button>
            ) : (
              <div className="sb-send-panel__confirm">
                <p>
                  Send this email to {audience?.count}{" "}
                  {audience?.count === 1 ? "person" : "people"} now? This
                  can&apos;t be undone.
                </p>
                <div className="sb-send-panel__row">
                  <Button size="small" disabled={busy !== null} onClick={send}>
                    {busy === "send" ? "Starting…" : "Yes, send now"}
                  </Button>
                  <Button
                    buttonStyle="secondary"
                    size="small"
                    disabled={busy !== null}
                    onClick={() => setConfirming(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {status && status.status !== "draft" && (
        <>
          <p className="sb-send-panel__count">
            {status.status === "sending" ? "Sending… " : "Sent. "}
            <strong>{stats.sent ?? 0}</strong> delivered to Resend
            {stats.recipients ? ` of ${stats.recipients}` : ""}
            {stats.failed ? `, ${stats.failed} failed` : ""}.
          </p>
          {status.status === "sending" && stats.recipients ? (
            <progress
              className="sb-send-panel__progress"
              max={stats.recipients}
              value={done}
            />
          ) : null}
          {status.status === "sending" && (
            <p className="sb-send-panel__note">
              You can leave this page; sending carries on.
            </p>
          )}
          {status.failures.length > 0 && (
            <details className="sb-send-panel__failures">
              <summary>{status.failedTotal} not sent</summary>
              <ul>
                {status.failures.map((f) => (
                  <li key={f.email}>
                    {f.email}
                    {f.error ? `: ${f.error}` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <a
            className="sb-send-panel__link"
            href={`${base}/preview`}
            target="_blank"
            rel="noreferrer"
          >
            View email ↗
          </a>
          <p className="sb-send-panel__note">
            To send it again or to other people, use Duplicate.
          </p>
        </>
      )}

      {message && (
        <p
          role={message.error ? "alert" : "status"}
          className={
            message.error ? "sb-send-panel__error" : "sb-send-panel__note"
          }
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
