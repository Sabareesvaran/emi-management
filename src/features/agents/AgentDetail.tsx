"use client";
/* Per-agent dashboard for administrators. */
import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CalendarClock, CheckCircle2, Clock, MapPin, Pencil, Target, Users, Wallet } from "lucide-react";
import { useCan, useDB } from "@/lib/store";
import { accountViews, agentStats, areaStats, byId, collectedIn, expectedIn, paymentsIn, type PaymentView } from "@/lib/selectors";
import { addDays, eachDay, fmtDate, fmtDT, fmtShort, money, phone, sum, today } from "@/lib/utils";
import { Avatar, Badge, Button, Card, Empty, Kpi, PageHeader, Progress } from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { DateFilter, DetailGrid, LinkText, useDateRange } from "@/components/common";
import { BarsChart, EXPECTED_COLOR, HBarsChart, LineTrend, SERIES } from "@/components/charts";
import { AgentForm } from "./AgentsPage";

export function AgentDetail() {
  const id = useSearchParams().get("id") || "";
  const db = useDB();
  const can = useCan();
  const dr = useDateRange("today");
  const { from, to, label } = dr.range;
  const [edit, setEdit] = useState(false);
  const T = today();
  const agent = byId(db.agents, id);

  const d = useMemo(() => {
    if (!agent) return null;
    const st = agentStats(db, agent.id, from, to);
    const ids = new Set(st.areas.map((a) => a.id));
    const accs = accountViews(db).filter((a) => ids.has(a.customer.areaId) && a.status !== "Cancelled");
    const dueRows = accs.flatMap((a) => a.rows.filter((r) => r.due >= from && r.due <= to).map((r) => ({ a, r })));
    const areaRows = st.areas.map((a) => areaStats(db, a.id, from, to));
    const trend = eachDay(addDays(T, -29), T).map((day) => ({
      day: fmtShort(day), Target: expectedIn(db, day, day, { areaIds: ids }), Collected: collectedIn(db, day, day, { collectorId: agent.userId }),
    }));
    const recent = paymentsIn(db, "2000-01-01", T, { collectorId: agent.userId }).slice(0, 50);
    const overdue = accs.filter((a) => a.accStatus === "Overdue").sort((a, b) => b.daysOverdue - a.daysOverdue);
    return { st, dueRows, areaRows, trend, recent, overdue };
  }, [db, agent, from, to, T]);

  if (!agent || !d) return <Card><Empty title="Agent not found" action={<Button href="/agents">Back to agents</Button>} /></Card>;
  const { st } = d;
  const user = st.user;
  const dueCustomers = new Set(d.dueRows.map((x) => x.a.customerId));
  const collectedCustomers = new Set(d.dueRows.filter((x) => x.r.balance === 0).map((x) => x.a.customerId));
  const pending = d.dueRows.filter((x) => x.r.balance > 0);

  const payCols: Column<PaymentView>[] = [
    { key: "receiptNo", label: "Receipt", render: (p) => <LinkText href={`/receipts/view?id=${encodeURIComponent(p.id)}`}>{p.receiptNo}</LinkText> },
    { key: "at", label: "Date & time", render: (p) => fmtDT(p.at) },
    { key: "customer", label: "Customer", sort: (p) => p.customer.name, render: (p) => <Link href={`/customers/view?id=${encodeURIComponent(p.customer.id)}`} className="hover:text-primary">{p.customer.name}</Link> },
    { key: "area", label: "Area", sort: (p) => p.area.code, render: (p) => p.area.code },
    { key: "method", label: "Method" },
    { key: "amount", label: "Amount", align: "right", render: (p) => <span className="font-semibold">{money(p.amount)}</span> },
  ];

  return (
    <>
      <PageHeader title={agent.name} subtitle={`Collection agent dashboard · ${label}`}
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Collection Agents", href: "/agents" }, { label: agent.id }]}
        actions={<>
          <DateFilter state={dr} />
          {can("agents", "edit") && <Button variant="secondary" icon={<Pencil size={16} />} onClick={() => setEdit(true)}>Edit</Button>}        </>} />

      <Card className="mb-5">
        <div className="flex flex-col gap-5 md:flex-row md:items-center">
          <div className="flex items-center gap-4">
            <Avatar name={agent.name} size={56} />
            <div>
              <div className="flex items-center gap-2"><span className="text-lg font-semibold text-slate-900">{agent.name}</span><Badge>{agent.status}</Badge></div>
              <div className="text-sm text-slate-500">{agent.id} · @{user?.username} · {phone(agent.mobile)}</div>
            </div>
          </div>
          <div className="flex-1 md:border-l md:border-slate-100 md:pl-5">
            <DetailGrid cols={3} items={[
              ["Address", agent.address], ["Joining date", fmtDate(agent.joinDate)], ["Last login", fmtDT(user?.lastLogin)],
            ]} />
            <div className="mt-3 flex flex-wrap gap-1.5">
              {st.areas.length ? st.areas.map((a) => <Link key={a.id} href={`/areas/view?id=${encodeURIComponent(a.id)}`}><Badge tone="blue" dot={false}><MapPin size={11} />{a.name}</Badge></Link>) : <Badge tone="amber">No areas assigned</Badge>}
            </div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
        <Kpi label={`Target · ${label}`} value={money(st.target)} sub="Instalments due in assigned areas" icon={<Target size={20} />} tone="slate" />
        <Kpi label="Actual collection" value={money(st.collected)} sub={`${st.receipts} receipts by ${agent.name.split(" ")[0]}`} icon={<Wallet size={20} />} tone="green" />
        <Kpi label="Remaining target" value={money(st.remaining)} sub={<span className="flex items-center gap-2"><span className="w-16"><Progress value={st.efficiency} /></span>{st.efficiency}%</span>} icon={<Clock size={20} />} tone="amber" />
        <Kpi label="Assigned customers" value={st.customers} sub={`${st.activeAccounts} active EMI accounts`} icon={<Users size={20} />} />
        <Kpi label="Outstanding in areas" value={money(st.outstanding)} icon={<Wallet size={20} />} tone="violet" />
        <Kpi label="Due customers" value={dueCustomers.size} sub={`${d.dueRows.length} instalments due`} icon={<CalendarClock size={20} />} tone="cyan" />
        <Kpi label="Customers collected" value={collectedCustomers.size} sub="Due instalments fully paid" icon={<CheckCircle2 size={20} />} tone="green" />
        <Kpi label="Pending collections" value={pending.length} sub={money(sum(pending, (x) => x.r.balance))} icon={<Clock size={20} />} tone="orange" />
        <Kpi label="Overdue customers" value={new Set(d.overdue.map((a) => a.customerId)).size} sub={money(st.overdueAmt)} icon={<AlertTriangle size={20} />} tone="red" alert={d.overdue.length > 0} />
        <Kpi label="Collected in areas (all staff)" value={money(st.collectedInAreas)} sub="Office + field" icon={<Wallet size={20} />} tone="blue" />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card title="Area-wise performance" subtitle={label}>
          {d.areaRows.length ? (
            <>
              <HBarsChart data={d.areaRows.map((r) => ({ area: r.area.name.replace(/^Area /, ""), Expected: r.expected, Collected: r.collected }))} yKey="area"
                series={[{ key: "Expected", name: "Expected", color: EXPECTED_COLOR }, { key: "Collected", name: "Collected (all staff)", color: SERIES[0] }]} />
              <table className="mt-3 w-full text-sm">
                <thead><tr className="border-b border-slate-100 text-left text-xs uppercase text-slate-500"><th className="py-2">Area</th><th className="py-2 text-right">Customers</th><th className="py-2 text-right">Outstanding</th><th className="py-2 text-right">Overdue</th><th className="py-2 text-right">Efficiency</th></tr></thead>
                <tbody>{d.areaRows.map((r) => (
                  <tr key={r.area.id} className="border-b border-slate-50"><td className="py-2"><Link className="hover:text-primary" href={`/areas/view?id=${encodeURIComponent(r.area.id)}`}>{r.area.name}</Link></td><td className="py-2 text-right">{r.customers}</td><td className="py-2 text-right">{money(r.outstanding)}</td><td className="py-2 text-right">{r.overdueAccounts}</td><td className="py-2 text-right">{r.expected ? r.efficiency + "%" : "—"}</td></tr>
                ))}</tbody>
              </table>
            </>
          ) : <Empty title="No areas assigned" hint="Choose this agent when creating an area, or use “Change agent” on an area's page." />}
        </Card>
        <Card title="30-day collection trend" subtitle="Daily target vs amount collected by this agent">
          <LineTrend data={d.trend} xKey="day" series={[{ key: "Target", name: "Target", color: "#94a3b8" }, { key: "Collected", name: "Collected", color: SERIES[0] }]} height={300} />
        </Card>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-5">
        <Card title="Collection schedule" subtitle={`${label} · ${d.dueRows.length} instalments`} className="xl:col-span-2" bodyClass="p-0">
          <ul className="thin-scroll max-h-[420px] divide-y divide-slate-100 overflow-y-auto">
            {[...d.dueRows].sort((x, y) => x.r.balance - y.r.balance).map(({ a, r }) => (
              <li key={a.id + r.no} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                <Link href={`/accounts/view?id=${encodeURIComponent(a.id)}`} className="min-w-0 hover:text-primary"><div className="truncate font-medium">{a.customer.name}</div><div className="text-xs text-slate-500">{a.area.code} · {fmtShort(r.due)} · Inst {r.no}/{a.n}</div></Link>
                <div className="flex shrink-0 items-center gap-2"><span className="font-semibold">{money(r.amount)}</span><Badge>{r.status}</Badge></div>
              </li>
            ))}
            {!d.dueRows.length && <li><Empty title="Nothing due in this period" /></li>}
          </ul>
        </Card>
        <Card title="Recent collections by this agent" className="xl:col-span-3" bodyClass="p-0">
          <DataTable columns={payCols} rows={d.recent} rowKey={(p) => p.id} pageSize={8} empty={<Empty title="No collections recorded yet" />} />
        </Card>
      </div>

      <Card title="Daily target vs collection" subtitle="Last 30 days" className="mt-5">
        <BarsChart data={d.trend} xKey="day" series={[{ key: "Target", name: "Target", color: EXPECTED_COLOR }, { key: "Collected", name: "Collected", color: SERIES[0] }]} height={260} />
      </Card>

      {edit && <AgentForm agent={agent} onClose={() => setEdit(false)} />}
    </>
  );
}
