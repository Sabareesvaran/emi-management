"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Pencil, Plus, Power, UserCheck, Users, Wallet, CalendarClock } from "lucide-react";
import { useViewState } from "@/lib/nav";
import { useCan, useDB, useStore } from "@/lib/store";
import { agentStats, byId, type AgentStats } from "@/lib/selectors";
import type { Agent } from "@/lib/types";
import { fmtDate, match, money, phone, sum, today } from "@/lib/utils";
import { downloadExcel } from "@/lib/excel";
import { Badge, Button, Card, Field, IconButton, Kpi, Modal, PageHeader, Progress, SearchInput, mobileRule, req, toast, useConfirm, useForm } from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { AgentCell, ExportButtons } from "@/components/common";
import { TempPasswordModal } from "@/features/users/UsersPage";

export function AgentsPage() {
  const db = useDB();
  const can = useCan();
  const router = useRouter();
  const confirm = useConfirm();
  const setUserStatus = useStore((s) => s.setUserStatus);
  const [q, setQ] = useViewState("q", "");
  const [status, setStatus] = useViewState("status", "");
  const [edit, setEdit] = useState<Agent | "new" | null>(null);
  const T = today();

  // agents whose login was deleted are left out (their history stays on receipts and reports)
  const all = useMemo(() => db.agents.filter((a) => !byId(db.users, a.userId)?.deletedAt).map((a) => agentStats(db, a.id, T, T)), [db, T]);
  const rows = all.filter((r) => match(q, r.agent.id, r.agent.name, r.agent.mobile, r.user?.username, r.areas.map((a) => a.name).join(" ")) && (!status || r.agent.status === status));

  const toggle = async (a: Agent) => {
    const next = a.status === "Active" ? "Inactive" : "Active";
    const areas = db.areas.filter((x) => x.agentId === a.id);
    const ok = await confirm({
      title: `${next === "Active" ? "Activate" : "Deactivate"} ${a.name}?`,
      message: next === "Inactive"
        ? <>The agent will no longer be able to log in.{areas.length ? <> They still hold <b>{areas.map((x) => x.code).join(", ")}</b> – reassign these areas so customers keep a field collector.</> : null}</>
        : <>The agent will be able to log in again.</>,
      confirmText: next === "Active" ? "Activate" : "Deactivate", tone: next === "Inactive" ? "danger" : "primary",
    });
    if (!ok) return;
    const r = setUserStatus(a.userId, next);
    if (r.ok) toast.success(`${a.name} is now ${next.toLowerCase()}.`); else toast.error(r.error);
  };

  const cols: Column<AgentStats>[] = [
    { key: "id", label: "Agent ID", sort: (r) => r.agent.id, render: (r) => <span className="font-medium text-slate-800">{r.agent.id}</span> },
    { key: "name", label: "Agent name", sort: (r) => r.agent.name, render: (r) => <AgentCell agent={r.agent} /> },
    { key: "mobile", label: "Mobile", sort: (r) => r.agent.mobile, render: (r) => phone(r.agent.mobile) },
    { key: "address", label: "Address", sort: (r) => r.agent.address, render: (r) => <span className="block max-w-[220px] truncate" title={r.agent.address}>{r.agent.address || "—"}</span>, hideOnMobile: true },
    { key: "username", label: "Username", sort: (r) => r.user?.username || "", render: (r) => <span className="font-mono text-xs">{r.user?.username}</span> },
    { key: "areas", label: "Assigned areas", sort: (r) => r.areas.length, render: (r) => r.areas.length ? <div className="flex flex-wrap gap-1">{r.areas.map((a) => <Link key={a.id} href={`/areas/view?id=${encodeURIComponent(a.id)}`} onClick={(e) => e.stopPropagation()} className="rounded bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-700" title={a.name}>{a.code}</Link>)}</div> : <Badge tone="slate">None</Badge> },
    { key: "joinDate", label: "Joining date", sort: (r) => r.agent.joinDate, render: (r) => fmtDate(r.agent.joinDate) },
    { key: "target", label: "Today target", align: "right", render: (r) => money(r.target) },
    { key: "collected", label: "Today collected", align: "right", render: (r) => <span className="font-medium text-emerald-700">{money(r.collected)}</span> },
    { key: "status", label: "Status", stickyRight: true, sort: (r) => r.agent.status, render: (r) => <Badge>{r.agent.status}</Badge> },
    {
      key: "_a", label: "Actions", stickyRight: true, align: "right", render: (r) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <IconButton title="View dashboard" href={`/agents/view?id=${encodeURIComponent(r.agent.id)}`}><Eye size={16} /></IconButton>
          {can("agents", "edit") && <IconButton title="Edit" tone="primary" onClick={() => setEdit(r.agent)}><Pencil size={16} /></IconButton>}
          {can("agents", "edit") && <IconButton title={r.agent.status === "Active" ? "Deactivate" : "Activate"} tone={r.agent.status === "Active" ? "danger" : "primary"} onClick={() => toggle(r.agent)}><Power size={16} /></IconButton>}
        </div>
      ),
    },
  ];

  const exportXls = () => downloadExcel(`collection-agents-${today()}.xlsx`, [
    { label: "Agent ID", value: (r: AgentStats) => r.agent.id }, { label: "Name", value: (r) => r.agent.name }, { label: "Mobile", value: (r) => r.agent.mobile },
    { label: "Username", value: (r) => r.user?.username }, { label: "Areas", value: (r) => r.areas.map((a) => a.code).join(" ") }, { label: "Joining date", value: (r) => r.agent.joinDate },
    { label: "Customers", value: (r) => r.customers }, { label: "Outstanding", value: (r) => r.outstanding }, { label: "Today target", value: (r) => r.target },
    { label: "Today collected", value: (r) => r.collected }, { label: "Status", value: (r) => r.agent.status },
  ], rows, undefined, { title: "Collection Agents" });

  const active = all.filter((r) => r.agent.status === "Active");
  const target = sum(active, (r) => r.target), coll = sum(active, (r) => r.collected);
  return (
    <>
      <PageHeader title="Collection Agents" subtitle="Field staff, their areas and today's collection status"
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Collection Management" }, { label: "Collection Agents" }]}
        actions={<>
          <ExportButtons onExcel={exportXls} />
          {can("agents", "create") && <Button icon={<Plus size={16} />} onClick={() => setEdit("new")}>Add agent</Button>}
        </>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Active agents" value={active.length} sub={`${all.length} total`} icon={<UserCheck size={20} />} />
        <Kpi label="Customers covered" value={sum(active, (r) => r.customers)} icon={<Users size={20} />} tone="violet" />
        <Kpi label="Today's target" value={money(target)} sub="Instalments due in assigned areas" icon={<CalendarClock size={20} />} tone="slate" />
        <Kpi label="Collected by agents today" value={money(coll)} sub={<span className="flex items-center gap-2"><span className="w-20"><Progress value={target ? (coll / target) * 100 : 0} /></span>{target ? Math.round((coll / target) * 100) : 0}%</span>} icon={<Wallet size={20} />} tone="green" />
      </div>
      <Card bodyClass="p-0">
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-4">
          <SearchInput value={q} onChange={setQ} placeholder="Search agent, mobile, area…" className="w-full sm:w-72" />
          <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option><option>Active</option><option>Inactive</option></select>
        </div>
        <DataTable columns={cols} rows={rows} rowKey={(r) => r.agent.id} onRowClick={(r) => router.push(`/agents/view?id=${encodeURIComponent(r.agent.id)}`)} />
      </Card>
      {edit && <AgentForm agent={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

/** `onSaved` gets a new agent's id (used to select it in the area form); `initialName` prefills the name. */
export function AgentForm({ agent, onClose, onSaved, initialName }: { agent?: Agent; onClose: () => void; onSaved?: (id: string) => void; initialName?: string }) {
  const db = useDB();
  const saveAgent = useStore((s) => s.saveAgent);
  const user = byId(db.users, agent?.userId);
  const [created, setCreated] = useState<{ name: string; username: string; pw: string } | null>(null);
  const f = useForm({
    name: agent?.name || initialName || "", mobile: agent?.mobile || "", address: agent?.address || "", username: user?.username || "",
    joinDate: agent?.joinDate || today(), status: agent?.status || "Active",
  });
  const v = f.values;
  const save = () => {
    const ok = f.validate({
      name: req("Agent name"), mobile: mobileRule(true), joinDate: req("Joining date"),
      username: (x) => (!String(x).trim() ? "Username is required" : !/^[a-z0-9._]{3,}$/i.test(String(x)) ? "At least 3 letters/numbers, no spaces" : undefined),
    });
    if (!ok) return;
    const r = saveAgent({ name: v.name.trim(), mobile: v.mobile.trim(), address: v.address.trim(), username: v.username.trim().toLowerCase(), joinDate: v.joinDate, status: v.status as Agent["status"] }, agent?.id);
    if (!r.ok) { f.setErrors({ username: r.error }); toast.error(r.error); return; }
    if (agent) { toast.success(`${v.name} updated.`); onClose(); return; }
    onSaved?.(r.id);
    const st = useStore.getState().db;
    const pw = byId(st.users, byId(st.agents, r.id)?.userId)?.password || "";
    setCreated({ name: `${v.name} (${r.id})`, username: v.username.trim().toLowerCase(), pw });
  };
  const inp = (k: keyof typeof v) => `input ${f.errors[k] ? "invalid" : ""}`;
  if (created) return <TempPasswordModal title="Collection agent created" {...created} onClose={onClose} />;
  return (
    <Modal open onClose={onClose} dirty={f.dirty} title={agent ? `Edit agent · ${agent.id}` : "Add collection agent"} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save}>{agent ? "Save changes" : "Create agent"}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Agent name" required error={f.errors.name}><input className={inp("name")} value={v.name} onChange={(e) => f.set("name", e.target.value)} /></Field>
        <Field label="Mobile number" required error={f.errors.mobile}><input className={inp("mobile")} inputMode="numeric" maxLength={10} value={v.mobile} onChange={(e) => f.set("mobile", e.target.value.replace(/\D/g, ""))} placeholder="10-digit mobile" /></Field>
        <Field label="Address" className="sm:col-span-2"><textarea className="input" rows={2} value={v.address} onChange={(e) => f.set("address", e.target.value)} /></Field>
        <Field label="Login username" required error={f.errors.username} hint={agent ? undefined : "A login account with role Collection Agent is created with a temporary password, shown after saving."}><input className={inp("username")} value={v.username} onChange={(e) => f.set("username", e.target.value)} /></Field>
        <Field label="Joining date" required error={f.errors.joinDate}><input type="date" className={inp("joinDate")} value={v.joinDate} onChange={(e) => f.set("joinDate", e.target.value)} /></Field>
        <Field label="Account status"><select className="input" value={v.status} onChange={(e) => f.set("status", e.target.value as Agent["status"])}><option>Active</option><option>Inactive</option></select></Field>
        {agent && (
          <Field label="Assigned areas" hint="Set when creating an area, or with “Change agent” on the area page.">
            <div className="input bg-slate-50">{db.areas.filter((a) => a.agentId === agent.id).map((a) => a.code).join(", ") || "None"}</div>
          </Field>
        )}
      </div>
    </Modal>
  );
}
