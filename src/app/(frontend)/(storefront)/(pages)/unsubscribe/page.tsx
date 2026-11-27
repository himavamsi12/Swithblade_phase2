import type { Metadata } from "next";
import Link from "next/link";
import { getPayloadClient } from "@/features/account/customer";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { UnsubscribeForm } from "@/features/marketing/components/unsubscribe-form";
import {
  subscriptionOf,
  verifyUnsubscribeLink,
} from "@/features/marketing/repository";

export const metadata: Metadata = {
  title: "Unsubscribe",
  robots: { index: false },
};

/** "as***@gmail.com": enough to recognise, not enough to leak. */
const mask = (email: string) => {
  const [name = "", domain = ""] = email.split("@");
  return `${name.slice(0, 2)}${"*".repeat(Math.max(name.length - 2, 1))}@${domain}`;
};

export default async function UnsubscribePage({
  searchParams,
}: PageProps<"/unsubscribe">) {
  const { c, t } = await searchParams;
  const customerId = typeof c === "string" ? c : "";
  const token = typeof t === "string" ? t : "";
  const id = verifyUnsubscribeLink(customerId, token);
  const subscription = id
    ? await subscriptionOf(await getPayloadClient(), id)
    : null;

  if (!subscription) {
    return (
      <AuthShell
        title="Email preferences"
        heading="This link isn't valid"
        intro="It may be incomplete. You can also turn off offer emails from your account."
      >
        <p className="text-center">
          <Link href="/account" className="underline underline-offset-2">
            Go to your account
          </Link>
        </p>
      </AuthShell>
    );
  }

  const who = subscription.email ? mask(subscription.email) : "this address";
  return (
    <AuthShell
      title="Email preferences"
      heading={
        subscription.subscribed
          ? "Unsubscribe from offers and news?"
          : "You're already unsubscribed"
      }
      intro={
        subscription.subscribed
          ? `We'll stop sending marketing emails to ${who}.`
          : `${who} doesn't get our marketing emails.`
      }
    >
      {subscription.subscribed && (
        <UnsubscribeForm customerId={customerId} token={token} />
      )}
    </AuthShell>
  );
}
