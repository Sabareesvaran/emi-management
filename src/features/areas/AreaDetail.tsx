"use client";
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useDelete } from "@/components/useDelete";
import { AlertTriangle, ArrowRightLeft, CalendarClock, FileText, Pencil, Trash2, Users, Wallet } from "lucide-react";
import { useViewState } from "@/lib/nav";
import { useCan, useDB, useStore } from "@/lib/store";
import { accountViews, agentName, areaDeleteError, areaStats, byId, customerViews, expectedIn, collectedIn, inScope, userName, type AccountView, type CustomerView } from "@/lib/selectors";
import type { AssignmentRecord } from "@/lib/types";
import { addDays, eachDay, fmtDate, fmtDT, fmtShort, money, pct, sum, today } from "@/lib/utils";
import { Badge, Button, Card, Empty, Kpi, PageHeader, Progress, Tabs } from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { AgentCell, CustomerCell, DetailGrid, LinkText, useScope } from "@/components/common";
import { BarsChart, EXPECTED_COLOR, SERIES } from "@/components/charts";
import { ChangeAgentModal } from "./ChangeAgentModal";

type Tab = "customers" | "accounts" | "overdue" | "performance" | "history";

export function AreaDetail() {
  const id = useSearchParams().get("id") || "";
  const db = useDB();
  const can = useCan();
  const scope = useScope();
  const [tab, setTab] = useViewState<Tab>("tab", "customers");
  const [transfer, setTransfer] = useState(false);
  const router = useRouter();
  const del = useDelete();
  const deleteArea = useStore((s) => s.deleteArea);
  const T = today();
  const area = byId(db.areas, id);

  const data = useMemo(() => {
    if (!area) return null;
    const stats = areaStats(db, area.id, T, T);
    const month = areaStats(db, area.id, addDays(T, -29), T);
    const customers = customerViews(db).filter((c) => c.areaId === area.id);
    const accounts = accountViews(db).filter((a) => a.customer.areaId === area.id);
    const overdue = accounts.filter((a) => a.accStatus === "Overdue").sort((a, b) => b.daysOverdue - a.daysOverdue);
    const trend = eachDay(addDays(T, -29), T).map((d) => ({ day: fmtShort(d), Expected: expectedIn(db, d, d, { areaId: area.id }), Collected: collectedIn(db, d, d, { areaId: area.id }) }));
    const history = db.assignments.filter((h) => h.areaId === area.id).sort((a, b) => (a.changedAt < b.changedAt ? 1 : -1));
    // collections in this area grouped by actual collector (history safe)
    const byCollector: Record<string, number> = {};
    db.payments.filter((p) => p.areaId === area.id && p.status === "Completed").forEach((p) => (byCollector[p.collectorId] = (byCollector[p.collectorId] || 0) + p.amount));
    return { stats, month, customers, accounts, overdue, trend, history, byCollector };
  }, [db, area, T]);

  if (!area || !data) return <Card><Empty title="Area not found" action={<Button href="/areas">Back to areas</Button>} /></Card>;
  if (!inScope(scope, area.id)) return <Card><Empty title="This area is not assigned to you" hint="Collection agents can only view their own assigned areas." action={<Button href="/areas">My areas</Button>} /></Card>;
  const { stats, month } = data;

  const custCols: Column<CustomerView>[] = [
    { key: "name", label: "Customer", render: (c) => <CustomerCell id={c.id} name={c.name} photo={c.photo} /> },
    { key: "mobile", label: "Mobile" },
    { key: "address", label: "Address", render: (c) => <span className="block max-w-[260px] truncate">{c.address}</span> },
    { key: "activeCount", label: "Active EMI", align: "right" },
    { key: "outstanding", label: "Outstanding", align: "right", render: (c) => money(c.outstanding) },
    { key: "statusLabel", label: "Status", stickyRight: true, render: (c) => <Badge>{c.statusLabel}</Badge> },
  ];
  const accCols: Column<AccountView>[] = [
    { key: "id", label: "EMI account", render: (a) => <LinkText href={`/accounts/view?id=${encodeURIComponent(a.id)}`}>{a.id}</LinkText> },
    { key: "customer", label: "Customer", sort: (a) => a.customer.name, render: (a) => a.customer.name },
    { key: "product", label: "Product", sort: (a) => a.product.name, render: (a) => <span className="block max-w-[220px] truncate">{a.product.name}</span> },
    { key: "total", label: "Total payable", align: "right", render: (a) => money(a.total) },
    { key: "paid", label: "Paid", align: "right", render: (a) => money(a.paid) },
    { key: "outstanding", label: "Outstanding", align: "right", render: (a) => money(a.outstanding) },
    { key: "next", label: "Next due", sort: (a) => a.nextDue?.due || "", render: (a) => (a.nextDue ? fmtDate(a.nextDue.due) : "—") },
    { key: "accStatus", label: "Status", stickyRight: true, render: (a) => <Badge>{a.accStatus}</Badge> },
  ];
  const odCols: Column<AccountView>[] = [
    { key: "customer", label: "Customer", sort: (a) => a.customer.name, render: (a) => <CustomerCell id={a.customer.id} name={a.customer.name} sub={a.customer.mobile} /> },
    { key: "id", label: "EMI account", render: (a) => <LinkText href={`/accounts/view?id=${encodeURIComponent(a.id)}`}>{a.id}</LinkText> },
    { key: "overdueAmt", label: "Overdue amount", align: "right", render: (a) => <span className="font-semibold text-red-600">{money(a.overdueAmt)}</span> },
    { key: "inst", label: "Overdue inst.", align: "right", sort: (a) => a.overdueRows.length, render: (a) => a.overdueRows.length },
    { key: "daysOverdue", label: "Days overdue", align: "right", render: (a) => <Badge tone={a.daysOverdue > 30 ? "red" : "amber"}>{a.daysOverdue} days</Badge> },
    { key: "outstanding", label: "Total outstanding", align: "right", render: (a) => money(a.outstanding) },
    { key: "last", label: "Last payment", sort: (a) => a.lastPayment?.at || "", render: (a) => (a.lastPayment ? fmtDate(a.lastPayment.at) : "—") },
  ];
  const histCols: Column<AssignmentRecord>[] = [
    { key: "effectiveDate", label: "Effective date", render: (h) => fmtDate(h.effectiveDate) },
    { key: "from", label: "Previous agent", sort: (h) => agentName(db, h.fromAgentId), render: (h) => <AgentCell agent={byId(db.agents, h.fromAgentId)} /> },
    { key: "to", label: "New agent", sort: (h) => agentName(db, h.toAgentId), render: (h) => <AgentCell agent={byId(db.agents, h.toAgentId)} /> },
    { key: "changedBy", label: "Changed by", sort: (h) => userName(db, h.changedBy), render: (h) => userName(db, h.changedBy) },
    { key: "changedAt", label: "Changed at", render: (h) => fmtDT(h.changedAt) },
    { key: "reason", label: "Reason", render: (h) => <span className="block max-w-[260px] truncate" title={h.reason}>{h.reason}</span> },
  ];

  return (
    <>
      <PageHeader title={area.name} subtitle={<span className="flex flex-wrap items-center gap-2"><span className="font-mono">{area.code}</span><Badge>{area.status}</Badge></span>}
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Areas", href: "/areas" }, { label: area.code }]}
        actions={<>
          {can("areas", "edit") && <Button variant="secondary" icon={<Pencil size={16} />} href={`/areas/edit?id=${encodeURIComponent(area.id)}`}>Edit area</Button>}
          {can("areas", "delete") && data.customers.length === 0 && <Button variant="secondary" icon={<Trash2 size={16} />} onClick={() => del({ noun: "area", name: area.name, block: areaDeleteError(db, area.id), run: () => deleteArea(area.id), onDone: () => router.push("/areas") })}>Delete</Button>}
          {can("areas", "edit") && <Button icon={<ArrowRightLeft size={16} />} onClick={() => setTransfer(true)}>Change agent</Button>}
        </>} />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Customers" value={stats.customers} icon={<Users size={20} />} />
        <Kpi label="Active EMI accounts" value={stats.activeAccounts} icon={<FileText size={20} />} tone="violet" />
        <Kpi label="Outstanding" value={money(stats.outstanding)} icon={<Wallet size={20} />} tone="amber" />
        <Kpi label="Overdue accounts" value={stats.overdueAccounts} sub={money(stats.overdueAmt)} icon={<AlertTriangle size={20} />} tone="red" alert={stats.overdueAccounts > 0} />
        <Kpi label="Today's expected" value={money(stats.expected)} icon={<CalendarClock size={20} />} tone="slate" />
        <Kpi label="Today's collected" value={money(stats.collected)} sub={stats.expected ? `${stats.efficiency}% of expected` : undefined} icon={<Wallet size={20} />} tone="green" />
      </div>

      <div className="mb-5 grid gap-5 lg:grid-cols-3">
        <Card title="Area information" className="lg:col-span-2">
          <DetailGrid cols={3} items={[
            ["Area ID", area.id], ["Area code", area.code], ["Location", area.description],
            ["Created", fmtDate(area.createdAt)], ["Notes", area.notes],
          ]} />
        </Card>
        <Card title="Collection agent">
          {stats.agent && (
            <div>
              <AgentCell agent={stats.agent} />
              <div className="mt-3 space-y-1 text-sm text-slate-600">
                <div>Mobile: {stats.agent.mobile}</div>
                <div>Since: {fmtDate(data.history.find((h) => h.toAgentId === stats.agent!.id)?.effectiveDate)}</div>
              </div>
              {can("agents") && <div className="mt-3"><LinkText href={`/agents/view?id=${encodeURIComponent(stats.agent.id)}`}>View agent performance →</LinkText></div>}
            </div>
          )}
        </Card>
      </div>

      <Card bodyClass="p-4 sm:p-5">
        <Tabs value={tab} onChange={setTab} tabs={[
          { key: "customers", label: "Customers", count: data.customers.length },
          { key: "accounts", label: "EMI accounts", count: data.accounts.length },
          { key: "overdue", label: "Overdue", count: data.overdue.length },
          { key: "performance", label: "Collection performance" },
          { key: "history", label: "Assignment history", count: data.history.length },
        ]} />
        {tab === "customers" && <DataTable columns={custCols} rows={data.customers} rowKey={(c) => c.id} />}
        {tab === "accounts" && <DataTable columns={accCols} rows={data.accounts} rowKey={(a) => a.id} />}
        {tab === "overdue" && <DataTable columns={odCols} rows={data.overdue} rowKey={(a) => a.id} empty={<Empty title="No overdue accounts in this area" />} />}
        {tab === "performance" && (
          <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">Expected (30 days)</div><div className="mt-1 font-semibold">{money(month.expected)}</div></div>
              <div className="rounded-lg bg-emerald-50 p-3"><div className="text-xs text-emerald-700">Collected (30 days)</div><div className="mt-1 font-semibold">{money(month.collected)}</div></div>
              <div className="rounded-lg bg-amber-50 p-3"><div className="text-xs text-amber-700">Shortfall</div><div className="mt-1 font-semibold">{money(Math.max(0, month.expected - month.collected))}</div></div>
              <div className="rounded-lg bg-blue-50 p-3"><div className="text-xs text-blue-700">Efficiency</div><div className="mt-1 font-semibold">{month.efficiency}%</div><div className="mt-1.5"><Progress value={month.efficiency} /></div></div>
            </div>
            <div>
              <div className="mb-2 text-sm font-medium text-slate-700">Daily expected vs collected · last 30 days</div>
              <BarsChart data={data.trend} xKey="day" series={[{ key: "Expected", name: "Expected", color: EXPECTED_COLOR }, { key: "Collected", name: "Collected", color: SERIES[0] }]} height={280} />
            </div>
            <div>
              <div className="mb-2 text-sm font-medium text-slate-700">All-time collections by actual collector</div>
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">
                {Object.entries(data.byCollector).sort((a, b) => b[1] - a[1]).map(([uid, amt]) => {
                  const total = sum(Object.values(data.byCollector), (x) => x);
                  return (
                    <li key={uid} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                      <span className="w-44 font-medium">{userName(db, uid)}</span>
                      <span className="flex-1"><Progress value={pct(amt, total)} tone="blue" /></span>
                      <span className="w-28 text-right font-semibold">{money(amt)}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-xs text-slate-500">Payments keep the identity of the person who actually collected them, even after the area is reassigned.</p>
            </div>
          </div>
        )}
        {tab === "history" && <DataTable columns={histCols} rows={data.history} rowKey={(h) => h.id} empty={<Empty title="No assignment changes yet" />} />}
      </Card>

      {transfer && <ChangeAgentModal areaId={area.id} onClose={() => setTransfer(false)} onDone={() => setTab("history")} />}
    </>
  );
}
