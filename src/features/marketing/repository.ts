import "server-only";
import { sql } from "@payloadcms/db-postgres";
import { after } from "next/server";
import type { Payload, PayloadRequest } from "payload";
import {
  BATCH_SIZE,
  emailEnabled,
  sendMarketingBatch,
  type BatchEmail,
} from "@/features/notifications/email";
import type {
  Customer,
  MarketingEmail,
  Media,
  Promotion,
} from "@/payload-types";
import {
  MARKETING_SEND_CONTEXT,
  MAX_SERVICE_RECIPIENTS,
} from "@/payload/collections/marketing-emails";
import type { MarketingConsentSource } from "@/payload/collections/customers";
import { DB_SCHEMA } from "@/payload/constants";
import { payloadEnv } from "@/payload/env";
import {
  orderTotals,
  selectRecipients,
  type AudienceRule,
  type PaidOrder,
  type Subscriber,
} from "./audience";
import {
  absoluteUrl,
  marketingEmail,
  offerLabel,
  type MarketingContent,
} from "./marketing-email";
import { signUnsubscribe, verifyUnsubscribe } from "./unsubscribe-token";

/*
 * Sending marketing emails from the admin. Each recipient gets a row in
 * `marketing-email-recipients` before their email goes out; the row's unique
 * (email, address) pair is what stops a resumed or doubled-up send from
 * emailing anyone twice. Sending runs after the admin's request returns,
 * stops itself before the time limit, and is picked up again by the send
 * panel's status checks or the daily cron.
 */

/** No progress for this long means the sender stopped; another may resume. */
const STALE_SECONDS = 120;
/** Rows still "sending" this long after their batch are put down as failed. */
const INTERRUPTED_MINUTES = 15;
/** Stop starting new batches after this, well inside the 300 s limit. */
const RUN_BUDGET_MS = 240_000;
/** Pause between batches to stay under Resend's request rate limit. */
const BATCH_PAUSE_MS = 600;
const PAID = ["captured", "partially_refunded"];

const RECIPIENTS = sql.raw(`"${DB_SCHEMA}"."marketing_email_recipients"`);
const EMAILS = sql.raw(`"${DB_SCHEMA}"."marketing_emails"`);

const idOf = (value: number | { id: number } | null | undefined) =>
  value == null ? null : typeof value === "object" ? value.id : value;

const rowsOf = <T>(result: unknown) =>
  ((result as { rows?: T[] }).rows ?? []) as T[];

const execute = (payload: Payload, query: ReturnType<typeof sql>) =>
  (
    payload.db as unknown as {
      drizzle: { execute: (q: ReturnType<typeof sql>) => Promise<unknown> };
    }
  ).drizzle.execute(query);

// --- Links --------------------------------------------------------------

const unsubscribeQuery = (customerId: number) =>
  `c=${customerId}&t=${signUnsubscribe(customerId, payloadEnv.PAYLOAD_SECRET)}`;

/** The customer id an unsubscribe link is for, or null if it's not genuine. */
export const verifyUnsubscribeLink = (
  customerId: string | null | undefined,
  token: string | null | undefined,
) => verifyUnsubscribe(customerId, token, payloadEnv.PAYLOAD_SECRET);

/** The footer link: a page that asks the customer to confirm. */
export const unsubscribePageUrl = (customerId: number) =>
  absoluteUrl(`/unsubscribe?${unsubscribeQuery(customerId)}`);

/** Gmail's and Yahoo's one-click unsubscribe button posts here. */
const oneClickUrl = (customerId: number) =>
  absoluteUrl(`/api/email/unsubscribe?${unsubscribeQuery(customerId)}`);

// --- Audience -----------------------------------------------------------

const isService = (doc: Pick<MarketingEmail, "kind">) => doc.kind === "service";

/**
 * Who can be emailed: for offers and news, subscribed customers; for a
 * service message, the picked customers whether subscribed or not.
 */
async function reachable(
  payload: Payload,
  doc: MarketingEmail,
): Promise<Subscriber[]> {
  const picked = (doc.audience?.customers ?? []).map((c) => idOf(c)!);
  const { docs } = await payload.find({
    collection: "customers",
    where: {
      and: [
        isService(doc)
          ? { id: { in: picked.slice(0, MAX_SERVICE_RECIPIENTS) } }
          : { "marketing.subscribed": { equals: true } },
        { email: { exists: true } },
      ],
    },
    pagination: false,
    depth: 0,
    select: { email: true, firstName: true, lastName: true, groups: true },
  });
  return docs
    .filter((c): c is Customer & { email: string } => Boolean(c.email))
    .map((c) => ({
      id: c.id,
      email: c.email.toLowerCase(),
      firstName: c.firstName ?? null,
      name: [c.firstName, c.lastName].filter(Boolean).join(" ") || null,
      groupIds: (c.groups ?? []).map((g) => idOf(g)!).filter(Boolean),
    }));
}

/** Paid orders, matched to customers by account or else by email. */
async function paidOrders(
  payload: Payload,
  people: Subscriber[],
): Promise<PaidOrder[]> {
  const byEmail = new Map(people.map((s) => [s.email, s.id]));
  const { docs } = await payload.find({
    collection: "orders",
    where: { paymentStatus: { in: PAID } },
    pagination: false,
    depth: 0,
    select: {
      customer: true,
      customerEmail: true,
      amount: true,
      createdAt: true,
      lineItems: { productSlug: true },
    },
  });
  return docs.flatMap((order) => {
    const customerId =
      idOf(order.customer) ??
      byEmail.get(order.customerEmail?.toLowerCase() ?? "");
    if (!customerId) return [];
    return [
      {
        customerId,
        amount: order.amount ?? 0,
        createdAt: order.createdAt,
        productHandles: (order.lineItems ?? [])
          .map((l) => l.productSlug)
          .filter((h): h is string => Boolean(h)),
      },
    ];
  });
}

async function audienceRule(
  payload: Payload,
  doc: MarketingEmail,
): Promise<AudienceRule> {
  const audience = doc.audience;
  const productIds = (audience?.orders?.products ?? [])
    .map((p) => idOf(p as number | { id: number }))
    .filter((id): id is number => id !== null);
  const productHandles = productIds.length
    ? (
        await payload.find({
          collection: "products",
          where: { id: { in: productIds } },
          pagination: false,
          depth: 0,
          select: { handle: true },
        })
      ).docs
        .map((p) => (p as { handle?: string | null }).handle)
        .filter((h): h is string => Boolean(h))
    : [];
  return {
    type: audience?.type ?? "all",
    groupIds: (audience?.groups ?? []).map((g) => idOf(g)!),
    customerIds: (audience?.customers ?? []).map((c) => idOf(c)!),
    orders: {
      placedAfter: audience?.orders?.placedAfter,
      placedBefore: audience?.orders?.placedBefore,
      minOrders: audience?.orders?.minOrders,
      minSpend:
        audience?.orders?.minSpendRupees != null
          ? Math.round(audience.orders.minSpendRupees * 100)
          : null,
      noOrdersSince: audience?.orders?.noOrdersSince,
      // Products were picked but none still exist: match nobody, not everyone.
      productHandles:
        productIds.length && !productHandles.length
          ? ["\u0000none"]
          : productHandles,
    },
  };
}

export type ReviewRow = {
  id: number;
  email: string;
  name: string | null;
  orders: number;
  /** Paise, across all paid orders. */
  spend: number;
};

export async function audienceOf(
  payload: Payload,
  doc: MarketingEmail,
): Promise<{
  /** Who it goes to: everyone matched, less anyone unticked. */
  recipients: Subscriber[];
  /** Everyone matched, with their order totals, for the review list. */
  matched: ReviewRow[];
  /** How many could be reached at all (subscribed, or picked). */
  reachable: number;
}> {
  const people = await reachable(payload, doc);
  const rule = await audienceRule(payload, doc);
  const orders = await paidOrders(payload, people);
  const picked = selectRecipients(people, rule, orders);
  // Unticking only applies when not picking customers one by one.
  const excluded = new Set(
    rule.type === "customers"
      ? []
      : (doc.audience?.excluded ?? []).map((c) => idOf(c)!),
  );
  const totals = orderTotals(orders);
  return {
    recipients: picked.filter((p) => !excluded.has(p.id)),
    matched: picked.map((p) => ({
      id: p.id,
      email: p.email,
      name: p.name ?? null,
      orders: totals.get(p.id)?.orders ?? 0,
      spend: totals.get(p.id)?.spend ?? 0,
    })),
    reachable: people.length,
  };
}

// --- Content ------------------------------------------------------------

function contentOf(doc: MarketingEmail): MarketingContent {
  const image = typeof doc.image === "object" ? (doc.image as Media) : null;
  const promotion =
    !isService(doc) && typeof doc.promotion === "object"
      ? (doc.promotion as Promotion)
      : null;
  return {
    subject: doc.subject,
    previewText: doc.previewText,
    heading: doc.heading,
    body: doc.body,
    // A resized copy from Next's image optimizer, not the full upload.
    imageUrl: image?.url
      ? `/_next/image?url=${encodeURIComponent(image.url)}&w=1200&q=80`
      : null,
    button: { label: doc.buttonLabel, url: doc.buttonUrl },
    offer: promotion
      ? {
          code: promotion.code,
          label: offerLabel(promotion.applicationMethod ?? {}),
        }
      : null,
  };
}

function emailFor(
  content: MarketingContent,
  person: Subscriber,
  service: boolean,
): BatchEmail {
  if (service) {
    return { to: person.email, ...marketingEmail(content, person, null) };
  }
  return {
    to: person.email,
    ...marketingEmail(content, person, unsubscribePageUrl(person.id)),
    headers: {
      "List-Unsubscribe": `<${oneClickUrl(person.id)}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

// --- Sending ------------------------------------------------------------

/**
 * Marks the email as sending if it is a draft, or takes over a send whose
 * sender stopped. Atomic, so only one sender runs per email.
 */
async function claim(payload: Payload, id: number, from: "draft" | "stale") {
  const condition =
    from === "draft"
      ? sql`status = 'draft'`
      : sql`status = 'sending' and updated_at < now() - make_interval(secs => ${STALE_SECONDS})`;
  const result = await execute(
    payload,
    sql`update ${EMAILS} set status = 'sending', updated_at = now()
        where id = ${id} and ${condition} returning id`,
  );
  return rowsOf<{ id: number }>(result).length > 0;
}

async function recordStats(payload: Payload, id: number, finished: boolean) {
  const result = await execute(
    payload,
    sql`select status, count(*)::int as n from ${RECIPIENTS}
        where message_id = ${id} group by status`,
  );
  const counts = Object.fromEntries(
    rowsOf<{ status: string; n: number }>(result).map((r) => [r.status, r.n]),
  );
  const sent = counts.sent ?? 0;
  const failed = counts.failed ?? 0;
  await payload.update({
    collection: "marketing-emails",
    id,
    depth: 0,
    context: { [MARKETING_SEND_CONTEXT]: true },
    data: {
      stats: {
        sent,
        failed,
        ...(finished && { recipients: sent + failed }),
      },
      ...(finished && { status: "sent", sentAt: new Date().toISOString() }),
    } as Partial<MarketingEmail>,
  });
}

/** Sends to everyone not yet sent to, until done or out of time. */
export async function runSend(payload: Payload, id: number): Promise<void> {
  const deadline = Date.now() + RUN_BUDGET_MS;
  try {
    const doc = await payload.findByID({
      collection: "marketing-emails",
      id,
      depth: 1,
    });
    if (doc.status !== "sending") return;

    // A batch cut off mid-send may or may not have gone out: never resend.
    await execute(
      payload,
      sql`update ${RECIPIENTS} set status = 'failed',
            error = 'Interrupted while sending; may have been delivered'
          where message_id = ${id} and status = 'sending'
            and updated_at < now() - make_interval(mins => ${INTERRUPTED_MINUTES})`,
    );

    const content = contentOf(doc);
    const { recipients } = await audienceOf(payload, doc);
    const done = new Set(
      rowsOf<{ email: string }>(
        await execute(
          payload,
          sql`select email from ${RECIPIENTS} where message_id = ${id}`,
        ),
      ).map((r) => r.email),
    );
    const remaining = recipients.filter((r) => !done.has(r.email));

    for (let i = 0; i < remaining.length; i += BATCH_SIZE) {
      if (Date.now() > deadline) {
        await recordStats(payload, id, false);
        return;
      }
      const batch = remaining.slice(i, i + BATCH_SIZE);
      // Claim rows first; anyone already claimed by another sender is skipped.
      const claimed = rowsOf<{ id: number; email: string }>(
        await execute(
          payload,
          sql`insert into ${RECIPIENTS} (message_id, customer_id, email, status)
              select ${id}, r.customer_id, r.email, 'sending'
              from jsonb_to_recordset(${JSON.stringify(
                batch.map((b) => ({ customer_id: b.id, email: b.email })),
              )}::jsonb) as r(customer_id int, email text)
              on conflict (message_id, email) do nothing
              returning id, email`,
        ),
      );
      if (claimed.length) {
        const people = new Map(batch.map((b) => [b.email, b]));
        const emails = claimed.map((row) =>
          emailFor(content, people.get(row.email)!, isService(doc)),
        );
        try {
          const ids = await sendMarketingBatch(
            emails,
            `marketing/${id}/${claimed[0]!.id}-${claimed.length}`,
            { service: isService(doc) },
          );
          await execute(
            payload,
            sql`update ${RECIPIENTS} as r
                set status = 'sent', resend_id = t.resend_id, sent_at = now(),
                    updated_at = now()
                from jsonb_to_recordset(${JSON.stringify(
                  claimed.map((row, n) => ({ id: row.id, resend_id: ids[n] })),
                )}::jsonb) as t(id int, resend_id text)
                where r.id = t.id`,
          );
        } catch (error) {
          const message = (
            error instanceof Error ? error.message : String(error)
          ).slice(0, 500);
          console.error(`Marketing email ${id}: batch failed`, message);
          await execute(
            payload,
            sql`update ${RECIPIENTS} set status = 'failed', error = ${message},
                  updated_at = now()
                where id in (select (value)::int from jsonb_array_elements_text(${JSON.stringify(
                  claimed.map((row) => String(row.id)),
                )}::jsonb))`,
          );
        }
      }
      await recordStats(payload, id, false);
      if (i + BATCH_SIZE < remaining.length) {
        await new Promise((r) => setTimeout(r, BATCH_PAUSE_MS));
      }
    }
    await recordStats(payload, id, true);
  } catch (error) {
    // Left as "sending": the next status check or the daily cron resumes it.
    console.error(`Marketing email ${id}: send stopped`, error);
  }
}

/** For the daily cron: finishes sends whose sender stopped. */
export async function resumeStalledSends(payload: Payload): Promise<number> {
  const { docs } = await payload.find({
    collection: "marketing-emails",
    where: { status: { equals: "sending" } },
    pagination: false,
    depth: 0,
    select: { status: true },
  });
  let resumed = 0;
  for (const { id } of docs) {
    if (!(await claim(payload, id, "stale"))) continue;
    await runSend(payload, id);
    resumed += 1;
  }
  return resumed;
}

// --- Admin send panel -----------------------------------------------------

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function handleSendPanel(
  action: "audience" | "preview" | "test" | "send" | "status",
  req: PayloadRequest,
): Promise<Response> {
  const id = Number(req.routeParams?.id);
  if (!Number.isInteger(id)) return json({ error: "Not found" }, 404);
  const { payload } = req;
  // Goes through the collection's access rules, so only verified staff
  // (signed in with their authenticator code) get past this.
  const doc = await payload.findByID({
    collection: "marketing-emails",
    id,
    depth: 1,
    req,
    overrideAccess: false,
  });

  switch (action) {
    case "audience": {
      const { recipients, matched, reachable } = await audienceOf(payload, doc);
      // Picked for an offer but not subscribed: left out, and said so.
      const pickedIds = (doc.audience?.customers ?? []).map((c) => idOf(c)!);
      const notSubscribed =
        !isService(doc) &&
        doc.audience?.type === "customers" &&
        pickedIds.length
          ? (
              await payload.find({
                collection: "customers",
                where: {
                  and: [
                    { id: { in: pickedIds } },
                    { "marketing.subscribed": { not_equals: true } },
                  ],
                },
                pagination: false,
                depth: 0,
                select: { email: true },
              })
            ).docs.map((c) => c.email ?? `customer #${c.id}`)
          : [];
      if (new URL(req.url ?? "", "http://x").searchParams.get("list")) {
        return json({ matched });
      }
      return json({
        count: recipients.length,
        reachable,
        service: isService(doc),
        sample: recipients.slice(0, 5).map((r) => r.email),
        notSubscribed,
        emailEnabled: emailEnabled(),
      });
    }

    case "preview": {
      const firstName =
        (req.user as { firstName?: string | null } | null)?.firstName ?? "Asha";
      const { html } = marketingEmail(
        contentOf(doc),
        { firstName },
        isService(doc) ? null : "#",
      );
      return new Response(html, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Content-Security-Policy":
            "default-src 'none'; img-src * data:; style-src 'unsafe-inline'",
        },
      });
    }

    case "test": {
      const to = (req.user as { email?: string } | null)?.email;
      if (!to) return json({ error: "Your account has no email." }, 400);
      if (!emailEnabled()) {
        return json({ error: "Email isn't set up (RESEND_API_KEY)." }, 400);
      }
      const firstName =
        (req.user as { firstName?: string | null } | null)?.firstName ?? null;
      const content = contentOf(doc);
      const email = marketingEmail(
        content,
        { firstName },
        isService(doc) ? null : absoluteUrl("/"),
      );
      try {
        await sendMarketingBatch(
          [{ to, ...email, subject: `[Test] ${email.subject}` }],
          `marketing-test/${id}/${Date.now()}`,
          { service: isService(doc) },
        );
      } catch (error) {
        return json(
          { error: error instanceof Error ? error.message : "Not sent" },
          502,
        );
      }
      return json({ ok: true, to });
    }

    case "send": {
      if (!emailEnabled()) {
        return json({ error: "Email isn't set up (RESEND_API_KEY)." }, 400);
      }
      if (doc.status !== "draft") {
        return json({ error: "This email has already been sent." }, 409);
      }
      const { recipients } = await audienceOf(payload, doc);
      if (!recipients.length) {
        return json({ error: "Nobody matches who to send to." }, 400);
      }
      if (!(await claim(payload, id, "draft"))) {
        return json({ error: "This email is already sending." }, 409);
      }
      await payload.update({
        collection: "marketing-emails",
        id,
        depth: 0,
        context: { [MARKETING_SEND_CONTEXT]: true },
        data: {
          stats: { recipients: recipients.length, sent: 0, failed: 0 },
          sentBy: idOf(req.user as { id: number } | null),
        } as Partial<MarketingEmail>,
      });
      after(() => runSend(payload, id));
      return json({ ok: true, recipients: recipients.length });
    }

    case "status": {
      // The panel checks every few seconds while sending; if the sender has
      // stopped (time limit, crash), this starts it again.
      if (doc.status === "sending" && (await claim(payload, id, "stale"))) {
        after(() => runSend(payload, id));
      }
      const failures = await payload.find({
        collection: "marketing-email-recipients",
        where: {
          and: [{ message: { equals: id } }, { status: { equals: "failed" } }],
        },
        limit: 10,
        sort: "-updatedAt",
        depth: 0,
        select: { email: true, error: true },
      });
      return json({
        status: doc.status,
        stats: doc.stats ?? {},
        sentAt: doc.sentAt ?? null,
        failures: failures.docs.map((f) => ({
          email: f.email,
          error: f.error ?? null,
        })),
        failedTotal: failures.totalDocs,
      });
    }
  }
}

/**
 * "Email this customer": a new draft addressed to just them, as an offer if
 * they're subscribed, else as a service message.
 */
export async function createForCustomer(
  req: PayloadRequest,
): Promise<Response> {
  const customerId = Number(req.routeParams?.customerId);
  if (!Number.isInteger(customerId)) return json({ error: "Not found" }, 404);
  const { payload } = req;
  // Both go through access rules: verified staff only.
  const customer = await payload.findByID({
    collection: "customers",
    id: customerId,
    depth: 0,
    req,
    overrideAccess: false,
  });
  if (!customer.email) {
    return json({ error: "This customer has no email address." }, 400);
  }
  const subscribed = Boolean(customer.marketing?.subscribed);
  const doc = await payload.create({
    collection: "marketing-emails",
    req,
    overrideAccess: false,
    depth: 0,
    data: {
      name: `Email to ${customer.email}`,
      kind: subscribed ? "marketing" : "service",
      // Staff can't set it (field access); stated for the type.
      status: "draft",
      subject: "A note from Switchblade",
      body: "Hi {{first_name}},\n\n",
      audience: { type: "customers", customers: [customerId] },
    },
  });
  return json({ id: doc.id, kind: doc.kind });
}

// --- Subscriptions ------------------------------------------------------

export async function setMarketingSubscription(
  payload: Payload,
  customerId: number,
  subscribed: boolean,
  source: MarketingConsentSource,
): Promise<void> {
  await payload.update({
    collection: "customers",
    id: customerId,
    depth: 0,
    context: { marketingSource: source },
    data: { marketing: { subscribed } },
  });
}

/** The customer's email for the unsubscribe page, or null if gone. */
export async function subscriptionOf(
  payload: Payload,
  customerId: number,
): Promise<{ email: string | null; subscribed: boolean } | null> {
  const customer = await payload
    .findByID({
      collection: "customers",
      id: customerId,
      depth: 0,
      select: { email: true, marketing: true },
    })
    .catch(() => null);
  if (!customer) return null;
  return {
    email: customer.email ?? null,
    subscribed: Boolean(customer.marketing?.subscribed),
  };
}
