import { describe, expect, it } from "vitest";
import { signUnsubscribe, verifyUnsubscribe } from "./unsubscribe-token";

/* Unsubscribe links can't be forged for another customer. */

const secret = "s".repeat(32);

describe("unsubscribe links", () => {
  it("accepts its own signature", () => {
    expect(verifyUnsubscribe("42", signUnsubscribe(42, secret), secret)).toBe(
      42,
    );
  });

  it("rejects another customer's, a wrong secret, or junk", () => {
    const token = signUnsubscribe(42, secret);
    expect(verifyUnsubscribe("43", token, secret)).toBeNull();
    expect(verifyUnsubscribe("42", token, "x".repeat(32))).toBeNull();
    expect(verifyUnsubscribe("42", "nope", secret)).toBeNull();
    expect(verifyUnsubscribe("4a", token, secret)).toBeNull();
    expect(verifyUnsubscribe(null, token, secret)).toBeNull();
  });
});
