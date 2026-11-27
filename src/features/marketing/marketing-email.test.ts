import { describe, expect, it, vi } from "vitest";

vi.mock("@/config/site", () => ({
  siteConfig: { name: "Switchblade", url: "https://shop.example" },
}));

const { marketingEmail, offerLabel, personalize } =
  await import("./marketing-email");

const content = {
  subject: "{{first_name}}, the sale is on",
  previewText: "Up to 40% off",
  heading: "Hi {{ first_name }}",
  body: "First <paragraph>.\n\nSecond line one\nline two",
  imageUrl: "/banner.jpg",
  button: { label: "Shop the sale", url: "/products" },
  offer: { code: "DIWALI20", label: "20% off" },
};

describe("marketingEmail", () => {
  it("personalises, escapes and links everything", () => {
    const { subject, html, text } = marketingEmail(
      content,
      { firstName: "Asha" },
      "https://shop.example/unsubscribe?c=1&t=x",
    );
    expect(subject).toBe("Asha, the sale is on");
    expect(html).toContain("Hi Asha");
    expect(html).toContain("First &lt;paragraph&gt;.");
    expect(html).toContain("line one<br />line two");
    expect(html).toContain("DIWALI20");
    expect(html).toContain('href="https://shop.example/products"');
    expect(html).toContain('src="https://shop.example/banner.jpg"');
    expect(html).toContain("unsubscribe?c=1&amp;t=x");
    expect(text).toContain("20% off: use code DIWALI20 at checkout");
    expect(text).toContain("Unsubscribe: https://shop.example/unsubscribe");
  });

  it("drops a button that isn't a web link", () => {
    const { html } = marketingEmail(
      { ...content, button: { label: "x", url: "javascript:alert(1)" } },
      { firstName: null },
      "#",
    );
    expect(html).not.toContain("javascript:");
  });
});

describe("service messages", () => {
  it("have no unsubscribe link", () => {
    const { html, text } = marketingEmail(content, { firstName: "Asha" }, null);
    expect(html).not.toContain("Unsubscribe");
    expect(html).toContain("about your Switchblade account");
    expect(text).not.toContain("Unsubscribe");
  });
});

describe("helpers", () => {
  it("falls back to “there” without a name", () => {
    expect(personalize("Hi {{first_name}}", null)).toBe("Hi there");
  });

  it("describes a promotion's discount", () => {
    expect(offerLabel({ type: "percentage", value: 20 })).toBe("20% off");
    expect(offerLabel({ type: "fixed", value: 50000, currency: "INR" })).toBe(
      "₹500 off",
    );
    expect(offerLabel({ type: "fixed", value: 0 })).toBeNull();
  });
});
