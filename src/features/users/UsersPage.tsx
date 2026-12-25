"use client";
import { useState } from "react";
import { Camera, History, KeyRound, Pencil, Plus, Power, Trash2 } from "lucide-react";
import { useViewState } from "@/lib/nav";
import { useCan, useDB, useMe, useStore } from "@/lib/store";
import { byId, roleName, roleOf } from "@/lib/selectors";
import { KIND_LABEL, type LoginRecord, type User } from "@/lib/types";
import { fmtDT, match, phone } from "@/lib/utils";
import { compressPhoto, TOO_BIG, TOO_BIG_MSG } from "@/lib/image";
import { deleteFiles, newFileId, putFile } from "@/lib/files";
import {
  Alert, Avatar, Badge, Button, Card, Field, IconButton, Modal, PageHeader, SearchInput, Tabs, mobileRule, req, toast, useConfirm, useForm,
} from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { ProofUploads, slotsFrom, type ProofSlot } from "@/features/customers/Proofs";

type Tab = "users" | "logins";

export function UsersPage() {
  const db = useDB();
  const can = useCan();
  const [tab, setTab] = useViewState<Tab>("tab", "users");
  const [editing, setEditing] = useState<User | null | "new">(null);
  const live = db.users.filter((u) => !u.deletedAt);
  return (
    <>
      <PageHeader title="Users" subtitle="Application users and login history"
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Administration" }, { label: "Users" }]}
        actions={<>
          {can("roles") && <Button variant="secondary" href="/roles">Roles &amp; permissions</Button>}
          {tab === "users" && can("users", "create") && <Button icon={<Plus size={16} />} onClick={() => setEditing("new")}>Create user</Button>}
        </>} />
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[
        { key: "users", label: "Users", count: live.length },
        { key: "logins", label: "Login History", count: db.logins.length },
      ]} />
      {tab === "users" && <UsersTab onEdit={setEditing} />}
      {tab === "logins" && <Card bodyClass="p-0"><LoginTable logins={db.logins} showUserFilter /></Card>}
      {editing && <UserForm user={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function UsersTab({ onEdit }: { onEdit: (u: User) => void }) {
  const db = useDB();
  const me = useMe()!;
  const can = useCan();
  const confirm = useConfirm();
  const { setUserStatus, resetPassword, deleteUser } = useStore.getState();
  const [q, setQ] = useViewState("q", "");
  const [role, setRole] = useViewState("role", "");
  const [status, setStatus] = useViewState("status", "");
  const [history, setHistory] = useState<User | null>(null);
  const [temp, setTemp] = useState<{ user: User; pw: string } | null>(null);

  const rows = db.users.filter((u) => !u.deletedAt && match(q, u.name, u.username, u.mobile, u.email, roleName(db, u))
    && (!role || (u.roleId || u.role) === role) && (!status || u.status === status));

  const toggle = async (u: User) => {
    const next = u.status === "Active" ? "Inactive" : "Active";
    const ok = await confirm({
      title: `${next === "Active" ? "Activate" : "Deactivate"} user?`,
      message: next === "Inactive" ? <><b>{u.name}</b> will no longer be able to log in. Their historical records (payments, activity) are kept.</> : <><b>{u.name}</b> will be able to log in again.</>,
      confirmText: next === "Active" ? "Activate" : "Deactivate", tone: next === "Active" ? "primary" : "danger",
    });
    if (!ok) return;
    const r = setUserStatus(u.id, next);
    if (r.ok) toast.success(`${u.name} ${next === "Active" ? "activated" : "deactivated"}.`); else toast.error(r.error);
  };
  const reset = async (u: User) => {
    const ok = await confirm({ title: "Reset password?", message: <>A temporary password will be generated for <b>{u.name}</b>. They must change it at next login.</>, confirmText: "Reset password" });
    if (!ok) return;
    const r = resetPassword(u.id);
    if (r.ok) setTemp({ user: u, pw: r.id }); else toast.error(r.error);
  };
  const remove = async (u: User) => {
    const ok = await confirm({
      title: "Delete user?",
      message: <><b>{u.name}</b> (@{u.username}) will be deleted and can no longer log in. Their photo and proofs are removed. Receipts and history they recorded keep their name. This cannot be undone.</>,
      confirmText: "Delete user", tone: "danger",
    });
    if (!ok) return;
    const r = deleteUser(u.id);
    if (r.ok) toast.success(`${u.name} deleted.`); else toast.error(r.error);
  };

  const cols: Column<User>[] = [
    { key: "name", label: "Name", render: (u) => <div className="flex items-center gap-2.5"><Avatar name={u.name} size={30} src={u.photo} /><div className="leading-tight"><div className="font-medium text-slate-800">{u.name}{u.id === me.id && <span className="ml-1.5 text-xs text-primary">(you)</span>}</div><div className="text-xs text-slate-500">{u.id}{u.agentId && ` · ${u.agentId}`}{u.proofs?.length ? ` · ${u.proofs.length} proof${u.proofs.length === 1 ? "" : "s"}` : ""}</div></div></div> },
    { key: "username", label: "Username", render: (u) => <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{u.username}</code> },
    { key: "role", label: "Role", sort: (u) => roleName(db, u), render: (u) => <div className="leading-tight"><Badge tone={u.role === "Admin" ? "violet" : u.role === "Agent" ? "cyan" : "blue"}>{roleName(db, u)}</Badge>{!roleOf(db, u)?.builtIn && <div className="mt-0.5 text-[11px] text-slate-500">works like {KIND_LABEL[u.role]}</div>}</div> },
    { key: "mobile", label: "Mobile", render: (u) => phone(u.mobile) },
    { key: "email", label: "Email", render: (u) => u.email || <span className="text-slate-400">—</span>, hideOnMobile: true },
    { key: "lastLogin", label: "Last login", sort: (u) => u.lastLogin || "", render: (u) => <span className="text-xs">{fmtDT(u.lastLogin)}</span> },
    { key: "status", label: "Status", stickyRight: true, render: (u) => <Badge>{u.status}</Badge> },
    {
      key: "_a", label: "Actions", stickyRight: true, align: "right", render: (u) => (
        <div className="flex justify-end gap-1">
          {can("users", "edit") && <IconButton title="Edit user" onClick={() => onEdit(u)}><Pencil size={16} /></IconButton>}
          {can("users", "edit") && <IconButton title="Reset password" onClick={() => reset(u)}><KeyRound size={16} /></IconButton>}
          <IconButton title="Login history" onClick={() => setHistory(u)}><History size={16} /></IconButton>
          {u.id !== me.id && can("users", "edit") && <IconButton title={u.status === "Active" ? "Deactivate" : "Activate"} tone={u.status === "Active" ? "danger" : "primary"} onClick={() => toggle(u)}><Power size={16} /></IconButton>}
          {u.id !== me.id && can("users", "delete") && <IconButton title="Delete user" tone="danger" onClick={() => remove(u)}><Trash2 size={16} /></IconButton>}
        </div>
      ),
    },
  ];

  return (
    <Card bodyClass="p-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-4">
        <SearchInput value={q} onChange={setQ} placeholder="Search name, username, mobile, role…" className="w-full sm:w-72" />
        <select className="input !w-auto" value={role} onChange={(e) => setRole(e.target.value)} aria-label="Filter by role">
          <option value="">All roles</option>{db.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option><option>Active</option><option>Inactive</option>
        </select>
      </div>
      <DataTable columns={cols} rows={rows} rowKey={(u) => u.id} />
      <Modal open={!!history} onClose={() => setHistory(null)} title={`Login history – ${history?.name}`} size="lg">
        {history && <LoginTable logins={db.logins.filter((l) => l.userId === history.id)} />}
      </Modal>
      <Modal open={!!temp} onClose={() => setTemp(null)} title="Password reset" size="sm" footer={<Button onClick={() => setTemp(null)}>Done</Button>}>
        <Alert tone="success" title={`Temporary password for ${temp?.user.name}`}>
          <code className="mt-2 inline-block rounded bg-white px-2 py-1 text-base font-semibold">{temp?.pw}</code>
          <div className="mt-2 text-xs">Share it securely – it is shown only once. The user should change it after logging in (profile menu → Change password).</div>
        </Alert>
      </Modal>
    </Card>
  );
}

function UserForm({ user, onClose }: { user: User | null; onClose: () => void }) {
  const db = useDB();
  const saveUser = useStore((s) => s.saveUser);
  const [created, setCreated] = useState<{ name: string; username: string; pw: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [slots, setSlots] = useState<ProofSlot[]>(() => slotsFrom(user?.proofs));
  const [slots0] = useState(slots);
  const [proofErr, setProofErr] = useState<Record<number, string>>({});
  const { values: v, set, errors, validate, dirty } = useForm({
    name: user?.name || "", username: user?.username || "", roleId: user?.roleId || user?.role || "Office", mobile: user?.mobile || "",
    email: user?.email || "", status: user?.status || "Active", photo: user?.photo || "",
  });
  // a user with a collection agent profile can only move between roles that work like an agent
  const roles = db.roles.filter((r) => !user?.agentId || r.kind === "Agent");
  const role = db.roles.find((r) => r.id === v.roleId);

  const onPhoto = async (file?: File) => {
    if (!file) return;
    if (file.size > TOO_BIG) return toast.error(TOO_BIG_MSG);
    try { set("photo", await compressPhoto(file)); }
    catch (e) { toast.error(e instanceof Error ? e.message : "This photo could not be used."); }
  };

  const submit = async () => {
    const ok = validate({
      name: req("Full name"), username: (x) => (!String(x).trim() ? "Username is required" : !/^[a-z0-9._]{3,}$/i.test(String(x)) ? "At least 3 letters/digits, no spaces" : undefined),
      mobile: mobileRule(true), email: (x) => (x && !/^\S+@\S+\.\S+$/.test(String(x)) ? "Enter a valid email" : undefined),
      roleId: (x) => (!x ? "Select a role" : undefined),
    });
    const pe: Record<number, string> = {};
    slots.forEach((s, i) => { if ((s.fileId || s.blob) && !s.type) pe[i] = "Select the proof type"; });
    setProofErr(pe);
    if (!ok || Object.keys(pe).length) return;
    // store newly picked proof images first, then save the user with references to them
    setSaving(true);
    const added: string[] = [];
    let proofs;
    try {
      proofs = await Promise.all(slots.filter((s) => s.fileId || s.blob).map(async (s) => {
        let fileId = s.fileId;
        if (s.blob) { fileId = await putFile(newFileId(), s.blob); added.push(fileId); }
        return { fileId: fileId!, type: s.type, size: s.size || s.blob?.size || 0, uploadedAt: s.uploadedAt || new Date().toISOString() };
      }));
    } catch {
      setSaving(false); void deleteFiles(added);
      toast.error("The proof images could not be saved. Please try again."); return;
    }
    const r = saveUser({
      name: v.name.trim(), username: v.username.trim(), role: role?.kind || "Office", roleId: v.roleId, mobile: v.mobile, email: v.email.trim(), status: v.status,
      photo: v.photo || undefined, proofs: proofs.length ? proofs : undefined,
      agentId: user?.agentId, lastLogin: user?.lastLogin, password: user?.password, mustChangePassword: user?.mustChangePassword,
    }, user?.id);
    setSaving(false);
    if (!r.ok) { void deleteFiles(added); return toast.error(r.error); }
    const keep = new Set(proofs.map((p) => p.fileId));
    void deleteFiles((user?.proofs || []).map((p) => p.fileId).filter((f) => !keep.has(f)));
    if (user) { toast.success("User updated."); onClose(); return; }
    const pw = useStore.getState().db.users.find((x) => x.id === r.id)?.password || "";
    setCreated({ name: v.name, username: v.username.trim(), pw });
  };
  if (created) return <TempPasswordModal title="User created" {...created} onClose={onClose} />;
  return (
    <Modal open onClose={onClose} dirty={dirty || slots !== slots0} size="lg" title={user ? `Edit user – ${user.name}` : "Create user"}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => void submit()} disabled={saving}>{saving ? "Saving…" : user ? "Save changes" : "Create user"}</Button></>}>
      <div className="flex flex-col gap-4 sm:flex-row">
        {/* photo (optional) */}
        <div className="flex shrink-0 flex-row items-center gap-3 sm:w-20 sm:flex-col sm:gap-1.5">
          {v.photo ? <img src={v.photo} alt="User" className="h-16 w-16 rounded-full object-cover ring-2 ring-slate-100" /> : <div className="flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 text-slate-400">{v.name ? <Avatar name={v.name} size={64} /> : <Camera size={22} />}</div>}
          <div className="flex flex-col items-start gap-1 sm:items-center">
            <label className="cursor-pointer text-xs font-medium text-primary hover:underline">
              {v.photo ? "Change" : "Add photo"}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            {v.photo && <button type="button" className="flex items-center gap-1 text-xs text-red-600" onClick={() => set("photo", "")}><Trash2 size={12} /> Remove</button>}
            <span className="text-[11px] text-slate-400">Optional</span>
          </div>
        </div>
        <div className="grid flex-1 gap-4 sm:grid-cols-2">
          <Field label="Full name" required error={errors.name} className="sm:col-span-2"><input className={`input ${errors.name ? "invalid" : ""}`} value={v.name} onChange={(e) => set("name", e.target.value)} /></Field>
          <Field label="Username" required error={errors.username}><input className={`input ${errors.username ? "invalid" : ""}`} value={v.username} onChange={(e) => set("username", e.target.value)} /></Field>
          <Field label="Role" required error={errors.roleId}
            hint={role?.kind === "Agent" && !user?.agentId ? "A collection agent profile is created automatically." : role && !role.builtIn ? `Works like: ${KIND_LABEL[role.kind]}` : undefined}>
            <select className={`input ${errors.roleId ? "invalid" : ""}`} value={v.roleId} onChange={(e) => set("roleId", e.target.value)}>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
          <Field label="Mobile number" required error={errors.mobile}><input className={`input ${errors.mobile ? "invalid" : ""}`} inputMode="numeric" maxLength={10} value={v.mobile} onChange={(e) => set("mobile", e.target.value.replace(/\D/g, ""))} /></Field>
          <Field label="Email" error={errors.email}><input className={`input ${errors.email ? "invalid" : ""}`} value={v.email} onChange={(e) => set("email", e.target.value)} /></Field>
          <Field label="Status"><select className="input" value={v.status} onChange={(e) => set("status", e.target.value as User["status"])}><option>Active</option><option>Inactive</option></select></Field>
        </div>
      </div>
      <div className="mt-5 border-t border-slate-100 pt-4">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">ID proofs <span className="font-normal normal-case text-slate-400">· optional</span></div>
        <ProofUploads slots={slots} onChange={(s) => { setSlots(s); setProofErr({}); }} errors={proofErr} />
      </div>
      {!user && <div className="mt-4"><Alert tone="info">A temporary password is generated when you create the user. It is shown once – share it with the user securely.</Alert></div>}
    </Modal>
  );
}

/** Shown once after creating a login account: the generated temporary password. */
export function TempPasswordModal({ title, name, username, pw, onClose }: { title: string; name: string; username: string; pw: string; onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title={title} size="sm" footer={<Button onClick={onClose}>Done</Button>}>
      <Alert tone="success" title={`Login details for ${name}`}>
        <div className="mt-2 space-y-1 text-sm">
          <div>Username: <code className="rounded bg-white px-1.5 py-0.5 font-semibold">{username}</code></div>
          <div>Temporary password: <code className="rounded bg-white px-1.5 py-0.5 text-base font-semibold">{pw}</code></div>
        </div>
        <div className="mt-2 text-xs">Share it securely – it is shown only once. The user should change it after logging in (profile menu → Change password).</div>
      </Alert>
    </Modal>
  );
}

function LoginTable({ logins, showUserFilter }: { logins: LoginRecord[]; showUserFilter?: boolean }) {
  const db = useDB();
  const [userId, setUserId] = useViewState("userId", "");
  const [event, setEvent] = useViewState("event", "");
  const rows = logins.filter((l) => (!userId || l.userId === userId) && (!event || l.event === event));
  const cols: Column<LoginRecord>[] = [
    { key: "at", label: "Date & time", render: (l) => fmtDT(l.at) },
    { key: "user", label: "User", sort: (l) => byId(db.users, l.userId)?.name || "", render: (l) => { const u = byId(db.users, l.userId); return u ? <div><div className="font-medium">{u.name}</div><div className="text-xs text-slate-500">{roleName(db, u)}</div></div> : l.userId; } },
    { key: "event", label: "Event", render: (l) => <Badge>{l.event}</Badge> },
    { key: "device", label: "Device", render: (l) => <span className="text-xs">{l.device}</span> },
    { key: "ip", label: "IP address", render: (l) => <code className="text-xs">{l.ip}</code> },
  ];
  return (
    <>
      <div className="flex flex-wrap gap-2 border-b border-slate-100 p-4">
        {showUserFilter && (
          <select className="input !w-auto" value={userId} onChange={(e) => setUserId(e.target.value)} aria-label="Filter by user">
            <option value="">All users</option>{db.users.map((u) => <option key={u.id} value={u.id}>{u.name}{u.deletedAt ? " (deleted)" : ""}</option>)}
          </select>
        )}
        <select className="input !w-auto" value={event} onChange={(e) => setEvent(e.target.value)} aria-label="Filter by event">
          <option value="">All events</option><option>Login</option><option>Logout</option><option>Failed login</option>
        </select>
        <span className="ml-auto self-center text-sm text-slate-500">{rows.length} records</span>
      </div>
      <DataTable columns={cols} rows={rows} rowKey={(l) => l.id} initialSort={{ key: "at", dir: "desc" }} dense />
    </>
  );
}
