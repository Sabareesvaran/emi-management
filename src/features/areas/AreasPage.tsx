"use client";
import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { Eye, MapPin, Pencil, Plus, Power, Trash2, UserCheck, Users, Wallet } from "lucide-react";
import { useDelete } from "@/components/useDelete";
import { useViewState } from "@/lib/nav";
import { useCan, useDB, useMe, useStore } from "@/lib/store";
import { areaStats, collectionToday, inScope, type AreaStats, areaDeleteError } from "@/lib/selectors";
import { match, money, sum, today } from "@/lib/utils";
import { downloadExcel } from "@/lib/excel";
import { Badge, Button, Card, IconButton, Kpi, PageHeader, SearchInput, toast, useConfirm } from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { AgentCell, ExportButtons, useScope } from "@/components/common";
import type { Area } from "@/lib/types";

export function AreasPage() {
  const db = useDB();
  const can = useCan();
  const me = useMe()!;
  const scope = useScope();
  const router = useRouter();
  const confirm = useConfirm();
  const setAreaStatus = useStore((s) => s.setAreaStatus);
  const deleteArea = useStore((s) => s.deleteArea);
  const del = useDelete();
  const [q, setQ] = useViewState("q", "");
  const [agent, setAgent] = useViewState("agent", "");
  const [status, setStatus] = useViewState("status", "");
  const T = today();
  const isAgent = me.role === "Agent";

  const all = useMemo(() => db.areas.filter((a) => inScope(scope, a.id)).map((a) => areaStats(db, a.id, T, T)), [db, scope, T]);
  const rows = all.filter((s) => match(q, s.area.id, s.area.code, s.area.name, s.area.description)
    && (!agent || s.area.agentId === agent) && (!status || s.area.status === status));
  // agent: what is left to collect today in each area (today's group – due today + missed earlier on the same weekday)
  const toCollect = useMemo(() => {
    const m = new Map<string, number>();
    if (isAgent) collectionToday(db).forEach((r) => m.set(r.account.customer.areaId, (m.get(r.account.customer.areaId) || 0) + r.toCollect));
    return m;
  }, [db, isAgent]);
  const agentsCovering = new Set(all.filter((s) => s.area.status === "Active").map((s) => s.area.agentId));

  const toggle = async (a: Area) => {
    const next = a.status === "Active" ? "Inactive" : "Active";
    const ok = await confirm({
      title: `${next === "Active" ? "Activate" : "Deactivate"} area?`,
      message: next === "Inactive" ? <>Deactivating <b>{a.name}</b> stops new customer registrations in this area. Areas that still have customers cannot be deactivated.</> : <>Activate <b>{a.name}</b> for customer registration and collections.</>,
      confirmText: next === "Active" ? "Activate" : "Deactivate", tone: next === "Inactive" ? "danger" : "primary",
    });
    if (!ok) return;
    const r = setAreaStatus(a.id, next);
    if (r.ok) toast.success(`${a.name} is now ${next.toLowerCase()}.`); else toast.error(r.error);
  };

  const cols: Column<AreaStats>[] = [
    // an agent sees only their own areas: no Area ID / agent columns, and what is left to collect today
    ...(isAgent ? [] : [{ key: "id", label: "Area ID", sort: (s: AreaStats) => s.area.id, render: (s: AreaStats) => <span className="font-medium text-slate-800">{s.area.id}</span> }]),
    { key: "code", label: "Area code", sort: (s) => s.area.code, render: (s) => <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">{s.area.code}</span> },
    { key: "name", label: "Area name", sort: (s) => s.area.name, render: (s) => <div className="leading-tight"><div className="font-medium text-slate-800">{s.area.name}</div><div className="max-w-[220px] truncate text-xs text-slate-500">{s.area.description}</div></div> },
    ...(isAgent ? [] : [{ key: "agent", label: "Assigned agent", sort: (s: AreaStats) => s.agent?.name || "", render: (s: AreaStats) => <AgentCell agent={s.agent} /> }]),
    { key: "customers", label: "Customers", align: "right" },
    { key: "activeAccounts", label: "Active EMI", align: "right" },
    { key: "overdueAccounts", label: "Overdue", align: "right", render: (s) => (s.overdueAccounts ? <div className="leading-tight text-red-600"><div className="font-medium">{s.overdueAccounts}</div><div className="text-xs">{money(s.overdueAmt)}</div></div> : <span className="text-slate-400">0</span>) },
    { key: "outstanding", label: "Outstanding", align: "right", render: (s) => money(s.outstanding) },
    isAgent
      ? { key: "toCollect", label: "To collect today", align: "right", sort: (s) => toCollect.get(s.area.id) || 0, render: (s) => <span className="font-medium">{money(toCollect.get(s.area.id) || 0)}</span> }
      : { key: "expected", label: "Today expected", align: "right", render: (s) => money(s.expected) },
    { key: "collected", label: "Today collected", align: "right", render: (s) => <span className="font-medium text-emerald-700">{money(s.collected)}</span> },
    { key: "status", label: "Status", stickyRight: true, sort: (s) => s.area.status, render: (s) => <Badge>{s.area.status}</Badge> },
    {
      key: "_a", label: "Actions", stickyRight: true, align: "right", render: (s) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {isAgent && <Button size="sm" variant="outline" href={`/collection?area=${s.area.id}`}>Collect</Button>}
          <IconButton title="View area" href={`/areas/view?id=${encodeURIComponent(s.area.id)}`}><Eye size={16} /></IconButton>
          {can("areas", "edit") && <IconButton title="Edit area" tone="primary" href={`/areas/edit?id=${encodeURIComponent(s.area.id)}`}><Pencil size={16} /></IconButton>}
          {can("areas", "edit") && <IconButton title={s.area.status === "Active" ? "Deactivate" : "Activate"} tone={s.area.status === "Active" ? "danger" : "primary"} onClick={() => toggle(s.area)}><Power size={16} /></IconButton>}
          {can("areas", "delete") && <IconButton title={s.customers ? "Has customers – cannot be deleted" : "Delete area"} tone="danger"
            onClick={() => del({ noun: "area", name: s.area.name, block: areaDeleteError(db, s.area.id), run: () => deleteArea(s.area.id) })}><Trash2 size={16} /></IconButton>}
        </div>
      ),
    },
  ];

  const exportXls = () => downloadExcel(`areas-${today()}.xlsx`, [
    { label: "Area ID", value: (s: AreaStats) => s.area.id }, { label: "Code", value: (s) => s.area.code }, { label: "Name", value: (s) => s.area.name },
    { label: "Agent", value: (s) => s.agent?.name || "" }, { label: "Customers", value: (s) => s.customers },
    { label: "Active EMI", value: (s) => s.activeAccounts }, { label: "Overdue accounts", value: (s) => s.overdueAccounts }, { label: "Overdue amount", value: (s) => s.overdueAmt }, { label: "Outstanding", value: (s) => s.outstanding }, { label: "Today expected", value: (s) => s.expected },
    { label: "Today collected", value: (s) => s.collected }, { label: "Status", value: (s) => s.area.status },
  ], rows, undefined, { title: "Areas" });

  return (
    <>
      <PageHeader title={isAgent ? "My Areas" : "Areas"} subtitle={isAgent ? "Collection areas assigned to you" : "Collection areas, their agents and performance"}
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Customer Management" }, { label: isAgent ? "My Areas" : "Areas" }]}
        actions={<>
          {!isAgent && <ExportButtons onExcel={exportXls} />}
          {can("areas", "create") && <Button icon={<Plus size={16} />} href="/areas/new">Create area</Button>}
        </>} />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={isAgent ? "My areas" : "Total areas"} value={all.length} sub={`${all.filter((s) => s.area.status === "Active").length} active`} icon={<MapPin size={20} />} />
        <Kpi label="Customers" value={sum(all, (s) => s.customers)} sub={`${sum(all, (s) => s.activeAccounts)} active EMI accounts`} icon={<Users size={20} />} tone="violet" />
        <Kpi label="Outstanding" value={money(sum(all, (s) => s.outstanding))} sub={`${sum(all, (s) => s.overdueAccounts)} overdue accounts`} icon={<Wallet size={20} />} tone="amber" />
        {isAgent
          ? <Kpi label="Today collected / expected" value={money(sum(all, (s) => s.collected))} sub={`of ${money(sum(all, (s) => s.expected))}`} icon={<Wallet size={20} />} tone="green" />
          : <Kpi label="Collection agents" value={agentsCovering.size} sub="covering the active areas" icon={<UserCheck size={20} />} tone="green" />}
      </div>

      <Card bodyClass="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-4">
          <SearchInput value={q} onChange={setQ} placeholder="Search area name or code…" className="w-full sm:w-64" />
          {!isAgent && (
            <select className="input !w-auto" value={agent} onChange={(e) => setAgent(e.target.value)} aria-label="Agent">
              <option value="">All agents</option>{db.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          )}
          <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option><option>Active</option><option>Inactive</option></select>
        </div>
        <DataTable columns={cols} rows={rows} rowKey={(s) => s.area.id} onRowClick={(s) => router.push(`/areas/view?id=${encodeURIComponent(s.area.id)}`)}
          footer={<tr className="text-sm"><td className="px-4 py-3" colSpan={isAgent ? 2 : 4}>Total ({rows.length} areas)</td>
            <td className="px-4 py-3 text-right">{sum(rows, (s) => s.customers)}</td><td className="px-4 py-3 text-right">{sum(rows, (s) => s.activeAccounts)}</td>
            <td className="px-4 py-3 text-right text-red-600">{sum(rows, (s) => s.overdueAccounts)}</td>
            <td className="px-4 py-3 text-right">{money(sum(rows, (s) => s.outstanding))}</td><td className="px-4 py-3 text-right">{money(isAgent ? sum(rows, (s) => toCollect.get(s.area.id) || 0) : sum(rows, (s) => s.expected))}</td>
            <td className="px-4 py-3 text-right">{money(sum(rows, (s) => s.collected))}</td><td colSpan={2} /></tr>} />
      </Card>

    </>
  );
}
