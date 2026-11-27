import { getPayloadClient } from "@/features/account/customer";
import { retryOrderFollowUps } from "@/features/checkout/retry";
import { resumeStalledSends } from "@/features/marketing/repository";
import { purgeOldHolds } from "@/features/stock/repository";
import { isAuthorizedCron } from "@/lib/cron";

export const dynamic = "force-dynamic";
// Razorpay and Shiprocket calls for a backlog of orders can take a while.
export const maxDuration = 300;

/**
 * Scheduled in vercel.json: recovers missed orders, retries follow-ups and
 * finishes marketing email sends that stopped.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCron(request.headers.get("authorization"))) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const summary = await retryOrderFollowUps();
    const holdsPurged = await purgeOldHolds().catch((error: unknown) => {
      console.error("Purging old stock holds failed", error);
      return 0;
    });
    // Marketing emails whose sending stopped and nobody had the admin open.
    const marketingResumed = await resumeStalledSends(
      await getPayloadClient(),
    ).catch((error: unknown) => {
      console.error("Resuming marketing emails failed", error);
      return 0;
    });
    return Response.json(
      { ...summary, holdsPurged, marketingResumed },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Order retry cron failed", error);
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
