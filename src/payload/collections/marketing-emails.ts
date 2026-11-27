import type {
  Where,
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionConfig,
  Endpoint,
  PayloadHandler,
} from "payload";
import { APIError } from "payload";
import { isAdmin } from "../access";
import { group } from "../groups";

/** Set by the sender so its own status updates pass the edit lock. */
export const MARKETING_SEND_CONTEXT = "marketingSend";

const SEND_PANEL = "/payload/admin/marketing-send-panel#MarketingSendPanel";
const REVIEW_LIST = "/payload/admin/marketing-review-list#MarketingReviewList";

/** Service messages go to a few named people, never a whole list. */
export const MAX_SERVICE_RECIPIENTS = 50;

type Data = { kind?: string; audience?: { type?: string } } | undefined;
const isService = (data: Data) => data?.kind === "service";

const isLink = (value: unknown) =>
  !value ||
  (typeof value === "string" &&
    (/^https?:\/\/\S+$/i.test(value.trim()) || /^\/\S*$/.test(value.trim())))
    ? true
    : "Use a full link (https://…) or a page on this site (/products).";

/** Once sending starts the email is final; duplicate it to send again. */
const lockOnceSent: CollectionBeforeChangeHook = ({
  data,
  originalDoc,
  operation,
  context,
}) => {
  if (operation !== "update" || context[MARKETING_SEND_CONTEXT]) return data;
  if (originalDoc?.status && originalDoc.status !== "draft") {
    throw new APIError(
      "This email has already been sent, so it can't be changed. Use Duplicate to make a copy and send that.",
      400,
      null,
      true,
    );
  }
  return data;
};

/** A sent email keeps its delivery log, so it can't be deleted. */
const keepOnceSent: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const doc = await req.payload.findByID({
    collection: "marketing-emails",
    id,
    depth: 0,
    req,
    select: { status: true },
  });
  if (doc.status !== "draft") {
    throw new APIError(
      "Sent emails are kept as a record of who received them.",
      400,
      null,
      true,
    );
  }
};

/*
 * The send panel's endpoints. The sending code is server-only and imports
 * this config, so it is loaded when a request comes in.
 */
const handler =
  (
    action:
      "audience" | "preview" | "test" | "send" | "status" | "for-customer",
  ): PayloadHandler =>
  async (req) => {
    const marketing = await import("@/features/marketing/repository");
    return action === "for-customer"
      ? marketing.createForCustomer(req)
      : marketing.handleSendPanel(action, req);
  };

const endpoints: Endpoint[] = [
  { path: "/:id/audience", method: "get", handler: handler("audience") },
  { path: "/:id/preview", method: "get", handler: handler("preview") },
  { path: "/:id/status", method: "get", handler: handler("status") },
  { path: "/:id/test", method: "post", handler: handler("test") },
  { path: "/:id/send", method: "post", handler: handler("send") },
  // "Email this customer" on a customer's page.
  {
    path: "/for-customer/:customerId",
    method: "post",
    handler: handler("for-customer"),
  },
];

/**
 * Emails to customers from the admin. Offers and news go to subscribed
 * customers: everyone, customer groups, picked customers, or customers chosen
 * by what they ordered. Service messages (about an order or account) go to a
 * few picked customers, subscribed or not.
 */
export const MarketingEmails: CollectionConfig = {
  slug: "marketing-emails",
  labels: { singular: "Customer email", plural: "Customer emails" },
  admin: {
    group: group.customers,
    useAsTitle: "name",
    defaultColumns: [
      "name",
      "kind",
      "subject",
      "status",
      "stats.sent",
      "sentAt",
    ],
    description:
      "Email offers and news to subscribed customers, or a message to particular customers.",
  },
  access: { read: isAdmin, create: isAdmin, update: isAdmin, delete: isAdmin },
  defaultSort: "-createdAt",
  endpoints,
  hooks: { beforeChange: [lockOnceSent], beforeDelete: [keepOnceSent] },
  fields: [
    {
      name: "name",
      type: "text",
      required: true,
      admin: {
        description: "For staff only, e.g. “Diwali sale – VIPs”.",
      },
    },
    {
      name: "kind",
      label: "Type of email",
      type: "radio",
      required: true,
      defaultValue: "marketing",
      options: [
        { label: "Offer or news (marketing)", value: "marketing" },
        {
          label: "Service message (about an order or account)",
          value: "service",
        },
      ],
      admin: {
        description:
          "Offers and news only go to customers who agreed to them. A service message is for something the customer needs to know, e.g. a delayed order, and goes to picked customers only. Never put an offer in a service message.",
      },
    },
    {
      type: "collapsible",
      label: "Email",
      fields: [
        {
          name: "subject",
          type: "text",
          required: true,
          maxLength: 150,
          admin: {
            description: "Write {{first_name}} to use the customer's name.",
          },
        },
        {
          name: "previewText",
          label: "Preview text",
          type: "text",
          maxLength: 200,
          admin: {
            description: "Shown after the subject in most inboxes. Optional.",
          },
        },
        { name: "heading", type: "text", maxLength: 150 },
        {
          name: "image",
          type: "upload",
          relationTo: "media",
          admin: { description: "A banner at the top. Optional." },
        },
        {
          name: "body",
          label: "Message",
          type: "textarea",
          required: true,
          admin: {
            rows: 10,
            description:
              "Leave a blank line between paragraphs. {{first_name}} becomes the customer's first name (or “there”).",
          },
        },
        {
          name: "promotion",
          label: "Coupon",
          type: "relationship",
          relationTo: "promotions",
          validate: (value: unknown, { data }: { data: unknown }) =>
            value && isService(data as Data)
              ? "Service messages can't include a coupon."
              : true,
          admin: {
            condition: (data) => !isService(data as Data),
            description:
              "Shows this promotion's code and discount in the email. Optional.",
          },
        },
        {
          type: "row",
          fields: [
            {
              name: "buttonLabel",
              label: "Button text",
              type: "text",
              defaultValue: "Shop now",
            },
            {
              name: "buttonUrl",
              label: "Button link",
              type: "text",
              defaultValue: "/products",
              validate: isLink,
              admin: {
                description: "A page on this site (/products) or a full link.",
              },
            },
          ],
        },
      ],
    },
    {
      name: "audience",
      label: "Send to",
      type: "group",
      admin: {
        description:
          "Offers and news only ever reach customers subscribed to marketing emails who have an email address.",
      },
      fields: [
        {
          name: "type",
          label: "Who",
          type: "radio",
          required: true,
          defaultValue: "all",
          validate: (value: unknown, { data }: { data: unknown }) =>
            isService(data as Data) && value !== "customers"
              ? "Service messages go to picked customers only."
              : true,
          options: [
            { label: "All subscribers", value: "all" },
            { label: "Customer groups", value: "groups" },
            { label: "Picked customers", value: "customers" },
            { label: "By their orders", value: "orders" },
          ],
        },
        {
          name: "groups",
          label: "Customer groups",
          type: "relationship",
          relationTo: "customer-groups",
          hasMany: true,
          admin: { condition: (_, s) => s?.type === "groups" },
        },
        {
          name: "customers",
          type: "relationship",
          relationTo: "customers",
          hasMany: true,
          // Every customer with an email; offers still skip anyone not
          // subscribed, and the Send box names who is skipped.
          filterOptions: (): Where => ({ email: { exists: true } }),
          validate: (value: unknown, { data }: { data: unknown }) =>
            isService(data as Data) &&
            Array.isArray(value) &&
            value.length > MAX_SERVICE_RECIPIENTS
              ? `A service message can go to at most ${MAX_SERVICE_RECIPIENTS} people.`
              : true,
          admin: {
            condition: (_, s) => s?.type === "customers",
            description:
              "Every customer with an email is listed. An offer only reaches those subscribed to marketing emails; a service message reaches everyone picked.",
          },
        },
        {
          name: "orders",
          label: "Order filters",
          type: "group",
          admin: {
            condition: (_, s) => s?.type === "orders",
            description:
              "Counts paid orders only. Leave a filter empty to ignore it; customers must match every filter you set.",
          },
          fields: [
            {
              type: "row",
              fields: [
                {
                  name: "placedAfter",
                  label: "Ordered on or after",
                  type: "date",
                  admin: { date: { pickerAppearance: "dayOnly" } },
                },
                {
                  name: "placedBefore",
                  label: "Ordered before",
                  type: "date",
                  admin: { date: { pickerAppearance: "dayOnly" } },
                },
              ],
            },
            {
              type: "row",
              fields: [
                {
                  name: "minOrders",
                  label: "At least this many orders",
                  type: "number",
                  min: 1,
                  admin: { step: 1 },
                },
                {
                  // A filter threshold typed by staff, so whole rupees; the
                  // audience code converts it to paise.
                  name: "minSpendRupees",
                  label: "Spent at least (₹)",
                  type: "number",
                  min: 0,
                  admin: {
                    step: 500,
                    description: "Total of their paid orders, e.g. 10000.",
                  },
                },
              ],
            },
            {
              name: "products",
              label: "Bought any of these products",
              type: "relationship",
              relationTo: "products",
              hasMany: true,
            },
            {
              name: "noOrdersSince",
              label: "Hasn't ordered since",
              type: "date",
              admin: {
                date: { pickerAppearance: "dayOnly" },
                description:
                  "Win back customers whose last order was before this date.",
              },
            },
          ],
        },
        {
          name: "excluded",
          label: "Who will get it",
          type: "relationship",
          relationTo: "customers",
          hasMany: true,
          admin: {
            condition: (_, s) => s?.type !== "customers",
            description:
              "Everyone who matches, after saving. Untick anyone who shouldn't get this email.",
            components: { Field: REVIEW_LIST },
          },
        },
      ],
    },
    {
      name: "sendPanel",
      type: "ui",
      admin: { position: "sidebar", components: { Field: SEND_PANEL } },
    },
    {
      name: "status",
      type: "select",
      required: true,
      defaultValue: "draft",
      index: true,
      options: [
        { label: "Draft", value: "draft" },
        { label: "Sending", value: "sending" },
        { label: "Sent", value: "sent" },
      ],
      access: { create: () => false, update: () => false },
      hooks: { beforeDuplicate: [() => "draft"] },
      admin: { position: "sidebar", readOnly: true },
    },
    {
      name: "stats",
      label: "Delivery",
      type: "group",
      access: { create: () => false, update: () => false },
      admin: { position: "sidebar", readOnly: true },
      fields: [
        {
          type: "row",
          fields: [
            {
              name: "recipients",
              type: "number",
              hooks: { beforeDuplicate: [() => null] },
            },
            {
              name: "sent",
              type: "number",
              hooks: { beforeDuplicate: [() => null] },
            },
            {
              name: "failed",
              type: "number",
              hooks: { beforeDuplicate: [() => null] },
            },
          ],
        },
      ],
    },
    {
      name: "sentAt",
      label: "Sent",
      type: "date",
      access: { create: () => false, update: () => false },
      hooks: { beforeDuplicate: [() => null] },
      admin: {
        position: "sidebar",
        readOnly: true,
        date: { pickerAppearance: "dayAndTime" },
      },
    },
    {
      name: "sentBy",
      label: "Sent by",
      type: "relationship",
      relationTo: "users",
      access: { create: () => false, update: () => false },
      hooks: { beforeDuplicate: [() => null] },
      admin: { position: "sidebar", readOnly: true },
    },
  ],
};
