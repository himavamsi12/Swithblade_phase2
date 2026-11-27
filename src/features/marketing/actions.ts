"use server";

import { revalidatePath } from "next/cache";
import {
  getPayloadClient,
  getSignedInCustomer,
} from "@/features/account/customer";
import type { FormState } from "@/features/account/schema";
import { setMarketingSubscription, verifyUnsubscribeLink } from "./repository";

const FAILED: FormState = {
  status: "error",
  message: "Couldn't save. Please try again.",
};

/** The account page's "Email me offers and news" checkbox. */
export async function updateMarketingPreference(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await getSignedInCustomer();
  if (!session) {
    return {
      status: "error",
      message: "Your session has ended. Please sign in again.",
    };
  }
  const subscribed = formData.get("subscribed") === "on";
  try {
    await setMarketingSubscription(
      await getPayloadClient(),
      session.customer.id,
      subscribed,
      "account",
    );
  } catch {
    return FAILED;
  }
  revalidatePath("/account");
  return {
    status: "success",
    message: subscribed
      ? "You'll get our offers and news."
      : "You won't get marketing emails.",
  };
}

/** The "Unsubscribe" button on the page a marketing email links to. */
export async function confirmUnsubscribe(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const customerId = verifyUnsubscribeLink(
    formData.get("c")?.toString(),
    formData.get("t")?.toString(),
  );
  if (!customerId) {
    return { status: "error", message: "This link isn't valid." };
  }
  try {
    await setMarketingSubscription(
      await getPayloadClient(),
      customerId,
      false,
      "unsubscribe-link",
    );
  } catch {
    return FAILED;
  }
  return { status: "success" };
}
