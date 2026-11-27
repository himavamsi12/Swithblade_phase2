import { describe, expect, it } from "vitest";
import {
  customersMatchingOrders,
  orderTotals,
  selectRecipients,
  type PaidOrder,
  type Subscriber,
} from "./audience";

/* Who a marketing email goes to. */

const person = (id: number, email: string, groupIds: number[] = []) =>
  ({ id, email, firstName: null, groupIds }) satisfies Subscriber;

const order = (
  customerId: number,
  createdAt: string,
  amount = 100_000,
  productHandles: string[] = ["tee"],
): PaidOrder => ({ customerId, createdAt, amount, productHandles });

const orders = [
  order(1, "2026-01-10", 200_000, ["blazer"]),
  order(1, "2026-10-01", 50_000),
  order(2, "2026-03-05", 300_000, ["blazer", "tee"]),
  order(3, "2026-11-01", 40_000),
];

describe("customersMatchingOrders", () => {
  it("counts anyone with a paid order when no filter is set", () => {
    expect(customersMatchingOrders(orders, {})).toEqual(new Set([1, 2, 3]));
  });

  it("only counts orders in the date window", () => {
    expect(
      customersMatchingOrders(orders, {
        placedAfter: "2026-03-01",
        placedBefore: "2026-10-01",
      }),
    ).toEqual(new Set([2]));
  });

  it("needs the minimum orders and spend across counted orders", () => {
    expect(customersMatchingOrders(orders, { minOrders: 2 })).toEqual(
      new Set([1]),
    );
    expect(customersMatchingOrders(orders, { minSpend: 250_000 })).toEqual(
      new Set([1, 2]),
    );
  });

  it("matches buyers of any listed product", () => {
    expect(
      customersMatchingOrders(orders, { productHandles: ["blazer"] }),
    ).toEqual(new Set([1, 2]));
  });

  it("finds lapsed customers by their latest order of any date", () => {
    expect(
      customersMatchingOrders(orders, { noOrdersSince: "2026-06-01" }),
    ).toEqual(new Set([2]));
  });
});

describe("selectRecipients", () => {
  const subscribers = [
    person(3, "c@example.com", [9]),
    person(1, "a@example.com", [7]),
    person(2, "b@example.com"),
    person(4, "A@example.com "),
  ];

  it("sends once per address, in customer order", () => {
    expect(
      selectRecipients(subscribers, { type: "all" }).map((s) => s.id),
    ).toEqual([1, 2, 3]);
  });

  it("filters by group, picked customers and orders", () => {
    expect(
      selectRecipients(subscribers, { type: "groups", groupIds: [9] }).map(
        (s) => s.id,
      ),
    ).toEqual([3]);
    expect(
      selectRecipients(subscribers, {
        type: "customers",
        customerIds: [2, 99],
      }).map((s) => s.id),
    ).toEqual([2]);
    expect(
      selectRecipients(
        subscribers,
        { type: "orders", orders: { minOrders: 2 } },
        orders,
      ).map((s) => s.id),
    ).toEqual([1]);
  });

  it("never picks someone who isn't subscribed", () => {
    // Customer 5 ordered but isn't in the subscriber list.
    expect(
      selectRecipients(subscribers, { type: "orders" }, [
        order(5, "2026-01-01"),
      ]),
    ).toEqual([]);
  });
});

describe("orderTotals", () => {
  it("adds up each customer's paid orders", () => {
    const totals = orderTotals(orders);
    expect(totals.get(1)).toEqual({ orders: 2, spend: 250_000 });
    expect(totals.get(2)).toEqual({ orders: 1, spend: 300_000 });
  });

  it("finds 2+ purchases and ₹10,000+ spenders together", () => {
    // The client's examples: minSpend is ₹10,000 in paise.
    expect(
      customersMatchingOrders([...orders, order(2, "2026-04-01", 800_000)], {
        minOrders: 2,
        minSpend: 1_000_000,
      }),
    ).toEqual(new Set([2]));
  });
});
