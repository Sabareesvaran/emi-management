"use client";
/* Create / edit a role: name, what it works like, description; a new role starts from another role's permissions. */
import { useRouter } from "next/navigation";
import { useDB, useStore } from "@/lib/store";
import { KIND_LABEL, type Role, type RoleDef } from "@/lib/types";
import { Button, Field, Modal, req, toast, useForm } from "@/components/ui";

export const KIND_HELP: Record<Role, string> = {
  Office: "Sees all customers and areas. Payments are taken at the office.",
  Agent: "Sees only the areas assigned to them and collects payments in the field. Each user gets a collection agent profile.",
  Admin: "Sees all data and the business dashboard.",
};

export function RoleForm({ role, onClose }: { role: RoleDef | null; onClose: () => void }) {
  const db = useDB();
  const router = useRouter();
  const saveRole = useStore((s) => s.saveRole);
  const users = role ? db.users.filter((u) => !u.deletedAt && (u.roleId || u.role) === role.id).length : 0;
  const kindLocked = !!role && (role.builtIn || users > 0);
  const { values: v, set, errors, validate, dirty } = useForm({
    name: role?.name || "", kind: (role?.kind || "Office") as Role, description: role?.description || "", copyFrom: "Office",
  });
  const submit = () => {
    if (!validate({ name: req("Role name") })) return;
    const r = saveRole({ name: v.name, kind: v.kind, description: v.description, copyFrom: role ? undefined : v.copyFrom }, role?.id);
    if (!r.ok) return toast.error(r.error);
    toast.success(role ? "Role updated." : <>Role <b>{v.name.trim()}</b> created. Choose its page access now.</>);
    onClose();
    if (!role) router.push(`/roles/view?id=${encodeURIComponent(r.id)}`);
  };
  // copy permissions from a role of the same type (they fit its data scope)
  const sources = db.roles.filter((r) => r.kind === v.kind);
  return (
    <Modal open onClose={onClose} dirty={dirty} title={role ? `Edit role – ${role.name}` : "Create role"}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit}>{role ? "Save changes" : "Create role"}</Button></>}>
      <div className="grid gap-4">
        <Field label="Role name" required error={errors.name}><input className={`input ${errors.name ? "invalid" : ""}`} value={v.name} placeholder="e.g. Branch Manager" onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Works like" required hint={kindLocked ? (role?.builtIn ? "Built-in roles keep their type." : `${users} user${users === 1 ? " has" : "s have"} this role – the type cannot change.`) : KIND_HELP[v.kind]}>
          <select className="input" value={v.kind} disabled={kindLocked} onChange={(e) => { const k = e.target.value as Role; set("kind", k); set("copyFrom", k); }}>
            {(["Office", "Agent", "Admin"] as Role[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
        </Field>
        {!role && (
          <Field label="Start with the page access of" hint="You can change every permission on the next screen.">
            <select className="input" value={v.copyFrom} onChange={(e) => set("copyFrom", e.target.value)}>
              {sources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="Description"><textarea className="input min-h-[70px]" value={v.description} placeholder="What this role is for" onChange={(e) => set("description", e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
