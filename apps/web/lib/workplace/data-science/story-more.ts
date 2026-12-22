import { BRIGHTCART } from "../worlds/brightcart";
import { allLines, colIndex, tableOf } from "../office/data";
import type { InvestigationDraft, InvestigationTemplate } from "../investigate/types";
import { round } from "./numbers";

/**
 * More Findings Desk tickets for the Data Scientist: the questions a stakeholder really brings to a data scientist (are customers coming back, who spends
 * more, where do returns come from, what share of revenue is new customers). Every answer is worked out from the user's own warehouse.
 */

const { cast } = BRIGHTCART;
const STORY = ["data-storytelling"];
const sum = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);
const draft = (d: Omit<InvestigationDraft, "mode" | "tables"> & { tables: InvestigationDraft["tables"] }): InvestigationDraft => ({ mode: "detective", ...d });

/** delivered revenue per order, with the order's customer and date */
function deliveredOrders(tables: Parameters<InvestigationTemplate["build"]>[1]) {
  const orders = tableOf(tables, "orders");
  const info = new Map(orders.rows.map((r) => [Number(r[colIndex(orders, "order_id")]), { customer: Number(r[colIndex(orders, "customer_id")]), date: String(r[colIndex(orders, "order_date")]) }]));
  const value = new Map<number, number>();
  const segment = new Map<number, string>();
  for (const l of allLines(tables)) {
    if (l.status !== "delivered") continue;
    value.set(l.orderId, (value.get(l.orderId) ?? 0) + l.quantity * l.unitPrice);
    segment.set(l.orderId, l.segment);
  }
  return [...value.entries()].map(([id, v]) => ({ id, value: v, segment: segment.get(id)!, ...info.get(id)! }));
}

export const DS_STORY_MORE: InvestigationTemplate[] = [
  {
    id: "ds-story-repeat-rate", difficulty: "easy", minLevel: "fresher", areas: STORY,
    build(_rng, tables) {
      const byCustomer = new Map<number, number>();
      for (const o of deliveredOrders(tables)) byCustomer.set(o.customer, (byCustomer.get(o.customer) ?? 0) + 1);
      const customers = byCustomer.size;
      const repeat = [...byCustomer.values()].filter((n) => n >= 2).length;
      if (customers < 10 || repeat === 0 || repeat === customers) return null;
      return draft({
        templateId: "ds-story-repeat-rate", difficulty: "easy", minLevel: "fresher", skillTags: ["Data storytelling", "SQL", "Retention"],
        title: "Are customers coming back?", requester: cast.marketing,
        scenario: "Hi, before I plan the loyalty programme I need one honest number: of the customers who have received at least one delivered order, how many have received two or more, and what share is that? Please count from the data, not from the dashboard.",
        tables,
        fields: [
          { key: "customers", label: "Customers with at least one delivered order", type: "number" },
          { key: "repeat", label: "Of them, customers with two or more delivered orders", type: "number" },
          { key: "rate", label: "Repeat-customer rate", help: "In percent, one decimal.", type: "number", unit: "%" },
        ],
        answers: { customers, repeat, rate: round((repeat / customers) * 100, 1) }, tolerance: { customers: 0, repeat: 0, rate: 0.1 },
      });
    },
  },
  {
    id: "ds-story-aov-segment", difficulty: "easy", minLevel: "fresher", areas: STORY,
    build(_rng, tables) {
      const groups = new Map<string, number[]>();
      for (const o of deliveredOrders(tables)) groups.set(o.segment, [...(groups.get(o.segment) ?? []), o.value]);
      const ranked = [...groups.entries()].filter(([, v]) => v.length >= 5).map(([name, v]) => ({ name, aov: sum(v) / v.length })).sort((a, b) => b.aov - a.aov);
      if (ranked.length < 2 || ranked[0].aov < ranked[1].aov * 1.03) return null;
      const lowest = ranked[ranked.length - 1];
      return draft({
        templateId: "ds-story-aov-segment", difficulty: "easy", minLevel: "fresher", skillTags: ["Data storytelling", "SQL", "Segmentation"],
        title: "Which customer segment spends the most per order?", requester: cast.sales,
        scenario: "Hello, we are deciding which customer segment gets the first-order concierge service. Using delivered orders only, tell me which segment has the highest average order value, what that value is, and how far above the lowest segment it sits.",
        tables,
        fields: [
          { key: "segment", label: "Segment with the highest average order value", type: "choice", options: ranked.map((r) => r.name).sort() },
          { key: "aov", label: "Its average order value", type: "number", unit: "₹" },
          { key: "gap", label: "How much higher that is than the lowest segment's average", help: "In percent, one decimal.", type: "number", unit: "%" },
        ],
        answers: { segment: ranked[0].name, aov: round(ranked[0].aov, 2), gap: round((ranked[0].aov / lowest.aov - 1) * 100, 1) }, tolerance: { aov: 1, gap: 0.1 },
      });
    },
  },
  {
    id: "ds-story-channel-returns", difficulty: "medium", minLevel: "junior", areas: STORY,
    build(_rng, tables) {
      const orders = tableOf(tables, "orders");
      const tally = new Map<string, { returned: number; settled: number }>();
      for (const r of orders.rows) {
        const status = String(r[colIndex(orders, "status")]);
        if (status !== "delivered" && status !== "returned") continue;
        const channel = String(r[colIndex(orders, "channel")]);
        const t = tally.get(channel) ?? { returned: 0, settled: 0 };
        tally.set(channel, { returned: t.returned + (status === "returned" ? 1 : 0), settled: t.settled + 1 });
      }
      const all = [...tally.values()];
      const overall = sum(all.map((t) => t.returned)) / sum(all.map((t) => t.settled));
      const ranked = [...tally.entries()].map(([channel, t]) => ({ channel, rate: t.returned / t.settled, excess: t.returned - overall * t.settled })).sort((a, b) => b.rate - a.rate);
      if (ranked.length < 2 || ranked[0].rate < ranked[1].rate * 1.08 || ranked[0].excess < 2) return null;
      return draft({
        templateId: "ds-story-channel-returns", difficulty: "medium", minLevel: "junior", skillTags: ["Data storytelling", "SQL", "Rates", "Root cause"],
        title: "Which channel has a returns problem, and how big is it?", requester: cast.finance,
        scenario: "Hi, finance wants to know whether one sales channel returns more than the business as a whole. Among orders that were either delivered or returned, find the channel with the highest return rate, and how many more returns it produced than it would have if it returned at the overall rate. A rate is only fair on orders that were settled, not ones still shipping or cancelled.",
        tables,
        fields: [
          { key: "channel", label: "Channel with the highest return rate", type: "choice", options: ranked.map((r) => r.channel).sort() },
          { key: "rate", label: "Its return rate", help: "Returned orders as a percent of delivered plus returned. One decimal.", type: "number", unit: "%" },
          { key: "excess", label: "Returns beyond what the overall rate would give that channel", help: "Round to the nearest whole order.", type: "number" },
        ],
        answers: { channel: ranked[0].channel, rate: round(ranked[0].rate * 100, 1), excess: Math.round(ranked[0].excess) }, tolerance: { rate: 0.1, excess: 1 },
      });
    },
  },
  {
    id: "ds-story-first-orders", difficulty: "medium", minLevel: "junior", areas: STORY,
    build(_rng, tables) {
      const delivered = deliveredOrders(tables).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
      const seen = new Set<number>();
      let first = 0;
      let later = 0;
      for (const o of delivered) {
        if (seen.has(o.customer)) later += o.value;
        else first += o.value;
        seen.add(o.customer);
      }
      const total = first + later;
      if (total === 0 || Math.abs(first - later) / total < 0.1) return null;
      return draft({
        templateId: "ds-story-first-orders", difficulty: "medium", minLevel: "junior", skillTags: ["Data storytelling", "SQL", "Cohorts", "Retention"],
        title: "How much of our revenue is customers' first order?", requester: cast.marketing,
        scenario: "Hello, our growth plan assumes most revenue comes from new customers. Using delivered orders, split revenue into each customer's FIRST delivered order and all their later ones (by order date; the lower order_id comes first on the same day). Tell me the first-order share, and which side is bigger.",
        tables,
        fields: [
          { key: "first", label: "Delivered revenue from customers' first delivered orders", type: "number", unit: "₹" },
          { key: "share", label: "That as a share of all delivered revenue", help: "In percent, one decimal.", type: "number", unit: "%" },
          { key: "bigger", label: "Which brings in more revenue?", type: "choice", options: ["First orders", "Repeat orders"] },
        ],
        answers: { first: round(first, 2), share: round((first / total) * 100, 1), bigger: first > later ? "First orders" : "Repeat orders" }, tolerance: { first: 1, share: 0.1 },
      });
    },
  },
];
