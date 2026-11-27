import type { CollectionConfig } from "payload";
import { isAdmin } from "../access";
import { group } from "../groups";

/**
 * One row per person a marketing email went to: the delivery log, and what
 * stops anyone getting the same email twice (unique per email + address).
 * Written only by the sender (`features/marketing/repository.ts`).
 */
export const MarketingEmailRecipients: CollectionConfig = {
  slug: "marketing-email-recipients",
  labels: { singular: "Email recipient", plural: "Email recipients" },
  admin: {
    group: group.customers,
    hidden: true,
    useAsTitle: "email",
    defaultColumns: ["email", "status", "sentAt", "error"],
  },
  access: {
    read: isAdmin,
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  indexes: [{ fields: ["message", "email"], unique: true }],
  fields: [
    {
      name: "message",
      type: "relationship",
      relationTo: "marketing-emails",
      required: true,
      index: true,
    },
    { name: "customer", type: "relationship", relationTo: "customers" },
    { name: "email", type: "email", required: true },
    {
      name: "status",
      type: "select",
      required: true,
      defaultValue: "sending",
      index: true,
      options: [
        { label: "Sending", value: "sending" },
        { label: "Sent", value: "sent" },
        { label: "Failed", value: "failed" },
      ],
    },
    { name: "resendId", label: "Resend ID", type: "text" },
    { name: "error", type: "text" },
    { name: "sentAt", type: "date" },
  ],
};
