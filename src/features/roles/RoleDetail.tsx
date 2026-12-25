"use client";
/* One role: its users and its page access (tick the actions per page; changes apply at once). */
import { Fragment, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Lock, Pencil } from "lucide-react";
import { useCan, useDB, useStore } from "@/lib/store";
import { MODULES, NAV_GROUPS } from "@/lib/permissions";
import { KIND_LABEL, type PermAction } from "@/lib/types";
import { Alert, Avatar, Badge, Button, Card, Empty, PageHeader } from "@/components/ui";
import { cx } from "@/lib/utils";
import { KIND_HELP, RoleForm } from "./RoleForm";

const ACTION_LABEL: Record<PermAction, string> = { view: "View", create: "Create", edit: "Edit", delete: "Delete" };

export function RoleDetail() {
  const id = useSearchParams().get("id") || "";
  const db = useDB();
  const can = useCan();
  const { togglePerm, setModulePerms } = useStore.getState();
  const [editing, setEditing] = useState(false);
  const role = db.roles.find((r) => r.id === decodeURIComponent(id));
  const crumbs = [{ label: "Home", href: "/dashboard" }, { label: "Administration" }, { label: "Roles & Permissions", href: "/roles" }, { label: role?.name || id }];
  if (!role) return <><PageHeader title="Role not found" crumbs={crumbs} /><Card><Empty title={`No role with ID ${id}`} action={<Button href="/roles">All roles</Button>} /></Card></>;

  const perms = db.perms[role.id] || {};
  const locked = role.id === "Admin" || !can("roles", "edit");
  const users = db.users.filter((u) => !u.deletedAt && (u.roleId || u.role) === role.id);
  // scope note per page, from the built-in role this one works like
  const scope = (key: string) => MODULES.find((m) => m.key === key)?.scope[role.kind];
  const pages = MODULES.filter((m) => perms[m.key]?.includes("view")).length;

  return (
    <>
      <PageHeader title={role.name} subtitle={role.description || `Works like ${KIND_LABEL[role.kind]}`} crumbs={crumbs}
        actions={can("roles", "edit") && <Button variant="secondary" icon={<Pencil size={16} />} onClick={() => setEditing(true)}>Edit role</Button>} />

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5">
          <Card title="About this role">
            <dl className="space-y-3 text-sm">
              <div><dt className="text-xs text-slate-500">Works like</dt><dd className="mt-0.5"><Badge tone={role.kind === "Admin" ? "violet" : role.kind === "Agent" ? "cyan" : "blue"}>{KIND_LABEL[role.kind]}</Badge> {role.builtIn && <span className="ml-1 text-xs text-slate-500">· built-in</span>}</dd>
                <dd className="mt-1 text-xs text-slate-500">{KIND_HELP[role.kind]}</dd></div>
              <div><dt className="text-xs text-slate-500">Page access</dt><dd className="mt-0.5 font-medium">{pages} of {MODULES.length} pages</dd></div>
            </dl>
          </Card>
          <Card title={`Users with this role (${users.length})`} bodyClass="p-0" actions={<Button size="sm" variant="ghost" href="/users">Users</Button>}>
            <ul className="thin-scroll max-h-80 divide-y divide-slate-100 overflow-y-auto">
              {users.map((u) => (
                <li key={u.id} className="flex items-center gap-2.5 px-5 py-2.5 text-sm">
                  <Avatar name={u.name} size={28} src={u.photo} />
                  <div className="min-w-0 flex-1"><div className="truncate font-medium">{u.name}</div><div className="text-xs text-slate-500">@{u.username}</div></div>
                  <Badge>{u.status}</Badge>
                </li>
              ))}
              {!users.length && <li className="px-5 py-6 text-center text-sm text-slate-400">No users have this role yet</li>}
            </ul>
          </Card>
        </div>

        <Card title="Page access" subtitle={locked && role.id === "Admin" ? "Administrator access is locked to prevent lock-out" : "Tick what this role can do on each page – changes apply immediately"} className="xl:col-span-2" bodyClass="p-0"
          actions={role.id === "Admin" && <Lock size={16} className="text-slate-400" />}>
          <div className="thin-scroll overflow-x-auto">
            <table className="w-full min-w-[620px] text-sm">
              <thead><tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2.5">Page</th><th className="px-4 py-2.5">Allowed actions</th>{!locked && <th className="px-4 py-2.5 text-right">Quick set</th>}
              </tr></thead>
              <tbody>
                {NAV_GROUPS.map((g) => (
                  <Fragment key={g}>
                    <tr className="bg-slate-50/70"><td colSpan={3} className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{g}</td></tr>
                    {MODULES.filter((m) => m.group === g).map((m) => {
                      const list = perms[m.key] || [];
                      return (
                        <tr key={m.key} className={cx("border-b border-slate-100", !list.length && "text-slate-400")}>
                          <td className="px-4 py-3"><div className={cx("font-medium", list.length ? "text-slate-800" : "text-slate-400")}>{m.label}</div>
                            <div className="text-[11px] text-slate-400">{list.length ? scope(m.key) || "All" : "No access"}</div></td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-x-4 gap-y-1">
                              {m.actions.map((a) => (
                                <label key={a} className={cx("inline-flex items-center gap-1.5 text-xs", locked ? "text-slate-400" : "cursor-pointer text-slate-700")}>
                                  <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={list.includes(a)} disabled={locked} onChange={() => togglePerm(role.id, m.key, a)} />
                                  {ACTION_LABEL[a]}
                                </label>
                              ))}
                            </div>
                          </td>
                          {!locked && (
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex gap-1 text-[11px]">
                                <button type="button" className="rounded border border-slate-200 px-2 py-0.5 text-slate-600 hover:border-blue-300 hover:text-primary" onClick={() => setModulePerms(role.id, m.key, m.actions)}>All</button>
                                <button type="button" className="rounded border border-slate-200 px-2 py-0.5 text-slate-600 hover:border-blue-300 hover:text-primary" onClick={() => setModulePerms(role.id, m.key, ["view"])}>View</button>
                                <button type="button" className="rounded border border-slate-200 px-2 py-0.5 text-slate-600 hover:border-red-300 hover:text-red-600" onClick={() => setModulePerms(role.id, m.key, [])}>None</button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      {role.kind === "Agent" && <div className="mt-4"><Alert tone="info" title="Collection agent roles">Users with this role only ever see customers and payments in the areas assigned to them, whatever pages they can open.</Alert></div>}
      {editing && <RoleForm role={role} onClose={() => setEditing(false)} />}
    </>
  );
}
