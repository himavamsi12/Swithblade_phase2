/*
 * Who a marketing email goes to. Pure functions, so the rules are easy to
 * test; `repository.ts` loads the customers and orders they work on.
 */

export type AudienceType = "all" | "groups" | "customers" | "orders";

export type OrderFilter = {
  /** Only orders placed on or after this date count. */
  placedAfter?: string | null;
  /** Only orders placed before this date count. */
  placedBefore?: string | null;
  /** At least this many counted orders (default 1). */
  minOrders?: number | null;
  /** At least this much spent across counted orders, in paise. */
  minSpend?: number | null;
  /** Counted orders must include one of these product handles. */
  productHandles?: string[] | null;
  /** Their latest order (of any date) was before this: lapsed customers. */
  noOrdersSince?: string | null;
};

export type AudienceRule = {
  type: AudienceType;
  groupIds?: number[];
  customerIds?: number[];
  orders?: OrderFilter;
};

/** A subscribed customer with an email address. */
export type Subscriber = {
  id: number;
  email: string;
  firstName: string | null;
  /** Full name for staff, if known. */
  name?: string | null;
  groupIds: number[];
};

/** A paid order, already matched to a customer. */
export type PaidOrder = {
  customerId: number;
  amount: number;
  createdAt: string;
  productHandles: string[];
};

const time = (date: string | null | undefined) =>
  date ? new Date(date).getTime() : null;

/** Customers whose paid orders pass every set part of the filter. */
export function customersMatchingOrders(
  orders: PaidOrder[],
  filter: OrderFilter,
): Set<number> {
  const after = time(filter.placedAfter);
  const before = time(filter.placedBefore);
  const lapsedBefore = time(filter.noOrdersSince);
  const handles = new Set(filter.productHandles ?? []);
  const minOrders = Math.max(filter.minOrders ?? 1, 1);
  const minSpend = filter.minSpend ?? 0;

  const byCustomer = new Map<
    number,
    { count: number; spend: number; latest: number }
  >();
  for (const order of orders) {
    const at = new Date(order.createdAt).getTime();
    const stats = byCustomer.get(order.customerId) ?? {
      count: 0,
      spend: 0,
      latest: 0,
    };
    stats.latest = Math.max(stats.latest, at);
    const counted =
      (after === null || at >= after) &&
      (before === null || at < before) &&
      (handles.size === 0 || order.productHandles.some((h) => handles.has(h)));
    if (counted) {
      stats.count += 1;
      stats.spend += order.amount;
    }
    byCustomer.set(order.customerId, stats);
  }

  const matched = new Set<number>();
  for (const [id, stats] of byCustomer) {
    if (stats.count < minOrders || stats.spend < minSpend) continue;
    if (lapsedBefore !== null && stats.latest >= lapsedBefore) continue;
    matched.add(id);
  }
  return matched;
}

/**
 * The subscribers a rule picks, one per email address, in a stable order
 * (by customer id) so an interrupted send resumes where it stopped.
 */
export function selectRecipients(
  subscribers: Subscriber[],
  rule: AudienceRule,
  orders: PaidOrder[] = [],
): Subscriber[] {
  let picked: Subscriber[];
  switch (rule.type) {
    case "all":
      picked = subscribers;
      break;
    case "groups": {
      const groups = new Set(rule.groupIds ?? []);
      picked = subscribers.filter((s) => s.groupIds.some((g) => groups.has(g)));
      break;
    }
    case "customers": {
      const ids = new Set(rule.customerIds ?? []);
      picked = subscribers.filter((s) => ids.has(s.id));
      break;
    }
    case "orders": {
      const ids = customersMatchingOrders(orders, rule.orders ?? {});
      picked = subscribers.filter((s) => ids.has(s.id));
      break;
    }
  }
  const seen = new Set<string>();
  return [...picked]
    .sort((a, b) => a.id - b.id)
    .filter((s) => {
      const email = s.email.trim().toLowerCase();
      if (!email || seen.has(email)) return false;
      seen.add(email);
      return true;
    });
}

/** Each customer's paid orders and spend (paise), for the review list. */
export function orderTotals(
  orders: PaidOrder[],
): Map<number, { orders: number; spend: number }> {
  const totals = new Map<number, { orders: number; spend: number }>();
  for (const order of orders) {
    const t = totals.get(order.customerId) ?? { orders: 0, spend: 0 };
    t.orders += 1;
    t.spend += order.amount;
    totals.set(order.customerId, t);
  }
  return totals;
}
