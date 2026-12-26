"use client";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, Eye, ListChecks, MessageSquare, Printer, Wallet } from "lucide-react";
import { useViewState } from "@/lib/nav";
import { useCan, useDB } from "@/lib/store";
import { AGE_BUCKETS, ageBucket, inScope, overdueAccounts, type AccountView } from "@/lib/selectors";
import { fmtDate, match, money, num, phone, sum, today } from "@/lib/utils";
import { downloadExcel } from "@/lib/excel";
import { Badge, Button, Card, IconButton, Kpi, PageHeader, SearchInput } from "@/components/ui";
import { ReminderModal } from "@/components/ReminderModal";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { AgentCell, CustomerCell, DateFilter, ExportButtons, LinkText, useDateRange, useScope } from "@/components/common";
import { AgentPrintSheet, usePrintSheet } from "@/features/dashboard/OfficeDashboard";

const BUCKET_TONE = ["amber", "orange", "red", "red"] as const;

export function OverduePage() {
  const db = useDB();
  const can = useCan();
  const scope = useScope();
  const params = useSearchParams();
  const initialAge = params.get("age") || "";
  const [age, setAge] = useViewState("age", "", AGE_BUCKETS.includes(initialAge) ? initialAge : null);
  const [areaId, setAreaId] = useViewState("areaId", "");
  const [agentId, setAgentId] = useViewState("agentId", "");
  const [q, setQ] = useViewState("q", "");
  const isAgent = scope.role === "Agent";
  // date range = when the missed EMIs fell due: an account is listed if any of its overdue EMIs is in the range
  const dr = useDateRange("all");
  const { from, to } = dr.range;
  const [printing, print] = usePrintSheet();

  const all = useMemo(() => overdueAccounts(db).filter((a) => inScope(scope, a.customer.areaId)), [db, scope]);
  const areas = db.areas.filter((a) => inScope(scope, a.id));
  const rows = all.filter((a) =>
    (!age || ageBucket(a.daysOverdue) === age) && (!areaId || a.customer.areaId === areaId) &&
    (!agentId || a.area.agentId === agentId) &&
    a.overdueRows.some((r) => r.due >= from && r.due <= to) &&
    match(q, a.customer.name, a.customer.mobile, a.id, a.product.name));

  const emis = sum(rows, (a) => a.overdueRows.length);
  const filterNote = [
    dr.preset !== "all" && `Due between ${fmtDate(from)} and ${fmtDate(to)}`,
    areaId && `Area: ${areas.find((x) => x.id === areaId)?.name}`,
    agentId && `Agent: ${db.agents.find((x) => x.id === agentId)?.name}`,
    age && `Overdue ${age}`, q && `Search: “${q}”`,
  ].filter(Boolean).join(" · ");

  // reminder goes from the user's own phone (WhatsApp / SMS app opens with the message ready)
  const [reminding, setReminding] = useState<AccountView | null>(null);
  const remind = (a: AccountView) => setReminding(a);

  const cols: Column<AccountView>[] = [
    { key: "customer", label: "Customer", sort: (a) => a.customer.name, render: (a) => <CustomerCell id={a.customer.id} name={a.customer.name} sub={phone(a.customer.mobile)} photo={a.customer.photo} /> },
    { key: "area", label: "Area", sort: (a) => a.area.name, render: (a) => <span className="text-sm">{a.area.name}</span> },
    { key: "agent", label: "Assigned agent", sort: (a) => a.agent?.name || "", render: (a) => <AgentCell agent={a.agent} />, hideOnMobile: isAgent },
    { key: "id", label: "EMI account", render: (a) => <div><LinkText href={`/accounts/view?id=${encodeURIComponent(a.id)}`}>{a.id}</LinkText><div className="max-w-[180px] truncate text-xs text-slate-500">{a.product.name}</div></div> },
    { key: "emis", label: "EMIs paid", align: "center", sort: (a) => a.overdueRows.length, render: (a) => <div><b>{a.instDone}/{a.rows.length}</b> <span className="text-xs text-slate-500">paid</span><div className="text-xs font-semibold text-red-600">{a.overdueRows.length} missed</div></div> },
    { key: "overdueAmt", label: "Due amount", align: "right", sort: (a) => a.overdueAmt, render: (a) => <span className="font-semibold text-red-600">{money(a.overdueAmt)}</span> },
    { key: "due", label: "Due date", sort: (a) => a.overdueRows[0]?.due || "", render: (a) => <div>{fmtDate(a.overdueRows[0]?.due)}<div className="text-xs text-slate-500">{a.overdueRows.length} instalment(s)</div></div> },
    { key: "daysOverdue", label: "Days overdue", align: "center", sort: (a) => a.daysOverdue, render: (a) => <Badge tone={BUCKET_TONE[AGE_BUCKETS.indexOf(ageBucket(a.daysOverdue))]}>{a.daysOverdue} days</Badge> },
    { key: "outstanding", label: "Total outstanding", align: "right", sort: (a) => a.outstanding, render: (a) => money(a.outstanding) },
    { key: "last", label: "Last payment", sort: (a) => a.lastPayment?.at || "", render: (a) => (a.lastPayment ? <div>{fmtDate(a.lastPayment.at)}<div className="text-xs text-slate-500">{money(a.lastPayment.amount)}</div></div> : <span className="text-slate-400">No payments</span>) },
    {
      key: "_actions", label: "Actions", stickyRight: true, align: "right", render: (a) => (
        <div className="flex justify-end gap-1">
          <IconButton title="View EMI account" href={`/accounts/view?id=${encodeURIComponent(a.id)}`}><Eye size={16} /></IconButton>
          {can("collection", "create") && (!isAgent || (!!scope.agentId && a.area.agentId === scope.agentId)) && <IconButton title="Collect payment" tone="primary" href={`/collection?account=${a.id}`}><Wallet size={16} /></IconButton>}
          <IconButton title="Send reminder (WhatsApp / SMS from your phone)" onClick={() => remind(a)}><MessageSquare size={16} /></IconButton>
        </div>
      ),
    },
  ];

  const exportCsv = () => downloadExcel(`overdue-accounts-${new Date().toISOString().slice(0, 10)}.csv`, [
    { label: "Customer", value: (a: AccountView) => a.customer.name }, { label: "Mobile", value: (a) => a.customer.mobile },
    { label: "Area", value: (a) => a.area.name }, { label: "Agent", value: (a) => a.agent?.name || "" },
    { label: "EMI Account", value: (a) => a.id }, { label: "Product", value: (a) => a.product.name },
    { label: "EMIs Paid", value: (a) => `${a.instDone}/${a.rows.length}` }, { label: "EMIs Missed", value: (a) => a.overdueRows.length },
    { label: "Due Amount", value: (a) => a.overdueAmt }, { label: "Oldest Due Date", value: (a) => a.overdueRows[0]?.due },
    { label: "Days Overdue", value: (a) => a.daysOverdue }, { label: "Ageing", value: (a) => ageBucket(a.daysOverdue) },
    { label: "Total Outstanding", value: (a) => a.outstanding }, { label: "Last Payment", value: (a) => a.lastPayment?.at.slice(0, 10) || "" },
  ], rows, ["Total", "", "", "", "", "", "", sum(rows, (a) => a.overdueRows.length), sum(rows, (a) => a.overdueAmt), "", "", "", sum(rows, (a) => a.outstanding), ""], { title: "Overdue EMI Accounts", subtitle: `As of ${fmtDate(today())}${filterNote ? ` · ${filterNote}` : ""}` });

  return (
    <>
      <PageHeader title={isAgent ? "Overdue Customers" : "Overdue Accounts"}
        subtitle={isAgent ? "Overdue customers in your assigned areas" : "Accounts with one or more instalments past the due date"}
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Collection Management" }, { label: "Overdue Accounts" }]}
        actions={<>
          <Button variant="secondary" icon={<Printer size={16} />} disabled={!rows.length} onClick={print}>Print report</Button>
          <ExportButtons onExcel={exportCsv} />
        </>} />

      <div className="mb-4"><DateFilter state={dr} presets={["all", "week", "month", "last30", "custom"]} /></div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Kpi label="Total overdue EMIs" value={num(emis)} sub={`in ${num(rows.length)} accounts`} icon={<ListChecks size={20} />} tone="amber" />
        <Kpi label="Total overdue amount" value={money(sum(rows, (a) => a.overdueAmt))} sub={`${money(sum(rows, (a) => a.outstanding))} total outstanding`} icon={<AlertTriangle size={20} />} tone="red" alert={rows.length > 0} />
      </div>

      <Card className="mt-5" bodyClass="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-4">
          <SearchInput value={q} onChange={setQ} placeholder="Search customer, mobile, account…" className="w-full sm:w-72" />
          <select className="input !w-auto" value={areaId} onChange={(e) => setAreaId(e.target.value)} aria-label="Filter by area">
            <option value="">All areas</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          {!isAgent && (
            <select className="input !w-auto" value={agentId} onChange={(e) => setAgentId(e.target.value)} aria-label="Filter by agent">
              <option value="">All agents</option>
              {db.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          )}
          <select className="input !w-auto" value={age} onChange={(e) => setAge(e.target.value)} aria-label="Filter by ageing">
            <option value="">All ageing</option>
            {AGE_BUCKETS.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <div className="ml-auto text-sm text-slate-500">{rows.length} accounts · <b className="text-red-600">{money(sum(rows, (a) => a.overdueAmt))}</b> overdue</div>
        </div>
        <DataTable columns={cols} rows={rows} rowKey={(a) => a.id} initialSort={{ key: "daysOverdue", dir: "desc" }}
          footer={<tr><td className="px-4 py-3" colSpan={4}>Total ({rows.length})</td><td className="px-4 py-3 text-center text-red-600">{sum(rows, (a) => a.overdueRows.length)} missed</td><td className="px-4 py-3 text-right text-red-600">{money(sum(rows, (a) => a.overdueAmt))}</td><td colSpan={2} /><td className="px-4 py-3 text-right">{money(sum(rows, (a) => a.outstanding))}</td><td colSpan={2} /></tr>} />
      </Card>
      <ReminderModal account={reminding} onClose={() => setReminding(null)} />
      {printing && (
        <AgentPrintSheet title={`Overdue EMI accounts – as of ${fmtDate(today())}`} rows={[...rows].sort((x, y) => y.daysOverdue - x.daysOverdue)} rowKey={(a) => a.id} account={(a) => a}
          filterNote={filterNote} unit="accounts" amount={(a) => a.overdueAmt}
          cols={[
            { label: "EMIs paid", cell: (a) => `${a.instDone}/${a.rows.length}` },
            { label: "Missed EMIs", cell: (a) => `${a.overdueRows.length} × ${money(a.inst)}` },
            { label: "Since", cell: (a) => fmtDate(a.overdueRows[0].due) },
            { label: "Days", right: true, cell: (a) => String(a.daysOverdue) },
            { label: "Overdue amount", right: true, cell: (a) => money(a.overdueAmt), total: true },
          ]} />
      )}
    </>
  );
}
