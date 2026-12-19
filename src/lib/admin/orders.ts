import {
  getOrderDisplayStatus,
  type OrderInfo,
  type UnmatchedOrderLine,
} from "../inventory";
import { amazonOrderLabel } from "../amazon-orders";

export const orderEvents = [
  "shopify_order_created",
  "shopify_order_updated",
  "shopify_order_cancelled",
  "shopify_order_reconciled",
  "etsy_order_created",
  "etsy_order_updated",
  "etsy_order_reconciled",
];

// Only retain the fields the list uses. The sales reducer deliberately keeps
// quantities, not address records or the Shopify fulfillment state.
export interface SourceOrder {
  id: string;
  updated: number;
  number: string;
  customer: string;
  country: string;
  status?: string;
  paid?: boolean;
  fulfillment?: string;
  transactions?: UnmatchedOrderLine[];
}
export function sourceOrder(type: string, raw: any): SourceOrder | undefined {
  if (!raw) return;
  if (type.startsWith("etsy_")) {
    if (!raw.receipt_id) return;
    return {
      id: "etsy:" + raw.receipt_id,
      updated: (raw.updated_timestamp || raw.create_timestamp) * 1000 || 0,
      number: String(raw.receipt_id),
      customer: raw.name || "",
      country: raw.country_iso || "",
      status: raw.status,
      paid: raw.is_paid,
      transactions: raw.transactions?.map((tx: any) => ({
        source: "etsy",
        lineId: String(tx.transaction_id),
        sku: tx.sku || "",
        title: tx.title || "",
        quantity: Number(tx.quantity) || 0,
        reason: "Unknown SKU",
      })),
      fulfillment:
        raw.is_shipped === true
          ? "shipped"
          : raw.is_shipped === false
            ? "unshipped"
            : undefined,
    };
  }
  if (!raw.id) return;
  const customer = raw.customer;
  return {
    id: "shopify:" + raw.id,
    updated: Date.parse(raw.updated_at || raw.created_at) || 0,
    number: String(raw.name || raw.order_number || raw.id),
    customer:
      [customer?.first_name, customer?.last_name].filter(Boolean).join(" ") ||
      raw.shipping_address?.name ||
      "",
    country:
      raw.shipping_address?.country || raw.shipping_address?.country_code || "",
    status:
      type === "shopify_order_cancelled" || raw.cancelled_at
        ? "canceled"
        : raw.financial_status,
    paid: raw.financial_status ? raw.financial_status === "paid" : undefined,
    fulfillment:
      raw.fulfillment_status === null ? "unfulfilled" : raw.fulfillment_status,
  };
}

export function paymentOrder(data: any): OrderInfo | undefined {
  const id = data.order_response?.id;
  const payment = data.payment;
  const captured = payment?.purchase_units?.[0]?.payments?.captures?.[0];
  if (!id || !captured?.create_time) return;
  return {
    id: String(id),
    date: new Date(captured.create_time),
    items: [],
    email: payment.payment_source?.paypal?.email_address,
    product: data.order_request?.cart?.[0]?.product,
  };
}

const regions = new Intl.DisplayNames(["en-GB"], { type: "region" });
export const queues = {
  all: "All orders",
  pack: "To pack",
  matching: "Needs matching",
  completed: "Completed",
};
export type Queue = keyof typeof queues;
export const channels = [
  "Shopify",
  "Etsy",
  "Amazon",
  "PayPal",
  "Local",
] as const;
export function orderRow(
  order: OrderInfo,
  source?: SourceOrder,
  payment?: OrderInfo,
  exceptions: string[] = [],
) {
  const { id } = order;
  const amazon = !!order.amazonFacts || id.startsWith("amazon:");
  const channel: (typeof channels)[number] = amazon
    ? "Amazon"
    : order.shopifyFacts || id.startsWith("shopify:")
      ? "Shopify"
      : order.etsyFacts || id.startsWith("etsy:")
        ? "Etsy"
        : payment
          ? "PayPal"
          : "Local";
  const number =
    source?.number ||
    (["Shopify", "Etsy", "Amazon"].includes(channel)
      ? id.slice(id.indexOf(":") + 1)
      : id);
  const email = order.email || payment?.email || "";
  const customer = source?.customer || email;
  const country = source?.country || "";
  const product = order.product || payment?.product || "";
  const updated =
    order.shopifyFacts?.reconciledTimestamp ||
    order.etsyFacts?.reconciledTimestamp ||
    order.amazonFacts?.reconciledTimestamp ||
    0;
  const placed = +(order.eventDate || payment?.date || order.date);
  const changed = Math.max(source?.updated || 0, updated);
  // Etsy uses separate exception messages. Shopify can also repeat a
  // structured unmatched line there. Count the source line only once.
  const missing = [...(order.unmatchedLines || [])];
  const issues = exceptions.filter((message) => {
    const tx = source?.transactions?.find((line) =>
      message.endsWith("(Transaction: " + line.lineId + ")"),
    );
    if (tx && !missing.some((line) => line.lineId === tx.lineId))
      missing.push(tx);
    return (
      !tx &&
      !missing.some((line) =>
        message.endsWith("(Line Item: " + line.lineId + ")"),
      )
    );
  });
  const units =
    order.items.reduce((sum, line) => sum + line.qty, 0) +
    missing.reduce(
      (sum, line) =>
        sum +
        (order.shopifyFacts?.lines[line.lineId] ||
        order.etsyFacts?.lines[line.lineId]
          ? 0
          : line.quantity),
      0,
    );
  const matching =
    missing.length > 0 ||
    issues.some((issue) =>
      /unknown sku|missing historical binding/i.test(issue),
    );
  const status = order.status || source?.status || "";
  const paid = order.isPaid ?? source?.paid;
  const facts = order.shopifyFacts?.lines;
  const refund = facts && Object.values(facts).some((f) => f.refunded > 0);
  const display = getOrderDisplayStatus({ status, isPaid: paid });
  const canceled = display === "canceled";
  const refunded = display === "refunded" || (!!refund && !units);
  const partial = display === "partial_refund" || (!!refund && !refunded);
  const completed =
    !canceled &&
    !refunded &&
    (/^(completed|shipped)$/i.test(status) ||
      ["shipped", "fulfilled"].includes(source?.fulfillment || ""));
  const pending =
    display === "unpaid" ||
    /^(pending|authorized|voided|partially_paid)$/i.test(status);
  const open = amazon
    ? status === "UNSHIPPED"
    : (paid === true || /^paid$/i.test(status)) &&
      (source?.fulfillment === "unfulfilled" ||
        source?.fulfillment === "unshipped");
  const ready =
    !!open &&
    !pending &&
    !matching &&
    !exceptions.length &&
    !partial &&
    !completed &&
    !canceled &&
    !refunded &&
    !order.buyerRequestedCancel &&
    units > 0;
  const label = canceled
    ? "Canceled"
    : refunded
      ? "Refunded"
      : partial
        ? "Partial refund"
        : amazon
          ? amazonOrderLabel(order) || status || "Check Amazon"
          : pending
            ? "Unpaid"
            : completed
              ? "Completed"
              : source?.fulfillment === "partial"
                ? "Part fulfilled"
                : ready
                  ? "Ready"
                  : paid
                    ? "Paid"
                    : status || (payment ? "Payment recorded" : "Recorded");
  const seller = amazon
    ? "https://sellercentral.amazon.co.uk/orders-v3/order/" +
      encodeURIComponent(id.replace(/^amazon:/, ""))
    : "";
  const search = [
    id,
    number,
    customer,
    email,
    channel,
    product,
    ...issues,
    ...missing.map((line) => line.sku),
  ]
    .join(" ")
    .toLowerCase();
  return {
    id,
    number,
    channel,
    customer,
    email,
    product,
    country: /^[A-Za-z]{2}$/.test(country)
      ? regions.of(country.toUpperCase())
      : country,
    placed,
    changed,
    missing,
    units,
    matching,
    completed,
    ready,
    label,
    seller,
    search,
    exceptions: issues,
    order,
  };
}
export type OrderRow = ReturnType<typeof orderRow>;
export function orderRows(
  orders: Record<string, OrderInfo>,
  sources: Map<string, SourceOrder>,
  payments: Map<string, OrderInfo>,
  shopify: Record<string, string[]> = {},
  etsy: Record<string, string[]> = {},
) {
  const rows = Object.values(orders).map((order) =>
    orderRow(order, sources.get(order.id), payments.get(order.id), [
      ...(shopify[order.id] || []),
      ...(etsy[order.id] || []),
    ]),
  );
  for (const [id, payment] of payments)
    if (!orders[id]) rows.push(orderRow(payment, undefined, payment));
  return rows.sort((a, b) => b.placed - a.placed || a.id.localeCompare(b.id));
}
export function filterOrders(
  rows: OrderRow[],
  channel: string,
  search: string,
) {
  const term = search.trim().toLowerCase().replace(/^#/, "");
  const all = rows.filter(
    (row) => (!channel || row.channel === channel) && row.search.includes(term),
  );
  return {
    all,
    pack: all.filter((r) => r.ready),
    matching: all.filter((r) => r.matching),
    completed: all.filter((r) => r.completed),
  };
}
