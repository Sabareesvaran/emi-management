"use client";
import { ArrowRight } from "lucide-react";
import { fixLink, useViewState } from "@/lib/nav";
import { useDB } from "@/lib/store";
import { byId, roleName } from "@/lib/selectors";
import type { Activity } from "@/lib/types";
import { fmtDate, fmtDT, inRange, match } from "@/lib/utils";
import { downloadExcel } from "@/lib/excel";
import { Avatar, Badge, Card, PageHeader, SearchInput } from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { DateFilter, ExportButtons, LinkText, useDateRange } from "@/components/common";

const CATS: Activity["category"][] = ["Customer", "Product", "Area", "Assignment", "EMI", "Plan", "Payment", "User", "Auth", "Settings"];
const CAT_TONE: Record<string, string> = { Customer: "violet", Product: "cyan", Area: "blue", Assignment: "orange", EMI: "blue", Plan: "cyan", Payment: "green", User: "violet", Auth: "slate", Settings: "amber" };

export function ActivityPage() {
  const db = useDB();
  const dr = useDateRange();
  const [q, setQ] = useViewState("q", "");
  const [cat, setCat] = useViewState("cat", "");
  const [userId, setUserId] = useViewState("userId", "");
  const { from, to, label } = dr.range;
  const rows = db.activities.filter((a) => inRange(a.at, from, to) && (!cat || a.category === cat) && (!userId || a.userId === userId) && match(q, a.action, a.record, a.prev, a.next));

  const cols: Column<Activity>[] = [
    { key: "at", label: "Date & time", render: (a) => <span className="text-xs">{fmtDT(a.at)}</span> },
    { key: "user", label: "User", sort: (a) => byId(db.users, a.userId)?.name || "", render: (a) => { const u = byId(db.users, a.userId); return <div className="flex items-center gap-2"><Avatar name={u?.name || "System"} size={26} /><div className="leading-tight"><div className="text-sm font-medium">{u?.name || "System"}</div><div className="text-[11px] text-slate-500">{roleName(db, u)}</div></div></div>; } },
    { key: "action", label: "Action", render: (a) => <span className="font-medium text-slate-800">{a.action}</span> },
    { key: "category", label: "Module", render: (a) => <Badge tone={CAT_TONE[a.category]} dot={false}>{a.category}</Badge> },
    { key: "record", label: "Related record", render: (a) => (a.link ? <LinkText href={fixLink(a.link)}>{a.record}</LinkText> : <span>{a.record}</span>) },
    {
      key: "change", label: "Previous → New value", className: "!whitespace-normal min-w-[220px]", sort: (a) => a.next || "",
      render: (a) => a.prev || a.next ? (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {a.prev && <span className="rounded bg-red-50 px-1.5 py-0.5 text-red-700 line-through decoration-red-300">{a.prev}</span>}
          {a.prev && a.next && <ArrowRight size={12} className="text-slate-400" />}
          {a.next && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-800">{a.next}</span>}
        </div>
      ) : <span className="text-slate-400">—</span>,
    },
  ];

  const exportCsv = () => downloadExcel(`activity-history-${from}-to-${to}.xlsx`, [
    { label: "Date & Time", value: (a: Activity) => a.at }, { label: "User", value: (a) => byId(db.users, a.userId)?.name || "System" },
    { label: "Action", value: (a) => a.action }, { label: "Module", value: (a) => a.category }, { label: "Record", value: (a) => a.record },
    { label: "Previous Value", value: (a) => a.prev || "" }, { label: "New Value", value: (a) => a.next || "" },
  ], rows, undefined, { title: "Activity History", subtitle: `${fmtDate(from)} to ${fmtDate(to)}` });

  return (
    <>
      <PageHeader title="Activity History" subtitle="Permanent audit trail of every important action"
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Administration" }, { label: "Activity History" }]}
        actions={<ExportButtons onExcel={exportCsv} />} />
      <Card bodyClass="p-0">
        <div className="space-y-3 border-b border-slate-100 p-4">
          <DateFilter state={dr} presets={["today", "week", "month", "last30", "custom"]} />
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={q} onChange={setQ} placeholder="Search action, record, values…" className="w-full sm:w-72" />
            <select className="input !w-auto" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Module"><option value="">All modules</option>{CATS.map((c) => <option key={c}>{c}</option>)}</select>
            <select className="input !w-auto" value={userId} onChange={(e) => setUserId(e.target.value)} aria-label="User"><option value="">All users</option>{db.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
            <span className="ml-auto text-sm text-slate-500">{rows.length} activities · {label}</span>
          </div>
        </div>
        <DataTable columns={cols} rows={rows} rowKey={(a) => a.id} pageSize={20} initialSort={{ key: "at", dir: "desc" }} />
      </Card>
    </>
  );
}
