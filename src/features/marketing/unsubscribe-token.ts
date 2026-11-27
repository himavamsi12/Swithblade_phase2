import { createHmac, timingSafeEqual } from "node:crypto";

/*
 * Unsubscribe links carry the customer id and a signature, so they work
 * without signing in but can't be forged to unsubscribe someone else.
 */

export function signUnsubscribe(customerId: number, secret: string): string {
  return createHmac("sha256", secret)
    .update(`marketing-unsubscribe:${customerId}`)
    .digest("base64url");
}

/** The customer id if the link is genuine, else null. */
export function verifyUnsubscribe(
  customerId: string | null | undefined,
  token: string | null | undefined,
  secret: string,
): number | null {
  if (!customerId || !token || !/^\d{1,12}$/.test(customerId)) return null;
  const id = Number(customerId);
  const expected = Buffer.from(signUnsubscribe(id, secret));
  const given = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected)
    ? id
    : null;
}
