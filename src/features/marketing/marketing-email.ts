import { siteConfig } from "@/config/site";
import { formatPriceCompact } from "@/lib/format";

/*
 * The marketing email layout: brand header, optional image, the staff's
 * text, an optional coupon box and button, and an unsubscribe footer. Table
 * layout and inline styles, because email clients ignore most CSS.
 */

const BRAND = "#0238bb";
const MUTED = "#6b6b6b";
const STROKE = "#e5e5e5";
const FONT = "Helvetica, Arial, sans-serif";

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

export const absoluteUrl = (path: string) =>
  new URL(path, siteConfig.url).toString();

export type Offer = {
  code: string;
  /** e.g. "20% off" or "₹500 off". */
  label: string | null;
};

export type MarketingContent = {
  subject: string;
  previewText?: string | null;
  heading?: string | null;
  /** Plain text: a blank line starts a new paragraph. */
  body: string;
  /** Public image URL, or a site path. */
  imageUrl?: string | null;
  button?: { label?: string | null; url?: string | null } | null;
  offer?: Offer | null;
};

/** "20% off" / "₹500 off" from a promotion's discount, or null. */
export function offerLabel(method: {
  type?: string | null;
  value?: number | null;
  currency?: string | null;
}): string | null {
  if (!method.value) return null;
  if (method.type === "percentage") return `${method.value}% off`;
  if (method.type === "fixed") {
    return `${formatPriceCompact(method.value, method.currency ?? "INR")} off`;
  }
  return null;
}

/** An absolute http(s) link, or null for anything else (javascript: etc.). */
function webLink(url: string | null | undefined): string | null {
  if (!url?.trim()) return null;
  try {
    const absolute = new URL(url.trim(), siteConfig.url);
    return /^https?:$/.test(absolute.protocol) ? absolute.toString() : null;
  } catch {
    return null;
  }
}

const FIRST_NAME = /\{\{\s*first_name\s*\}\}/gi;

/** Fills in `{{first_name}}`, or "there" when the name is unknown. */
export function personalize(text: string, firstName: string | null): string {
  return text.replace(FIRST_NAME, firstName?.trim() || "there");
}

const paragraphs = (text: string) =>
  text
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

export function marketingEmail(
  content: MarketingContent,
  recipient: { firstName: string | null },
  /** Null for a service message, which isn't marketing. */
  unsubscribeUrl: string | null,
) {
  const fill = (s: string) => personalize(s, recipient.firstName);
  const subject = fill(content.subject);
  const heading = content.heading ? fill(content.heading) : null;
  const body = paragraphs(fill(content.body));
  const preview = content.previewText ? fill(content.previewText) : null;
  const buttonUrl = webLink(content.button?.url);
  const buttonLabel = content.button?.label?.trim() || "Shop now";
  const image = content.imageUrl ? absoluteUrl(content.imageUrl) : null;
  const offer = content.offer;

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width" /><title>${escape(subject)}</title></head>
<body style="margin:0;padding:0;background:#f2f2f2">
${preview ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(preview)}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f2f2">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff">
  <tr><td style="padding:32px 32px 0;font:600 20px/1.2 ${FONT};letter-spacing:2px;text-transform:uppercase;color:#000">${escape(siteConfig.name)}</td></tr>
  ${image ? `<tr><td style="padding:24px 0 0"><img src="${escape(image)}" width="560" alt="" style="display:block;width:100%;max-width:560px;height:auto;border:0" /></td></tr>` : ""}
  ${heading ? `<tr><td style="padding:24px 32px 0;font:600 22px/1.3 ${FONT};color:#000">${escape(heading)}</td></tr>` : ""}
  ${body
    .map(
      (p) =>
        `<tr><td style="padding:12px 32px 0;font:15px/1.6 ${FONT};color:#000">${escape(p).replace(/\n/g, "<br />")}</td></tr>`,
    )
    .join("\n  ")}
  ${
    offer
      ? `<tr><td style="padding:24px 32px 0">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px dashed ${BRAND}">
      <tr><td align="center" style="padding:18px 16px">
        ${offer.label ? `<div style="font:600 14px/1.4 ${FONT};color:#000;text-transform:uppercase;letter-spacing:1px">${escape(offer.label)}</div>` : ""}
        <div style="font:12px/1.5 ${FONT};color:${MUTED};margin-top:4px">Use code at checkout</div>
        <div style="font:700 22px/1.3 ${FONT};color:${BRAND};letter-spacing:3px;margin-top:6px">${escape(offer.code)}</div>
      </td></tr>
    </table>
  </td></tr>`
      : ""
  }
  ${
    buttonUrl
      ? `<tr><td style="padding:28px 32px 0">
    <a href="${escape(buttonUrl)}" style="display:inline-block;background:${BRAND};color:#fff;text-decoration:none;font:500 14px/1 ${FONT};padding:14px 24px">${escape(buttonLabel)}</a>
  </td></tr>`
      : ""
  }
  <tr><td style="padding:32px 32px 32px"><div style="border-top:1px solid ${STROKE}"></div></td></tr>
</table>
<p style="font:12px/1.5 ${FONT};color:${MUTED};margin:16px 0 0;max-width:560px">${
    unsubscribeUrl
      ? `You're getting this because you subscribed to ${escape(siteConfig.name)} offers and news. <a href="${escape(unsubscribeUrl)}" style="color:${MUTED}">Unsubscribe</a>`
      : `You're getting this email about your ${escape(siteConfig.name)} account. Questions? Just reply.`
  }</p>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    ...(heading ? [heading, ""] : []),
    ...body.flatMap((p) => [p, ""]),
    ...(offer
      ? [
          `${offer.label ? `${offer.label}: ` : ""}use code ${offer.code} at checkout`,
          "",
        ]
      : []),
    ...(buttonUrl ? [`${buttonLabel}: ${buttonUrl}`, ""] : []),
    "—",
    ...(unsubscribeUrl
      ? [
          `You're getting this because you subscribed to ${siteConfig.name} offers and news.`,
          `Unsubscribe: ${unsubscribeUrl}`,
        ]
      : [
          `You're getting this email about your ${siteConfig.name} account. Questions? Just reply.`,
        ]),
  ].join("\n");

  return { subject, html, text };
}
