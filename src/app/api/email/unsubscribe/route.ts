import { getPayloadClient } from "@/features/account/customer";
import {
  setMarketingSubscription,
  verifyUnsubscribeLink,
} from "@/features/marketing/repository";

export const dynamic = "force-dynamic";

/**
 * One-click unsubscribe (RFC 8058): Gmail's and Yahoo's "Unsubscribe" button
 * posts to the List-Unsubscribe link in each marketing email.
 */
export async function POST(request: Request) {
  const params = new URL(request.url).searchParams;
  const customerId = verifyUnsubscribeLink(params.get("c"), params.get("t"));
  if (!customerId) return new Response("Invalid link", { status: 400 });
  try {
    await setMarketingSubscription(
      await getPayloadClient(),
      customerId,
      false,
      "unsubscribe-link",
    );
  } catch (error) {
    console.error("One-click unsubscribe failed", error);
    return new Response("Try again later", { status: 500 });
  }
  return new Response("Unsubscribed", {
    headers: { "Cache-Control": "no-store" },
  });
}
