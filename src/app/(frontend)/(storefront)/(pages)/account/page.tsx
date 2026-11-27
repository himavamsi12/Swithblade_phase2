import type { Metadata, Route } from "next";
import { redirect } from "next/navigation";
import { AccountShell } from "@/features/account/components/account-shell";
import { AddressBook } from "@/features/account/components/address-book";
import { ProfileCard } from "@/features/account/components/profile-card";
import {
  getSignedInCustomer,
  listCustomerAddresses,
} from "@/features/account/customer";
import { AuthForm } from "@/features/auth/components/auth-form";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { SyncBagNow } from "@/features/cart/components/bag-sync";
import { MarketingPreference } from "@/features/marketing/components/marketing-preference";
import { safeNextPath } from "@/features/auth/redirect";
import { getCurrentUser } from "@/lib/supabase-server";

export const metadata: Metadata = {
  title: "Account",
  robots: { index: false },
};

export default async function AccountPage({
  searchParams,
}: PageProps<"/account">) {
  const [user, { error, next: nextParam }] = await Promise.all([
    getCurrentUser(),
    searchParams,
  ]);
  // Set when a signed-out shopper followed a link, e.g. "View your order".
  const next =
    typeof nextParam === "string" && safeNextPath(nextParam, "") !== ""
      ? safeNextPath(nextParam)
      : undefined;

  if (user && next) redirect(next as Route);
  if (user) {
    const session = await getSignedInCustomer();
    if (session) {
      const { customer } = session;
      const addresses = await listCustomerAddresses(customer.id);
      return (
        <AccountShell firstName={customer.firstName ?? null}>
          {/* Sign-in lands here: bring the guest bag into the account. */}
          <SyncBagNow key={customer.id} />
          <ProfileCard
            profile={{
              email: customer.email ?? null,
              firstName: customer.firstName ?? null,
              lastName: customer.lastName ?? null,
              phone: customer.phone ?? null,
              // Verified once it's the account's confirmed phone in Supabase.
              phoneVerified: Boolean(
                customer.phone &&
                user.phone &&
                customer.phone.replace(/\D/g, "") ===
                  user.phone.replace(/\D/g, ""),
              ),
            }}
          />
          {/* Marketing emails need an address to go to. */}
          {customer.email && (
            <MarketingPreference
              subscribed={Boolean(customer.marketing?.subscribed)}
            />
          )}
          <AddressBook
            addresses={addresses.map((a) => ({
              id: a.id,
              title: a.title ?? null,
              firstName: a.firstName ?? null,
              lastName: a.lastName ?? null,
              addressLine1: a.addressLine1 ?? null,
              addressLine2: a.addressLine2 ?? null,
              city: a.city ?? null,
              state: a.state ?? null,
              postalCode: a.postalCode ?? null,
              country: a.country,
              phone: a.phone ?? null,
            }))}
          />
        </AccountShell>
      );
    }
  }

  return (
    <AuthShell
      heading="Welcome!"
      intro={
        <>
          Sign In Or Create An Account In Seconds
          <br />
          Use Your Google Account To Continue
        </>
      }
    >
      {/* Sign-out lands here: empty the bag in this browser. */}
      <SyncBagNow key="guest" />
      {error === "link" && (
        <p role="alert" className="mb-4 text-center text-body-3 text-red-600">
          That link is invalid or has expired. Please try again.
        </p>
      )}
      <AuthForm next={next} />
    </AuthShell>
  );
}
