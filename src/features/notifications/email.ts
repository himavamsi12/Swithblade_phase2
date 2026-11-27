import "server-only";
import { z } from "zod";

/*
 * Transactional email through Resend's HTTP API. Email is disabled, not
 * broken, while the keys are unset.
 */
const schema = z.object({
  RESEND_API_KEY: z.string().min(1).optional(),
  /** A sender on a domain verified in Resend, e.g. "Switchblade <orders@…>". */
  EMAIL_FROM: z.string().min(1).optional(),
  /** Where replies go, e.g. a support inbox. */
  EMAIL_REPLY_TO: z.email().optional(),
  /** Staff inbox for problems needing a person, e.g. an order not shipped. */
  STORE_ALERT_EMAIL: z.email().optional(),
  /**
   * Sender for marketing emails, ideally on its own subdomain (e.g.
   * "Switchblade <offers@news.…>") so complaints about offers never hurt
   * order emails. Falls back to EMAIL_FROM.
   */
  MARKETING_EMAIL_FROM: z.string().min(1).optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(
    `Invalid email environment variables:\n${z.prettifyError(parsed.error)}`,
  );
}
const {
  RESEND_API_KEY: apiKey,
  EMAIL_FROM: from,
  EMAIL_REPLY_TO: replyTo,
  STORE_ALERT_EMAIL: alertEmail,
  MARKETING_EMAIL_FROM: marketingFrom,
} = parsed.data;

const TIMEOUT_MS = 8_000;

export const emailEnabled = () => Boolean(apiKey && from);

/** The staff alert inbox, or null if alerts are off. */
export const staffAlertEmail = () => (emailEnabled() && alertEmail) || null;

export type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Resend drops repeats of the same key for 24 hours. */
  idempotencyKey: string;
};

/** Sends one email; throws with Resend's message on failure. */
export async function sendEmail(email: Email): Promise<{ id: string }> {
  if (!apiKey || !from) throw new Error("Email is not configured");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": email.idempotencyKey,
    },
    body: JSON.stringify({
      from,
      to: [email.to],
      subject: email.subject,
      html: email.html,
      text: email.text,
      ...(replyTo && { reply_to: replyTo }),
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = (await res.json().catch(() => null)) as {
    id?: string;
    message?: string;
  } | null;
  if (!res.ok || !body?.id) {
    throw new Error(`Resend ${res.status}: ${body?.message ?? "no response"}`);
  }
  return { id: body.id };
}

export type BatchEmail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Extra headers, e.g. List-Unsubscribe. */
  headers?: Record<string, string>;
};

/** Resend's limit per batch call. */
export const BATCH_SIZE = 100;

/**
 * Sends up to BATCH_SIZE emails in one call: from the marketing sender, or
 * for service messages (about an order or account) the usual sender. Returns Resend's ids in the same order; throws on failure, in which
 * case none were sent (Resend accepts or rejects a batch as a whole).
 */
export async function sendMarketingBatch(
  emails: BatchEmail[],
  idempotencyKey: string,
  options: { service?: boolean } = {},
): Promise<string[]> {
  const sender = options.service ? from : (marketingFrom ?? from);
  if (!apiKey || !sender) throw new Error("Email is not configured");
  if (emails.length === 0) return [];
  if (emails.length > BATCH_SIZE) {
    throw new Error(`At most ${BATCH_SIZE} emails per batch`);
  }
  const res = await fetch("https://api.resend.com/emails/batch", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(
      emails.map((email) => ({
        from: sender,
        to: [email.to],
        subject: email.subject,
        html: email.html,
        text: email.text,
        ...(replyTo && { reply_to: replyTo }),
        ...(email.headers && { headers: email.headers }),
      })),
    ),
    signal: AbortSignal.timeout(TIMEOUT_MS * 2),
  });
  const body = (await res.json().catch(() => null)) as {
    data?: Array<{ id?: string }>;
    message?: string;
  } | null;
  const ids = body?.data?.map((d) => d.id ?? "") ?? [];
  if (!res.ok || ids.length !== emails.length) {
    throw new Error(`Resend ${res.status}: ${body?.message ?? "no response"}`);
  }
  return ids;
}
