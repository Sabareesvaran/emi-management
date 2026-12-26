"use client";
import { useMemo } from "react";
import { CalendarDays, CalendarRange, Receipt, Target, Wallet } from "lucide-react";
import { useViewState } from "@/lib/nav";
import { useDB, useMe } from "@/lib/store";
import { agentOfUser, agentStats, collectedIn, expectedIn, paymentsIn, type PaymentView, paymentState, hasOpenReport } from "@/lib/selectors";
import { addDays, eachDay, fmtDate, fmtDT, fmtShort, getRange, match, money, monthStart, sum, today, weekStart } from "@/lib/utils";
import { downloadExcel } from "@/lib/excel";
import { Alert, Badge, Card, Kpi, PageHeader, Progress, SearchInput } from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { DateFilter, ExportButtons, LinkText, useDateRange } from "@/components/common";
import { BarsChart, Donut, EXPECTED_COLOR, LineTrend, SERIES } from "@/components/charts";

export function MyCollectionsPage() {
  const db = useDB();
  const me = useMe()!;
  const agent = agentOfUser(db, me.id);
  const dr = useDateRange();
  const { from, to, label } = dr.range;
  const T = today();
  const [q, setQ] = useViewState("q", "");
  const [areaId, setAreaId] = useViewState("area", "");
  const [method, setMethod] = useViewState("method", "");

  const d = useMemo(() => {
    if (!agent) return null;
    const mine = (f: string, t: string) => paymentsIn(db, f, t, { collectorId: me.id });
    const stats = agentStats(db, agent.id, from, to);
    const rangePays = mine(from, to);
    const ids = new Set(stats.areas.map((a) => a.id));
    const trend = eachDay(addDays(T, -29), T).map((day) => ({ d: fmtShort(day), Collected: collectedIn(db, day, day, { collectorId: me.id }), Target: expectedIn(db, day, day, { areaIds: ids }) }));
    const byArea = Object.values(rangePays.reduce<Record<string, { name: string; value: number }>>((m, p) => {
      (m[p.areaId] ||= { name: p.area.name.replace(/^Area /, ""), value: 0 }).value += p.amount; return m;
    }, {})).map((x, i) => ({ ...x, color: SERIES[i % SERIES.length] }));
    const byMethod = (["Cash", "UPI", "Bank Transfer", "Other"] as const).map((m) => ({ m, Amount: sum(rangePays.filter((p) => p.method === m), (p) => p.amount) })).filter((x) => x.Amount);
    return {
      stats, rangePays, trend, byArea, byMethod,
      today: sum(mine(T, T), (p) => p.amount), week: sum(mine(weekStart(T), T), (p) => p.amount), month: sum(mine(monthStart(T), T), (p) => p.amount),
      weekReceipts: mine(getRange("week").from, T).length,
    };
  }, [db, agent, me.id, from, to, T]);

  if (!agent || !d) return <Alert tone="warning" title="No agent profile">This page is available to collection agents only.</Alert>;

  const cols: Column<PaymentView>[] = [
    { key: "receiptNo", label: "Receipt", render: (p) => <LinkText href={`/receipts/view?id=${encodeURIComponent(p.id)}`}>{p.receiptNo}</LinkText> },
    { key: "at", label: "Date & time", render: (p) => <span className="text-xs">{fmtDT(p.at)}</span> },
    { key: "customer", label: "Customer", sort: (p) => p.customer.name, render: (p) => <div><div className="font-medium">{p.customer.name}</div><div className="text-xs text-slate-500">{p.accountId}</div></div> },
    { key: "area", label: "Area", sort: (p) => p.area.code, render: (p) => p.area.name },
    { key: "method", label: "Method", render: (p) => <div>{p.method}{p.reference && <div className="text-xs text-slate-500">{p.reference}</div>}</div> },
    { key: "amount", label: "Amount", align: "right", render: (p) => <b>{money(p.amount)}</b> },
    { key: "status", label: "Status", stickyRight: true, render: (p) => <span className="flex items-center gap-1"><Badge>{paymentState(p)}</Badge>{hasOpenReport(p) && <Badge tone="orange" dot={false}>Reported</Badge>}</span> },
  ];
  const s = d.stats;
  // history search: customer, mobile, receipt, account or area – plus area and payment-method filters
  const histAreas = [...new Map(d.rangePays.map((p) => [p.areaId, p.area])).values()].sort((a, b) => a.code.localeCompare(b.code));
  const hist = d.rangePays.filter((p) => match(q, p.customer.name, p.customer.mobile, p.receiptNo, p.accountId, p.area.name, p.area.code, p.reference || "")
    && (!areaId || p.areaId === areaId) && (!method || p.method === method));
  const filtered = q || areaId || method;

  return (
    <>
      <PageHeader title="My Collections" subtitle={`Collection history and performance · ${agent.name} (${agent.id})`}
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Collection Management" }, { label: "My Collections" }]}
        actions={<ExportButtons onExcel={() => downloadExcel(`my-collections-${from}-to-${to}.xlsx`, [
          { label: "Receipt", value: (p: PaymentView) => p.receiptNo }, { label: "Date", value: (p) => p.at }, { label: "Customer", value: (p) => p.customer.name },
          { label: "EMI Account", value: (p) => p.accountId }, { label: "Area", value: (p) => p.area.name }, { label: "Method", value: (p) => p.method },
          { label: "Reference", value: (p) => p.reference }, { label: "Amount", value: (p) => p.amount },
        ], hist, ["Total", "", "", "", "", "", "", sum(hist, (p) => p.amount)], { title: `My Collections – ${me.name}`, subtitle: `${fmtDate(from)} to ${fmtDate(to)}` })} />} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Collected today" value={money(d.today)} icon={<Wallet size={20} />} tone="green" />
        <Kpi label="This week" value={money(d.week)} sub={`${d.weekReceipts} receipts`} icon={<CalendarDays size={20} />} />
        <Kpi label="This month" value={money(d.month)} icon={<CalendarRange size={20} />} tone="violet" />
        <Kpi label={`Receipts · ${label}`} value={d.rangePays.length} icon={<Receipt size={20} />} tone="cyan" />
      </div>

      <Card className="mt-5" title="Performance against target" actions={<DateFilter state={dr} presets={["today", "week", "month", "last30", "custom"]} />}>
        <div className="grid gap-4 sm:grid-cols-4">
          <div><div className="text-xs text-slate-500">Target (dues in my areas)</div><div className="text-lg font-semibold">{money(s.target)}</div></div>
          <div><div className="text-xs text-slate-500">Collected by me</div><div className="text-lg font-semibold text-emerald-700">{money(s.collected)}</div></div>
          <div><div className="text-xs text-slate-500">Dues collected</div><div className="text-lg font-semibold">{s.dueCollected} / {s.dueCount}</div></div>
          <div><div className="text-xs text-slate-500">Efficiency</div><div className="text-lg font-semibold">{s.efficiency}%</div><Progress value={s.efficiency} /></div>
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500"><Target size={13} /> Efficiency can exceed 100% when overdue arrears are recovered. Pending: {money(s.remaining)} · Overdue accounts in my areas: {s.overdueAccounts}.</p>
      </Card>

      <Card className="mt-5" title="My collection history" subtitle={`${hist.length}${filtered ? ` of ${d.rangePays.length}` : ""} payments · ${money(sum(hist, (p) => p.amount))} · ${label}`} bodyClass="p-0">
        <div className="flex flex-col gap-2 border-b border-slate-100 p-3 sm:flex-row sm:items-center sm:p-4">
          <SearchInput value={q} onChange={setQ} placeholder="Search customer, mobile, receipt or account…" className="sm:flex-1" />
          {histAreas.length > 1 && (
            <select className="input sm:!w-52" value={areaId} onChange={(e) => setAreaId(e.target.value)} aria-label="Area">
              <option value="">All areas</option>{histAreas.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
            </select>
          )}
          <select className="input sm:!w-44" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Payment method">
            <option value="">All methods</option>{["Cash", "UPI", "Bank Transfer", "Other"].map((m) => <option key={m}>{m}</option>)}
          </select>
          {filtered && <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => { setQ(""); setAreaId(""); setMethod(""); }}>Clear</button>}
        </div>
        <DataTable columns={cols} rows={hist} rowKey={(p) => p.id} pageSize={15}
          empty={<div className="py-8 text-center text-sm text-slate-400">{d.rangePays.length ? "No payments match the search" : `No collections · ${label}`}</div>}
          footer={<tr><td className="px-4 py-3" colSpan={5}>Total ({hist.length})</td><td className="px-4 py-3 text-right">{money(sum(hist, (p) => p.amount))}</td><td /></tr>} />
      </Card>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card title="Last 30 days" subtitle="My daily collections vs dues in my current areas" className="xl:col-span-2">
          <LineTrend data={d.trend} xKey="d" series={[{ key: "Target", name: "Dues (target)", color: EXPECTED_COLOR }, { key: "Collected", name: "Collected by me", color: SERIES[0] }]} height={260} />
        </Card>
        <Card title="Area-wise split" subtitle={label}>
          {d.byArea.length ? <Donut data={d.byArea} height={150} centerLabel="collected" /> : <div className="py-10 text-center text-sm text-slate-400">No collections in this period</div>}
          {d.byMethod.length > 0 && <div className="mt-4 border-t border-slate-100 pt-3"><BarsChart data={d.byMethod} xKey="m" series={[{ key: "Amount", name: "Amount", color: SERIES[0] }]} height={150} /></div>}
        </Card>
      </div>
      <p className="mt-3 text-xs text-slate-400">Collections stay credited to you even if an area is later transferred to another agent.</p>
    </>
  );
}
