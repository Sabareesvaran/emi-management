"use client";
/* Report definitions: each report turns (db, filters) into KPIs, a chart and a table.
   Columns carry a raw getter so the same definition drives screen, totals and CSV export. */
import type { ReactNode } from "react";
import type { DB, PaymentMethod } from "@/lib/types";
import { AGE_BUCKETS, accountViews, ageBucket, agentStats, areaStats, collectedIn, customerViews, expectedIn, paymentsIn, type AccountView, type AgentStats, type AreaStats, type CustomerView, type PaymentView } from "@/lib/selectors";
import { addDays, addMonths, eachDay, fmtDate, fmtDT, fmtShort, money, num, pct, sum, weekStart } from "@/lib/utils";
import { Badge } from "@/components/ui";
import { LinkText } from "@/components/common";
import { BarsChart, Donut, EXPECTED_COLOR, HBarsChart, LineTrend, SERIES } from "@/components/charts";

export type FilterKey = "date" | "area" | "agent" | "product" | "status" | "method";
export interface ReportFilters {
  from: string; to: string; label: string; areaId: string; agentId: string; productId: string; status: string; method: string;
}
export interface RCol<T> {
  key: string; label: string; get: (r: T) => string | number; fmt?: "money" | "num" | "pct" | "date" | "datetime";
  render?: (r: T) => ReactNode; align?: "right" | "center"; total?: "sum" | ((rows: T[]) => string | number);
}
export interface ReportOutput<T = unknown> {
  subtitle?: string; kpis: { label: string; value: string; sub?: string }[]; chartTitle: string; chart: ReactNode;
  columns: RCol<T>[]; rows: T[]; rowKey: (r: T) => string; extra?: ReactNode; note?: string;
}
export interface ReportDef {
  key: string; label: string; group: "Collections" | "Performance" | "Sales & Accounts" | "Risk";
  description: string; filters: FilterKey[]; build: (db: DB, f: ReportFilters) => ReportOutput<never>;
}

export function fmtVal(v: string | number, f?: RCol<unknown>["fmt"]) {
  if (f === "money") return money(Number(v));
  if (f === "num") return num(Number(v));
  if (f === "pct") return `${v}%`;
  if (f === "date") return v ? fmtDate(String(v)) : "—";
  if (f === "datetime") return fmtDT(String(v));
  return String(v ?? "");
}

const twoSeries = [{ key: "Expected", name: "Expected", color: EXPECTED_COLOR }, { key: "Collected", name: "Collected", color: SERIES[0] }];
const areaFilter = (db: DB, f: ReportFilters) => {
  const ids = db.areas.filter((a) => (!f.areaId || a.id === f.areaId) && (!f.agentId || a.agentId === f.agentId)).map((a) => a.id);
  return new Set(ids);
};
const payFilter = (db: DB, f: ReportFilters) => {
  const ids = f.areaId ? new Set([f.areaId]) : null;
  const collector = f.agentId ? db.agents.find((a) => a.id === f.agentId)?.userId : undefined;
  return paymentsIn(db, f.from, f.to, { areaIds: ids, collectorId: collector }).filter((p) => !f.method || p.method === (f.method as PaymentMethod));
};

/* ---------- period collection reports (daily / weekly / monthly) ---------- */
interface PeriodRow { key: string; label: string; from: string; to: string; expected: number; collected: number; receipts: number; office: number; field: number; cash: number; digital: number; eff: number }
/** Daily: the chosen day (every receipt of that day). Weekly: the chosen dates day by day. Monthly: the chosen dates week by week.
    Custom range: any dates, by day (up to a month), by week (up to 4 months) or by month. The page passes the exact from–to; nothing is stretched. */
function periodReport(db: DB, f: ReportFilters, unit: "day" | "week" | "month" | "custom"): ReportOutput<PeriodRow | PaymentView> {
  const areaIds = f.areaId || f.agentId ? areaFilter(db, f) : null;
  const paysIn = (from: string, to: string) => paymentsIn(db, from, to, { areaIds }).filter((x) => !f.method || x.method === f.method);

  if (unit === "day") {
    const d = f.from;
    const list = paysIn(d, d);
    const expected = expectedIn(db, d, d, { areaIds });
    const collected = sum(list, (p) => p.amount);
    // area comparison for the day (the busiest 15 when there are many areas)
    const byArea = db.areas.filter((a) => !areaIds || areaIds.has(a.id))
      .map((a) => ({ a: a.name, Expected: expectedIn(db, d, d, { areaId: a.id }), Collected: sum(list.filter((p) => p.areaId === a.id), (p) => p.amount) }))
      .filter((x) => x.Expected || x.Collected).sort((x, y) => y.Expected + y.Collected - (x.Expected + x.Collected)).slice(0, 15);
    return {
      subtitle: new Date(d).toLocaleDateString("en-IN", { weekday: "long", day: "2-digit", month: "short", year: "numeric" }),
      kpis: [
        { label: "Expected collection", value: money(expected) },
        { label: "Actual collection", value: money(collected), sub: `${pct(collected, expected)}% efficiency` },
        { label: "Receipts issued", value: num(list.length) },
        { label: "Office / Field", value: `${money(sum(list.filter((p) => p.mode === "Office"), (p) => p.amount))} / ${money(sum(list.filter((p) => p.mode === "Field"), (p) => p.amount))}` },
      ],
      chartTitle: "Area-wise – expected vs collected",
      chart: byArea.length ? <HBarsChart data={byArea} yKey="a" series={twoSeries} /> : <div className="py-10 text-center text-sm text-slate-400">Nothing due or collected on this day</div>,
      rows: list, rowKey: (r) => (r as PaymentView).id,
      columns: [
        { key: "receiptNo", label: "Receipt no.", get: (p) => (p as PaymentView).receiptNo, render: (p) => <LinkText href={`/receipts/view?id=${encodeURIComponent((p as PaymentView).id)}`}>{(p as PaymentView).receiptNo}</LinkText> },
        { key: "at", label: "Time", get: (p) => (p as PaymentView).at.slice(11, 16) },
        { key: "customer", label: "Customer", get: (p) => (p as PaymentView).customer.name },
        { key: "account", label: "EMI account", get: (p) => (p as PaymentView).accountId },
        { key: "area", label: "Area", get: (p) => (p as PaymentView).area.code },
        { key: "collector", label: "Collected by", get: (p) => (p as PaymentView).collector?.name || "" },
        { key: "mode", label: "Mode", get: (p) => (p as PaymentView).mode },
        { key: "method", label: "Method", get: (p) => (p as PaymentView).method },
        { key: "amount", label: "Amount", get: (p) => (p as PaymentView).amount, fmt: "money", align: "right", total: "sum" },
      ],
    };
  }

  // rows: weekly = each day · monthly = each week (clipped to the dates) · custom = by the length of the range
  const days = eachDay(f.from, f.to).length;
  const by: "day" | "week" | "month" = unit === "week" ? "day" : unit === "month" ? "week" : days <= 31 ? "day" : days <= 124 ? "week" : "month";
  const periods: { key: string; label: string; from: string; to: string }[] = [];
  if (by === "day") eachDay(f.from, f.to).forEach((d) => periods.push({ key: d, label: new Date(d).toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short" }), from: d, to: d }));
  if (by === "month") {
    let m = f.from.slice(0, 8) + "01";
    while (m <= f.to) {
      const e = addDays(addMonths(m, 1), -1);
      const from = m < f.from ? f.from : m, to = e < f.to ? e : f.to;
      periods.push({ key: from, label: new Date(m).toLocaleDateString("en-IN", { month: "short", year: "numeric" }), from, to });
      m = addMonths(m, 1);
    }
  }
  if (by === "week") {
    let w = weekStart(f.from);
    while (w <= f.to) {
      const e = addDays(w, 6);
      const from = w < f.from ? f.from : w, to = e < f.to ? e : f.to;
      periods.push({ key: from, label: `${fmtShort(from)} – ${fmtShort(to)}`, from, to });
      w = addDays(w, 7);
    }
  }
  const rows: PeriodRow[] = periods.map((p) => {
    const pays = paysIn(p.from, p.to);
    const expected = expectedIn(db, p.from, p.to, { areaIds });
    const collected = sum(pays, (x) => x.amount);
    return {
      ...p, expected, collected, receipts: pays.length, office: sum(pays.filter((x) => x.mode === "Office"), (x) => x.amount),
      field: sum(pays.filter((x) => x.mode === "Field"), (x) => x.amount), cash: sum(pays.filter((x) => x.method === "Cash"), (x) => x.amount),
      digital: sum(pays.filter((x) => x.method !== "Cash"), (x) => x.amount), eff: pct(collected, expected),
    };
  });
  const tE = sum(rows, (r) => r.expected), tC = sum(rows, (r) => r.collected);
  const chartData = rows.map((r) => ({ p: by === "day" ? (days <= 7 ? r.label.split(",")[0] : fmtShort(r.key)) : r.label, Expected: r.expected, Collected: r.collected }));
  const col = (k: keyof PeriodRow) => (r: PeriodRow | PaymentView) => (r as PeriodRow)[k] as number;
  return {
    subtitle: `${fmtDate(f.from)} – ${fmtDate(f.to)}`,
    kpis: [
      { label: "Expected collection", value: money(tE) }, { label: "Actual collection", value: money(tC), sub: `${pct(tC, tE)}% efficiency` },
      { label: "Receipts issued", value: num(sum(rows, (r) => r.receipts)) },
      { label: `Average per ${by}`, value: money(rows.length ? tC / rows.length : 0) },
    ],
    chartTitle: `${by === "day" ? "Day by day" : by === "week" ? "Week by week" : "Month by month"} – expected vs collected`,
    chart: by === "day" && rows.length > 31 ? <LineTrend data={chartData} xKey="p" series={twoSeries} height={280} /> : <BarsChart data={chartData} xKey="p" series={twoSeries} height={280} />,
    rows, rowKey: (r) => (r as PeriodRow).key,
    columns: [
      { key: "label", label: by === "day" ? "Day" : by === "week" ? "Week" : "Month", get: (r) => (r as PeriodRow).label },
      { key: "expected", label: "Expected", get: col("expected"), fmt: "money", align: "right", total: "sum" },
      { key: "collected", label: "Collected", get: col("collected"), fmt: "money", align: "right", total: "sum" },
      { key: "receipts", label: "Receipts", get: col("receipts"), fmt: "num", align: "right", total: "sum" },
      { key: "office", label: "Office", get: col("office"), fmt: "money", align: "right", total: "sum" },
      { key: "field", label: "Field", get: col("field"), fmt: "money", align: "right", total: "sum" },
      { key: "cash", label: "Cash", get: col("cash"), fmt: "money", align: "right", total: "sum" },
      { key: "digital", label: "UPI / Bank / Other", get: col("digital"), fmt: "money", align: "right", total: "sum" },
      { key: "eff", label: "Efficiency", get: col("eff"), fmt: "pct", align: "right", total: () => pct(tC, tE) },
    ],
  };
}

/* ---------- area / agent ---------- */
function areaRows(db: DB, f: ReportFilters) {
  const ids = areaFilter(db, f);
  return db.areas.filter((a) => ids.has(a.id) && (a.status === "Active" || db.customers.some((c) => c.areaId === a.id))).map((a) => areaStats(db, a.id, f.from, f.to));
}
function agentRows(db: DB, f: ReportFilters) {
  return db.agents.filter((a) => (!f.agentId || a.id === f.agentId) && (!f.areaId || db.areas.find((x) => x.id === f.areaId)?.agentId === a.id)).map((a) => agentStats(db, a.id, f.from, f.to));
}
const areaCols: RCol<AreaStats>[] = [
  { key: "area", label: "Area", get: (r) => r.area.name, render: (r) => <LinkText href={`/areas/view?id=${encodeURIComponent(r.area.id)}`}>{r.area.name}</LinkText> },
  { key: "agent", label: "Agent", get: (r) => r.agent?.name || "", render: (r) => r.agent?.name || "—" },
  { key: "customers", label: "Customers", get: (r) => r.customers, fmt: "num", align: "right", total: "sum" },
  { key: "activeAccounts", label: "Active EMI", get: (r) => r.activeAccounts, fmt: "num", align: "right", total: "sum" },
  { key: "expected", label: "Expected", get: (r) => r.expected, fmt: "money", align: "right", total: "sum" },
  { key: "collected", label: "Collected", get: (r) => r.collected, fmt: "money", align: "right", total: "sum" },
  { key: "efficiency", label: "Efficiency", get: (r) => r.efficiency, fmt: "pct", align: "right", total: (rows) => pct(sum(rows, (r) => r.collected), sum(rows, (r) => r.expected)) },
  { key: "outstanding", label: "Outstanding", get: (r) => r.outstanding, fmt: "money", align: "right", total: "sum" },
  { key: "overdueAccounts", label: "Overdue a/c", get: (r) => r.overdueAccounts, fmt: "num", align: "right", total: "sum" },
  { key: "overdueAmt", label: "Overdue amt", get: (r) => r.overdueAmt, fmt: "money", align: "right", total: "sum" },
];

/* ---------- report catalogue ---------- */
export const REPORTS: ReportDef[] = [
  { key: "daily", label: "Daily collection report", group: "Collections", description: "One day: expected vs collected and every receipt", filters: ["date", "area", "agent", "method"], build: (db, f) => periodReport(db, f, "day") as unknown as ReportOutput<never> },
  { key: "weekly", label: "Weekly collection report", group: "Collections", description: "Chosen dates (default this week), day by day", filters: ["date", "area", "agent", "method"], build: (db, f) => periodReport(db, f, "week") as unknown as ReportOutput<never> },
  { key: "monthly", label: "Monthly collection report", group: "Collections", description: "Chosen dates (default this month), week by week", filters: ["date", "area", "agent", "method"], build: (db, f) => periodReport(db, f, "month") as unknown as ReportOutput<never> },
  { key: "custom", label: "Custom range report", group: "Collections", description: "Any from – to dates you choose", filters: ["date", "area", "agent", "method"], build: (db, f) => periodReport(db, f, "custom") as unknown as ReportOutput<never> },
  {
    key: "area", label: "Area-wise collection report", group: "Collections", description: "Collections by area with expected vs actual", filters: ["date", "area", "agent"],
    build: (db, f) => {
      const rows = areaRows(db, f);
      const e = sum(rows, (r) => r.expected), c = sum(rows, (r) => r.collected);
      const best = [...rows].filter((r) => r.expected).sort((a, b) => b.efficiency - a.efficiency)[0];
      return {
        kpis: [{ label: "Areas", value: num(rows.length) }, { label: "Expected", value: money(e) }, { label: "Collected", value: money(c), sub: `${pct(c, e)}% efficiency` }, { label: "Best area", value: best?.area.code || "—", sub: best ? `${best.efficiency}% efficiency` : undefined }],
        chartTitle: "Area comparison – expected vs collected",
        chart: <HBarsChart data={rows.map((r) => ({ a: r.area.name.replace(/^Area /, ""), Expected: r.expected, Collected: r.collected }))} yKey="a" series={twoSeries} />,
        columns: areaCols, rows, rowKey: (r: AreaStats) => r.area.id,
      } as unknown as ReportOutput<never>;
    },
  },
  {
    key: "agent", label: "Agent-wise collection report", group: "Collections", description: "Collections by collection agent against target", filters: ["date", "agent", "area"],
    build: (db, f) => {
      const rows = agentRows(db, f);
      const t = sum(rows, (r) => r.target), c = sum(rows, (r) => r.collected);
      return {
        kpis: [{ label: "Agents", value: num(rows.length) }, { label: "Target", value: money(t) }, { label: "Collected by agents", value: money(c), sub: `${pct(c, t)}% of target` }, { label: "Receipts", value: num(sum(rows, (r) => r.receipts)) }],
        chartTitle: "Agent comparison – target vs collected",
        chart: <BarsChart data={rows.map((r) => ({ a: r.agent.name.split(" ")[0], Target: r.target, Collected: r.collected }))} xKey="a" series={[{ key: "Target", name: "Target", color: EXPECTED_COLOR }, { key: "Collected", name: "Collected", color: SERIES[0] }]} height={280} />,
        rows, rowKey: (r: AgentStats) => r.agent.id,
        columns: [
          { key: "agent", label: "Agent", get: (r: AgentStats) => r.agent.name, render: (r: AgentStats) => <LinkText href={`/agents/view?id=${encodeURIComponent(r.agent.id)}`}>{r.agent.name}</LinkText> },
          { key: "areas", label: "Areas", get: (r: AgentStats) => r.areas.map((a) => a.code).join(", ") || "—" },
          { key: "customers", label: "Customers", get: (r: AgentStats) => r.customers, fmt: "num", align: "right", total: "sum" },
          { key: "target", label: "Target", get: (r: AgentStats) => r.target, fmt: "money", align: "right", total: "sum" },
          { key: "collected", label: "Collected (own)", get: (r: AgentStats) => r.collected, fmt: "money", align: "right", total: "sum" },
          { key: "collectedInAreas", label: "Collected in areas (all)", get: (r: AgentStats) => r.collectedInAreas, fmt: "money", align: "right", total: "sum" },
          { key: "efficiency", label: "Efficiency", get: (r: AgentStats) => r.efficiency, fmt: "pct", align: "right", total: () => pct(c, t) },
          { key: "receipts", label: "Receipts", get: (r: AgentStats) => r.receipts, fmt: "num", align: "right", total: "sum" },
          { key: "outstanding", label: "Outstanding", get: (r: AgentStats) => r.outstanding, fmt: "money", align: "right", total: "sum" },
        ],
      } as unknown as ReportOutput<never>;
    },
  },
  {
    key: "product", label: "Product-wise sales report", group: "Sales & Accounts", description: "EMI sales by product in the period", filters: ["date", "product", "area"],
    build: (db, f) => {
      const accs = accountViews(db).filter((a) => a.createdAt.slice(0, 10) >= f.from && a.createdAt.slice(0, 10) <= f.to && (!f.productId || a.productId === f.productId) && (!f.areaId || a.customer.areaId === f.areaId));
      const rows = db.products.map((p) => {
        const list = accs.filter((a) => a.productId === p.id);
        return { id: p.id, name: p.name, code: p.code, category: p.category, units: list.length, sales: sum(list, (a) => a.price), down: sum(list, (a) => a.down), financed: sum(list, (a) => a.principal), interest: sum(list, (a) => a.interest), margin: sum(list, (a) => a.price - p.purchasePrice), outstanding: sum(list, (a) => a.outstanding) };
      }).filter((r) => r.units > 0);
      type R = (typeof rows)[number];
      const cats = Object.entries(rows.reduce<Record<string, number>>((m, r) => ({ ...m, [r.category]: (m[r.category] || 0) + r.sales }), {})).map(([name, value]) => ({ name, value }));
      return {
        note: rows.length ? undefined : "No EMI sales in the selected period – try 'Last 30 days' or a custom range.",
        kpis: [{ label: "Units sold", value: num(sum(rows, (r) => r.units)) }, { label: "Sales value", value: money(sum(rows, (r) => r.sales)) }, { label: "Financed", value: money(sum(rows, (r) => r.financed)) }, { label: "Interest income (scheduled)", value: money(sum(rows, (r) => r.interest)) }],
        chartTitle: "Sales value by product category",
        chart: cats.length ? <Donut data={cats.slice(0, 7)} height={200} centerLabel="sales" /> : <div className="py-10 text-center text-sm text-slate-400">No data</div>,
        rows, rowKey: (r: R) => r.id,
        columns: [
          { key: "name", label: "Product", get: (r: R) => r.name }, { key: "code", label: "Code", get: (r: R) => r.code }, { key: "category", label: "Category", get: (r: R) => r.category },
          { key: "units", label: "Units", get: (r: R) => r.units, fmt: "num", align: "right", total: "sum" },
          { key: "sales", label: "Sales value", get: (r: R) => r.sales, fmt: "money", align: "right", total: "sum" },
          { key: "down", label: "Down payments", get: (r: R) => r.down, fmt: "money", align: "right", total: "sum" },
          { key: "financed", label: "Financed", get: (r: R) => r.financed, fmt: "money", align: "right", total: "sum" },
          { key: "interest", label: "Interest", get: (r: R) => r.interest, fmt: "money", align: "right", total: "sum" },
          { key: "margin", label: "Gross margin", get: (r: R) => r.margin, fmt: "money", align: "right", total: "sum" },
          { key: "outstanding", label: "Outstanding", get: (r: R) => r.outstanding, fmt: "money", align: "right", total: "sum" },
        ],
      } as unknown as ReportOutput<never>;
    },
  },
  {
    key: "outstanding", label: "Customer-wise outstanding report", group: "Risk", description: "Outstanding balance per customer", filters: ["area", "agent"],
    build: (db, f) => {
      const ids = areaFilter(db, f);
      const rows = customerViews(db).filter((c) => c.outstanding > 0 && ids.has(c.areaId));
      const byArea = db.areas.map((a) => ({ a: a.name.replace(/^Area /, ""), Outstanding: sum(rows.filter((c) => c.areaId === a.id), (c) => c.outstanding), Overdue: sum(rows.filter((c) => c.areaId === a.id), (c) => c.overdueAmt) })).filter((x) => x.Outstanding > 0);
      return {
        kpis: [{ label: "Customers with balance", value: num(rows.length) }, { label: "Total outstanding", value: money(sum(rows, (c) => c.outstanding)) }, { label: "Overdue portion", value: money(sum(rows, (c) => c.overdueAmt)) }, { label: "Avg. per customer", value: money(rows.length ? sum(rows, (c) => c.outstanding) / rows.length : 0) }],
        chartTitle: "Outstanding and overdue by area (subtotals)",
        chart: <HBarsChart data={byArea} yKey="a" series={[{ key: "Outstanding", name: "Outstanding", color: SERIES[0] }, { key: "Overdue", name: "Overdue", color: SERIES[1] }]} />,
        rows, rowKey: (c: CustomerView) => c.id,
        columns: [
          { key: "name", label: "Customer", get: (c: CustomerView) => c.name, render: (c: CustomerView) => <LinkText href={`/customers/view?id=${encodeURIComponent(c.id)}`}>{c.name}</LinkText> },
          { key: "mobile", label: "Mobile", get: (c: CustomerView) => c.mobile }, { key: "area", label: "Area", get: (c: CustomerView) => c.area.name },
          { key: "agent", label: "Agent", get: (c: CustomerView) => c.agent?.name || "" },
          { key: "accounts", label: "Active EMI", get: (c: CustomerView) => c.activeCount, fmt: "num", align: "right", total: "sum" },
          { key: "outstanding", label: "Outstanding", get: (c: CustomerView) => c.outstanding, fmt: "money", align: "right", total: "sum" },
          { key: "overdueAmt", label: "Overdue", get: (c: CustomerView) => c.overdueAmt, fmt: "money", align: "right", total: "sum" },
          { key: "daysOverdue", label: "Max days overdue", get: (c: CustomerView) => c.daysOverdue, fmt: "num", align: "right" },
        ],
      } as unknown as ReportOutput<never>;
    },
  },
  {
    key: "overdue", label: "Overdue accounts report", group: "Risk", description: "Overdue EMI accounts with ageing", filters: ["area", "agent", "product"],
    build: (db, f) => {
      const ids = areaFilter(db, f);
      const rows = accountViews(db).filter((a) => a.accStatus === "Overdue" && ids.has(a.customer.areaId) && (!f.productId || a.productId === f.productId));
      const buckets = AGE_BUCKETS.map((b) => ({ b, Accounts: rows.filter((a) => ageBucket(a.daysOverdue) === b).length, Amount: sum(rows.filter((a) => ageBucket(a.daysOverdue) === b), (a) => a.overdueAmt) }));
      return {
        kpis: [{ label: "Overdue accounts", value: num(rows.length) }, { label: "Overdue amount", value: money(sum(rows, (a) => a.overdueAmt)) }, { label: "60+ days", value: num(buckets[3].Accounts), sub: money(buckets[3].Amount) }, { label: "Outstanding at risk", value: money(sum(rows, (a) => a.outstanding)) }],
        chartTitle: "Overdue amount by ageing",
        chart: <BarsChart data={buckets} xKey="b" series={[{ key: "Amount", name: "Overdue amount", color: SERIES[7] }]} height={260} />,
        rows, rowKey: (a: AccountView) => a.id,
        columns: [
          { key: "id", label: "EMI account", get: (a: AccountView) => a.id, render: (a: AccountView) => <LinkText href={`/accounts/view?id=${encodeURIComponent(a.id)}`}>{a.id}</LinkText> },
          { key: "customer", label: "Customer", get: (a: AccountView) => a.customer.name }, { key: "mobile", label: "Mobile", get: (a: AccountView) => a.customer.mobile },
          { key: "area", label: "Area", get: (a: AccountView) => a.area.name }, { key: "agent", label: "Agent", get: (a: AccountView) => a.agent?.name || "" },
          { key: "emisPaid", label: "EMIs paid", get: (a: AccountView) => `${a.instDone}/${a.rows.length}`, align: "center" },
          { key: "missed", label: "Missed EMIs", get: (a: AccountView) => a.overdueRows.length, fmt: "num", align: "right", total: "sum" },
          { key: "due", label: "Oldest due", get: (a: AccountView) => a.overdueRows[0]?.due || "", fmt: "date" },
          { key: "days", label: "Days", get: (a: AccountView) => a.daysOverdue, fmt: "num", align: "right" },
          { key: "bucket", label: "Ageing", get: (a: AccountView) => ageBucket(a.daysOverdue) },
          { key: "overdueAmt", label: "Overdue", get: (a: AccountView) => a.overdueAmt, fmt: "money", align: "right", total: "sum" },
          { key: "outstanding", label: "Outstanding", get: (a: AccountView) => a.outstanding, fmt: "money", align: "right", total: "sum" },
        ],
      } as unknown as ReportOutput<never>;
    },
  },
  {
    key: "emi", label: "EMI account report", group: "Sales & Accounts", description: "All EMI accounts with payment progress", filters: ["area", "agent", "product", "status"],
    build: (db, f) => {
      const ids = areaFilter(db, f);
      const all = accountViews(db).filter((a) => ids.has(a.customer.areaId) && (!f.productId || a.productId === f.productId));
      const rows = all.filter((a) => !f.status || a.accStatus === f.status);
      const st = (["Active", "Overdue", "Completed", "Cancelled"] as const).map((s, i) => ({ name: s, value: all.filter((a) => a.accStatus === s).length, color: [SERIES[0], SERIES[7], SERIES[5], "#94a3b8"][i] })).filter((x) => x.value);
      return {
        kpis: [{ label: "Accounts", value: num(rows.length) }, { label: "Total payable", value: money(sum(rows, (a) => a.total)) }, { label: "Amount paid", value: money(sum(rows, (a) => a.paid)) }, { label: "Outstanding", value: money(sum(rows, (a) => a.outstanding)) }],
        chartTitle: "Accounts by status",
        chart: <Donut data={st} isMoney={false} height={200} centerLabel="accounts" />,
        rows, rowKey: (a: AccountView) => a.id,
        columns: [
          { key: "id", label: "EMI account", get: (a: AccountView) => a.id, render: (a: AccountView) => <LinkText href={`/accounts/view?id=${encodeURIComponent(a.id)}`}>{a.id}</LinkText> },
          { key: "customer", label: "Customer", get: (a: AccountView) => a.customer.name }, { key: "product", label: "Product", get: (a: AccountView) => a.product.code },
          { key: "plan", label: "Plan", get: (a: AccountView) => a.plan.name }, { key: "area", label: "Area", get: (a: AccountView) => a.area.code },
          { key: "total", label: "Total payable", get: (a: AccountView) => a.total, fmt: "money", align: "right", total: "sum" },
          { key: "paid", label: "Paid", get: (a: AccountView) => a.paid, fmt: "money", align: "right", total: "sum" },
          { key: "outstanding", label: "Outstanding", get: (a: AccountView) => a.outstanding, fmt: "money", align: "right", total: "sum" },
          { key: "inst", label: "Instalments", get: (a: AccountView) => `${a.instDone}/${a.n}` },
          { key: "next", label: "Next due", get: (a: AccountView) => a.nextDue?.due || "", fmt: "date" },
          { key: "status", label: "Status", get: (a: AccountView) => a.accStatus, render: (a: AccountView) => <Badge>{a.accStatus}</Badge> },
        ],
      } as unknown as ReportOutput<never>;
    },
  },
  {
    key: "transactions", label: "Payment transaction report", group: "Collections", description: "Every receipt in the period, with area subtotals", filters: ["date", "area", "agent", "method"],
    build: (db, f) => {
      const rows = payFilter(db, f);
      const methods = (["Cash", "UPI", "Bank Transfer", "Other"] as const).map((m, i) => ({ name: m, value: sum(rows.filter((p) => p.method === m), (p) => p.amount), color: SERIES[i] })).filter((x) => x.value);
      const subs = db.areas.map((a) => ({ a, list: rows.filter((p) => p.areaId === a.id) })).filter((x) => x.list.length);
      return {
        kpis: [{ label: "Transactions", value: num(rows.length) }, { label: "Amount received", value: money(sum(rows, (p) => p.amount)) }, { label: "Office", value: money(sum(rows.filter((p) => p.mode === "Office"), (p) => p.amount)) }, { label: "Field", value: money(sum(rows.filter((p) => p.mode === "Field"), (p) => p.amount)) }],
        chartTitle: "Amount by payment method",
        chart: methods.length ? <Donut data={methods} height={200} centerLabel="received" /> : <div className="py-10 text-center text-sm text-slate-400">No transactions</div>,
        rows, rowKey: (p: PaymentView) => p.id,
        extra: subs.length > 0 && (
          <div className="thin-scroll overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead><tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase text-slate-500"><th className="px-4 py-2">Area subtotal</th><th className="px-4 py-2 text-right">Receipts</th><th className="px-4 py-2 text-right">Office</th><th className="px-4 py-2 text-right">Field</th><th className="px-4 py-2 text-right">Amount</th></tr></thead>
              <tbody>{subs.map(({ a, list }) => (
                <tr key={a.id} className="border-b border-slate-100"><td className="px-4 py-2">{a.name}</td><td className="px-4 py-2 text-right">{list.length}</td><td className="px-4 py-2 text-right">{money(sum(list.filter((p) => p.mode === "Office"), (p) => p.amount))}</td><td className="px-4 py-2 text-right">{money(sum(list.filter((p) => p.mode === "Field"), (p) => p.amount))}</td><td className="px-4 py-2 text-right font-semibold">{money(sum(list, (p) => p.amount))}</td></tr>
              ))}</tbody>
              <tfoot><tr className="bg-slate-50 font-semibold"><td className="px-4 py-2">Grand total</td><td className="px-4 py-2 text-right">{rows.length}</td><td className="px-4 py-2 text-right">{money(sum(rows.filter((p) => p.mode === "Office"), (p) => p.amount))}</td><td className="px-4 py-2 text-right">{money(sum(rows.filter((p) => p.mode === "Field"), (p) => p.amount))}</td><td className="px-4 py-2 text-right">{money(sum(rows, (p) => p.amount))}</td></tr></tfoot>
            </table>
          </div>
        ),
        columns: [
          { key: "receiptNo", label: "Receipt no.", get: (p: PaymentView) => p.receiptNo, render: (p: PaymentView) => <LinkText href={`/receipts/view?id=${encodeURIComponent(p.id)}`}>{p.receiptNo}</LinkText> },
          { key: "at", label: "Date & time", get: (p: PaymentView) => p.at, fmt: "datetime" },
          { key: "customer", label: "Customer", get: (p: PaymentView) => p.customer.name }, { key: "account", label: "EMI account", get: (p: PaymentView) => p.accountId },
          { key: "area", label: "Area", get: (p: PaymentView) => p.area.code }, { key: "collector", label: "Collected by", get: (p: PaymentView) => p.collector?.name || "" },
          { key: "mode", label: "Mode", get: (p: PaymentView) => p.mode, render: (p: PaymentView) => <Badge>{p.mode}</Badge> },
          { key: "method", label: "Method", get: (p: PaymentView) => p.method }, { key: "reference", label: "Reference", get: (p: PaymentView) => p.reference || "—" },
          { key: "amount", label: "Amount", get: (p: PaymentView) => p.amount, fmt: "money", align: "right", total: "sum" },
        ],
      } as unknown as ReportOutput<never>;
    },
  },
  {
    key: "agentperf", label: "Agent performance report", group: "Performance", description: "Target achievement, dues collected and trend per agent", filters: ["date", "agent"],
    build: (db, f) => {
      const rows = agentRows(db, f);
      const days = eachDay(f.from === f.to ? addDays(f.to, -13) : f.from, f.to);
      const trend = days.map((d) => {
        const o: Record<string, string | number> = { d: fmtShort(d) };
        rows.forEach((r) => (o[r.agent.id] = collectedIn(db, d, d, { collectorId: r.agent.userId })));
        return o;
      });
      return {
        kpis: [
          { label: "Total target", value: money(sum(rows, (r) => r.target)) }, { label: "Collected by agents", value: money(sum(rows, (r) => r.collected)) },
          { label: "Dues collected", value: `${sum(rows, (r) => r.dueCollected)} / ${sum(rows, (r) => r.dueCount)}` },
          { label: "Top performer", value: [...rows].filter((r) => r.target).sort((a, b) => b.efficiency - a.efficiency)[0]?.agent.name || "—" },
        ],
        chartTitle: `Daily collections per agent (${days.length} days)`,
        chart: <LineTrend data={trend} xKey="d" series={rows.slice(0, 8).map((r, i) => ({ key: r.agent.id, name: r.agent.name, color: SERIES[i] }))} height={280} />,
        rows, rowKey: (r: AgentStats) => r.agent.id,
        columns: [
          { key: "agent", label: "Agent", get: (r: AgentStats) => r.agent.name, render: (r: AgentStats) => <LinkText href={`/agents/view?id=${encodeURIComponent(r.agent.id)}`}>{r.agent.name}</LinkText> },
          { key: "areas", label: "Areas", get: (r: AgentStats) => r.areas.length, fmt: "num", align: "right", total: "sum" },
          { key: "target", label: "Target", get: (r: AgentStats) => r.target, fmt: "money", align: "right", total: "sum" },
          { key: "collected", label: "Collected", get: (r: AgentStats) => r.collected, fmt: "money", align: "right", total: "sum" },
          { key: "remaining", label: "Remaining", get: (r: AgentStats) => r.remaining, fmt: "money", align: "right", total: "sum" },
          { key: "efficiency", label: "Achievement", get: (r: AgentStats) => r.efficiency, fmt: "pct", align: "right" },
          { key: "dues", label: "Dues collected", get: (r: AgentStats) => `${r.dueCollected}/${r.dueCount}` },
          { key: "receipts", label: "Receipts", get: (r: AgentStats) => r.receipts, fmt: "num", align: "right", total: "sum" },
          { key: "avg", label: "Avg. receipt", get: (r: AgentStats) => (r.receipts ? Math.round(r.collected / r.receipts) : 0), fmt: "money", align: "right" },
          { key: "overdueAccounts", label: "Overdue a/c", get: (r: AgentStats) => r.overdueAccounts, fmt: "num", align: "right", total: "sum" },
          { key: "overdueAmt", label: "Overdue amt", get: (r: AgentStats) => r.overdueAmt, fmt: "money", align: "right", total: "sum" },
        ],
      } as unknown as ReportOutput<never>;
    },
  },
  {
    key: "areaperf", label: "Area performance report", group: "Performance", description: "Efficiency, overdue ratio and growth per area", filters: ["date", "area", "agent"],
    build: (db, f) => {
      const rows = areaRows(db, f).map((r) => ({ ...r, overduePct: pct(r.overdueAccounts, r.activeAccounts), newAcc: db.accounts.filter((a) => a.createdAt.slice(0, 10) >= f.from && a.createdAt.slice(0, 10) <= f.to && db.customers.find((c) => c.id === a.customerId)?.areaId === r.area.id).length }));
      type R = (typeof rows)[number];
      return {
        kpis: [
          { label: "Avg. efficiency", value: `${pct(sum(rows, (r) => r.collected), sum(rows, (r) => r.expected))}%` },
          { label: "Overdue ratio", value: `${pct(sum(rows, (r) => r.overdueAccounts), sum(rows, (r) => r.activeAccounts))}%`, sub: "overdue / active accounts" },
          { label: "New EMI accounts", value: num(sum(rows, (r) => r.newAcc)) },
          { label: "Weakest area", value: [...rows].sort((a, b) => b.overduePct - a.overduePct)[0]?.area.code || "—", sub: "highest overdue ratio" },
        ],
        chartTitle: "Collection efficiency vs overdue ratio (%)",
        chart: <BarsChart isMoney={false} data={rows.map((r) => ({ a: r.area.code, "Efficiency %": r.efficiency, "Overdue %": r.overduePct }))} xKey="a" series={[{ key: "Efficiency %", name: "Efficiency %", color: SERIES[0] }, { key: "Overdue %", name: "Overdue %", color: SERIES[1] }]} height={280} />,
        rows, rowKey: (r: R) => r.area.id,
        columns: [
          ...(areaCols.slice(0, 5) as RCol<R>[]),
          { key: "newAcc", label: "New a/c", get: (r: R) => r.newAcc, fmt: "num", align: "right", total: "sum" },
          ...(areaCols.slice(5, 8) as RCol<R>[]),
          { key: "overduePct", label: "Overdue ratio", get: (r: R) => r.overduePct, fmt: "pct", align: "right" },
          ...(areaCols.slice(8) as RCol<R>[]),
        ],
      } as unknown as ReportOutput<never>;
    },
  },
];
