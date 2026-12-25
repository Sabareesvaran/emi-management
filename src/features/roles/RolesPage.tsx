"use client";
/* Roles & Permissions: every role, how many users have it and how many pages it can open. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useViewState } from "@/lib/nav";
import { useCan, useDB, useStore } from "@/lib/store";
import { MODULES } from "@/lib/permissions";
import { KIND_LABEL, type RoleDef } from "@/lib/types";
import { match } from "@/lib/utils";
import { Badge, Button, Card, IconButton, PageHeader, SearchInput, toast, useConfirm } from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { RoleForm } from "./RoleForm";

export function RolesPage() {
  const db = useDB();
  const can = useCan();
  const router = useRouter();
  const confirm = useConfirm();
  const deleteRole = useStore((s) => s.deleteRole);
  const [q, setQ] = useViewState("q", "");
  const [editing, setEditing] = useState<RoleDef | "new" | null>(null);

  const usersOf = (r: RoleDef) => db.users.filter((u) => !u.deletedAt && (u.roleId || u.role) === r.id).length;
  const pagesOf = (r: RoleDef) => MODULES.filter((m) => db.perms[r.id]?.[m.key]?.includes("view")).length;
  const rows = db.roles.filter((r) => match(q, r.name, r.description, KIND_LABEL[r.kind]));

  const remove = async (r: RoleDef) => {
    const n = usersOf(r);
    if (n) return toast.error(`${n} user${n === 1 ? " has" : "s have"} the role ${r.name}. Move them to another role first (Users → Edit).`);
    const ok = await confirm({ title: "Delete role?", message: <>The role <b>{r.name}</b> and its permissions will be deleted. This cannot be undone.</>, confirmText: "Delete role", tone: "danger" });
    if (!ok) return;
    const res = deleteRole(r.id);
    if (res.ok) toast.success(`Role ${r.name} deleted.`); else toast.error(res.error);
  };

  const cols: Column<RoleDef>[] = [
    { key: "name", label: "Role", render: (r) => (
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-primary"><ShieldCheck size={16} /></span>
        <div className="leading-tight"><div className="font-medium text-slate-800">{r.name} {r.builtIn && <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-500">Built-in</span>}</div>
          <div className="max-w-[340px] truncate text-xs text-slate-500">{r.description || "—"}</div></div>
      </div>
    ) },
    { key: "kind", label: "Works like", sort: (r) => r.kind, render: (r) => <Badge tone={r.kind === "Admin" ? "violet" : r.kind === "Agent" ? "cyan" : "blue"}>{KIND_LABEL[r.kind]}</Badge> },
    { key: "users", label: "Users", align: "right", sort: usersOf, render: (r) => usersOf(r) },
    { key: "pages", label: "Pages", align: "right", sort: pagesOf, render: (r) => <span>{pagesOf(r)} <span className="text-xs text-slate-400">of {MODULES.length}</span></span> },
    {
      key: "_a", label: "Actions", stickyRight: true, align: "right", render: (r) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" variant="outline" href={`/roles/view?id=${encodeURIComponent(r.id)}`} icon={r.id === "Admin" ? <Lock size={13} /> : undefined}>{r.id === "Admin" ? "View access" : "Page access"}</Button>
          {can("roles", "edit") && <IconButton title="Edit role" onClick={() => setEditing(r)}><Pencil size={16} /></IconButton>}
          {can("roles", "delete") && !r.builtIn && <IconButton title="Delete role" tone="danger" onClick={() => void remove(r)}><Trash2 size={16} /></IconButton>}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="Roles & Permissions" subtitle="Create roles and choose which pages each role can open"
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Administration" }, { label: "Roles & Permissions" }]}
        actions={can("roles", "create") && <Button icon={<Plus size={16} />} onClick={() => setEditing("new")}>Create role</Button>} />
      <Card bodyClass="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-4">
          <SearchInput value={q} onChange={setQ} placeholder="Search roles…" className="w-full sm:w-72" />
          <span className="ml-auto text-sm text-slate-500">{rows.length} roles</span>
        </div>
        <DataTable columns={cols} rows={rows} rowKey={(r) => r.id} onRowClick={(r) => router.push(`/roles/view?id=${encodeURIComponent(r.id)}`)} />
      </Card>
      <p className="mt-3 text-xs text-slate-500"><b>Works like</b> decides what data a role sees: office roles see everything, collection agent roles see only their assigned areas. The page access decides which pages and actions it gets.</p>
      {editing && <RoleForm role={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
