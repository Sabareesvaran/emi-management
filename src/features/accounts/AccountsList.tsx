"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { AlertTriangle, CheckCircle2, FilePlus2, FileText, IndianRupee } from "lucide-react";
import { useViewState } from "@/lib/nav";
import { useCan, useDB } from "@/lib/store";
import { accountViews, inScope, type AccountView } from "@/lib/selectors";
import { fmtDate, match, money, num, sum, today } from "@/lib/utils";
import { downloadExcel } from "@/lib/excel";
import { Badge, Button, Card, Kpi, PageHeader, Progress, SearchInput } from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { AgentCell, CustomerCell, ExportButtons, LinkText, useScope } from "@/components/common";

export function AccountsList() {
  const db = useDB();
  const can = useCan();
  const scope = useScope();
  const router = useRouter();
  const sp = useSearchParams();
  const [q, setQ] = useViewState("q", "");
  const [status, setStatus] = useViewState("status", "", sp.get("status"));
  const [area, setArea] = useViewState("area", "", sp.get("area"));
  const [agent, setAgent] = useViewState("agent", "", sp.get("agent"));
  const [plan, setPlan] = useViewState("plan", "");

  const all = useMemo(() => accountViews(db).filter((a) => inScope(scope, a.customer.areaId)), [db, scope]);
  const rows = useMemo(
    () =>
      all.filter(
        (a) =>
          match(q, a.id, a.customer.name, a.customer.mobile, a.product.name, a.product.code) &&
          (!status || a.accStatus === status) &&
          (!area || a.customer.areaId === area) &&
          (!agent || a.area.agentId === agent) &&
          (!plan || a.planId === plan)
      ),
    [all, q, status, area, agent, plan]
  );
  const areas = db.areas.filter((a) => inScope(scope, a.id));

  const cols: Column<AccountView>[] = [
    { key: "id", label: "EMI account", render: (a) => <LinkText href={`/accounts/view?id=${encodeURIComponent(a.id)}`}>{a.id}</LinkText> },
    { key: "customer", label: "Customer", sort: (a) => a.customer.name, render: (a) => <CustomerCell id={a.customer.id} name={a.customer.name} sub={a.customer.mobile} photo={a.customer.photo} link={false} /> },
    { key: "product", label: "Product", sort: (a) => a.product.name, render: (a) => <div className="max-w-[220px] truncate" title={a.product.name}>{a.product.name}<div className="text-xs text-slate-500">{a.plan.name}</div></div> },
    { key: "area", label: "Area", sort: (a) => a.area.code, render: (a) => <span title={a.area.name}>{a.area.code}</span> },
    { key: "agent", label: "Assigned agent", sort: (a) => a.agent?.name || "", render: (a) => <AgentCell agent={a.agent} /> },
    { key: "total", label: "Total payable", align: "right", render: (a) => money(a.total) },
    { key: "paid", label: "Amount paid", align: "right", render: (a) => <span className="text-emerald-700">{money(a.paid)}</span> },
    { key: "outstanding", label: "Outstanding", align: "right", render: (a) => <span className="font-semibold">{money(a.outstanding)}</span> },
    {
      key: "instDone", label: "Instalments", sort: (a) => a.instDone / a.n,
      render: (a) => <div className="w-28"><div className="mb-1 text-xs text-slate-600">{a.instDone} / {a.n}</div><Progress value={(a.instDone / a.n) * 100} tone="blue" /></div>,
    },
    { key: "nextDue", label: "Next due", sort: (a) => a.nextDue?.due || "9999", render: (a) => (a.nextDue ? <span className={a.nextDue.status === "Overdue" ? "text-red-600" : ""}>{fmtDate(a.nextDue.due)}</span> : "—") },
    { key: "accStatus", label: "Status", stickyRight: true, render: (a) => <Badge>{a.accStatus}</Badge> },
  ];

  const exportCsv = () =>
    downloadExcel(`emi-accounts-${today()}.xlsx`, [
      { label: "EMI Account", value: (a: AccountView) => a.id },
      { label: "Customer", value: (a) => a.customer.name },
      { label: "Mobile", value: (a) => a.customer.mobile },
      { label: "Product", value: (a) => a.product.name },
      { label: "Plan", value: (a) => a.plan.name },
      { label: "Area", value: (a) => a.area.name },
      { label: "Agent", value: (a) => a.agent?.name || "" },
      { label: "Total Payable", value: (a) => a.total },
      { label: "Paid", value: (a) => a.paid },
      { label: "Outstanding", value: (a) => a.outstanding },
      { label: "Instalments", value: (a) => `${a.instDone}/${a.n}` },
      { label: "Next Due", value: (a) => a.nextDue?.due || "" },
      { label: "Status", value: (a) => a.accStatus },
    ], rows, ["Total", "", "", "", "", "", "", sum(rows, (a) => a.total), sum(rows, (a) => a.paid), sum(rows, (a) => a.outstanding)], { title: "EMI Accounts" });

  const count = (s: string) => all.filter((a) => a.accStatus === s).length;

  return (
    <>
      <PageHeader
        title="EMI Accounts"
        subtitle={scope.areaIds ? "Accounts of customers in your assigned areas" : "All instalment accounts across areas"}
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "EMI Management" }, { label: "EMI Accounts" }]}
        actions={<>
          <ExportButtons onExcel={exportCsv} />
          {can("accounts", "create") && <Button icon={<FilePlus2 size={16} />} href="/accounts/new">New EMI account</Button>}
        </>}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Active accounts" value={num(count("Active"))} icon={<FileText size={20} />} tone="blue" />
        <Kpi label="Overdue accounts" value={num(count("Overdue"))} icon={<AlertTriangle size={20} />} tone="red" alert={count("Overdue") > 0} />
        <Kpi label="Completed" value={num(count("Completed"))} icon={<CheckCircle2 size={20} />} tone="green" />
        <Kpi label="Outstanding (filtered)" value={money(sum(rows, (a) => a.outstanding))} icon={<IndianRupee size={20} />} tone="amber" />
      </div>
      <Card bodyClass="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-4">
          <SearchInput value={q} onChange={setQ} placeholder="Search account, customer, mobile, product…" className="w-full sm:w-72" />
          <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            <option value="">All statuses</option>
            {["Active", "Overdue", "Completed", "Cancelled"].map((s) => <option key={s}>{s}</option>)}
          </select>
          <select className="input !w-auto" value={area} onChange={(e) => setArea(e.target.value)} aria-label="Area">
            <option value="">All areas</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          {!scope.areaIds && (
            <select className="input !w-auto" value={agent} onChange={(e) => setAgent(e.target.value)} aria-label="Agent">
              <option value="">All agents</option>
              {db.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          )}
          <select className="input !w-auto" value={plan} onChange={(e) => setPlan(e.target.value)} aria-label="Plan">
            <option value="">All plans</option>
            {db.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <span className="ml-auto text-xs text-slate-500">{rows.length} of {all.length} accounts</span>
        </div>
        <DataTable columns={cols} rows={rows} rowKey={(a) => a.id} onRowClick={(a) => router.push(`/accounts/view?id=${encodeURIComponent(a.id)}`)} initialSort={{ key: "id", dir: "desc" }}
          highlight={(a) => a.accStatus === "Overdue" && "bg-red-50/30"} pageSize={12} />
      </Card>
    </>
  );
}
