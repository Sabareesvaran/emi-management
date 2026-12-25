"use client";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { Eye, FilePlus2, FileText, Pencil, Trash2, UserCheck, UserPlus, Users } from "lucide-react";
import { useDelete } from "@/components/useDelete";
import { useViewState } from "@/lib/nav";
import { useCan, useDB, useStore } from "@/lib/store";
import { customerViews, inScope, type CustomerView, customerDeleteError } from "@/lib/selectors";
import { maskAadhaar, match, money, phone, today } from "@/lib/utils";
import { downloadExcel } from "@/lib/excel";
import { Badge, Button, Card, IconButton, Kpi, PageHeader, SearchInput } from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { AgentCell, CustomerCell, ExportButtons, useScope } from "@/components/common";

export function CustomerList() {
  const db = useDB();
  const can = useCan();
  const scope = useScope();
  const router = useRouter();
  const del = useDelete();
  const deleteCustomer = useStore((s) => s.deleteCustomer);
  const [q, setQ] = useViewState("q", "");
  const [areaIds, setAreaIds] = useViewState<string[]>("areaIds", []); // empty = all areas
  const [agentIds, setAgentIds] = useViewState<string[]>("agentIds", []); // empty = all agents
  const [status, setStatus] = useViewState("status", "");
  const isAgent = scope.role === "Agent";

  const all = useMemo(() => customerViews(db).filter((c) => inScope(scope, c.areaId)), [db, scope]);
  const rows = useMemo(() => all.filter((c) =>
    match(q, c.id, c.name, c.mobile, c.altMobile, c.address, c.landmark, c.pan, c.aadhaar) &&
    (areaIds.length === 0 || areaIds.includes(c.areaId)) &&
    (agentIds.length === 0 || agentIds.includes(c.area.agentId)) &&
    (!status || c.statusLabel === status)
  ), [all, q, areaIds, agentIds, status]);
  const areaOptions = db.areas.filter((a) => inScope(scope, a.id)).map((a) => ({ value: a.id, label: a.name, hint: a.code }));
  const agentOptions = db.agents.map((a) => ({ value: a.id, label: a.name }));
  const filtered = rows.length !== all.length;
  const stats = useMemo(() => {
    const active = all.filter((c) => c.status === "Active").length;
    const withEmi = all.filter((c) => c.activeCount > 0);
    return { total: all.length, active, inactive: all.length - active, withEmi: withEmi.length, emis: withEmi.reduce((n, c) => n + c.activeCount, 0) };
  }, [all]);

  const cols: Column<CustomerView>[] = [
    { key: "id", label: "Customer ID", render: (c) => <span className="font-mono text-xs text-slate-600">{c.id}</span> },
    { key: "name", label: "Customer name", render: (c) => <CustomerCell id={c.id} name={c.name} sub={c.email || c.landmark} photo={c.photo} /> },
    { key: "mobile", label: "Mobile number", render: (c) => phone(c.mobile) },
    { key: "address", label: "Address", hideOnMobile: true, render: (c) => <span className="block max-w-[220px] truncate" title={c.address}>{c.address}</span> },
    { key: "area", label: "Area", sort: (c) => c.area.name, render: (c) => <span><span className="font-medium">{c.area.code}</span> <span className="text-xs text-slate-500">{c.area.name.replace(/^Area \w – /, "")}</span></span> },
    { key: "agent", label: "Collection agent", sort: (c) => c.agent?.name || "", render: (c) => <AgentCell agent={c.agent} /> },
    { key: "activeCount", label: "EMI accounts", align: "center", sort: (c) => c.accounts.length, render: (c) => <span>{c.activeCount}<span className="text-slate-400"> / {c.accounts.length}</span></span> },
    { key: "outstanding", label: "Outstanding", align: "right", render: (c) => <span className="font-medium">{money(c.outstanding)}</span> },
    { key: "statusLabel", label: "Status", stickyRight: true, render: (c) => <Badge>{c.statusLabel}</Badge> },
    {
      key: "_actions", label: "Actions", align: "right", stickyRight: true, render: (c) => (
        <div className="flex justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
          <IconButton title="View profile" href={`/customers/view?id=${encodeURIComponent(c.id)}`}><Eye size={16} /></IconButton>
          {can("customers", "edit") && <IconButton title="Edit customer" href={`/customers/edit?id=${encodeURIComponent(c.id)}`}><Pencil size={16} /></IconButton>}
          {can("accounts", "create") && c.status === "Active" && <IconButton title="New EMI account" tone="primary" href={`/accounts/new?customer=${c.id}`}><FilePlus2 size={16} /></IconButton>}
          {can("customers", "delete") && <IconButton title={c.accounts.length ? "Has EMI accounts – cannot be deleted" : "Delete customer"} tone="danger"
            onClick={() => del({ noun: "customer", name: c.name, block: customerDeleteError(db, c.id), run: () => deleteCustomer(c.id) })}><Trash2 size={16} /></IconButton>}
        </div>
      ),
    },
  ];

  const exportCsv = () => downloadExcel(`customers-${today()}.xlsx`, [
    { label: "Customer ID", value: (c: CustomerView) => c.id }, { label: "Name", value: (c) => c.name }, { label: "Mobile", value: (c) => c.mobile },
    { label: "Aadhaar", value: (c) => maskAadhaar(c.aadhaar) }, { label: "PAN", value: (c) => c.pan },
    { label: "Door No", value: (c) => c.doorNo }, { label: "Street", value: (c) => c.street }, { label: "Landmark", value: (c) => c.landmark },
    { label: "Village / Town", value: (c) => c.town }, { label: "Taluk", value: (c) => c.taluk }, { label: "District", value: (c) => c.district },
    { label: "PIN Code", value: (c) => c.pincode }, { label: "Area", value: (c) => c.area.name }, { label: "Agent", value: (c) => c.agent?.name || "" },
    { label: "EMI accounts", value: (c) => c.accounts.length }, { label: "Outstanding", value: (c) => c.outstanding }, { label: "Status", value: (c) => c.statusLabel },
  ], rows, undefined, { title: "Customers" });

  return (
    <>
      <PageHeader title={isAgent ? "My Customers" : "Customers"} subtitle={isAgent ? "Customers in your assigned areas" : filtered ? `Showing ${rows.length} of ${all.length} customers · Excel export includes only these` : `${all.length} registered customers`}
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Customer Management" }, { label: "Customers" }]}
        actions={<>
          {!isAgent && <ExportButtons onExcel={exportCsv} />}
          {can("customers", "create") && <Button href="/customers/new" icon={<UserPlus size={16} />}>Register customer</Button>}
        </>} />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Kpi label="Total customers" value={stats.total} sub="Registered" icon={<Users size={20} />} tone="blue" />
        <Kpi label="Active customers" value={stats.active} sub={`${stats.inactive} inactive`} icon={<UserCheck size={20} />} tone="green" />
        <Kpi label="Customers with active EMI" value={stats.withEmi} sub={`${stats.emis} ongoing EMI account${stats.emis === 1 ? "" : "s"}`} icon={<FileText size={20} />} tone="violet" />
      </div>
      <Card bodyClass="p-0">
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <SearchInput value={q} onChange={setQ} placeholder="Search name, mobile, ID, address, PAN, Aadhaar…" className="lg:col-span-2" />
          <MultiSelect options={areaOptions} value={areaIds} onChange={setAreaIds} allLabel="All areas" noun="areas"
            searchable searchPlaceholder="Search area or code…" />
          {!isAgent ? (
            <MultiSelect options={agentOptions} value={agentIds} onChange={setAgentIds} allLabel="All agents" noun="agents"
              searchable searchPlaceholder="Search agent…" />
          ) : <div className="hidden lg:block" />}
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
            <option value="">All statuses</option>
            {["Active", "Overdue", "No active EMI", "Inactive"].map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <DataTable columns={cols} rows={rows} rowKey={(c) => c.id} onRowClick={(c) => router.push(`/customers/view?id=${encodeURIComponent(c.id)}`)} initialSort={{ key: "id", dir: "desc" }}
          highlight={(c) => c.statusLabel === "Overdue" && "bg-red-50/30"} />
      </Card>
    </>
  );
}
