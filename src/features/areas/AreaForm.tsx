"use client";
/* Create / edit an area – full page (/areas/new, /areas/[id]/edit). Every area has exactly one collection agent. */
import { useRouter } from "next/navigation";
import { CheckCircle2, Phone } from "lucide-react";
import { useState } from "react";
import { useCan, useDB, useStore } from "@/lib/store";
import { AgentForm } from "@/features/agents/AgentsPage";
import { agentAreas, byId } from "@/lib/selectors";
import type { Area } from "@/lib/types";
import { cx, phone } from "@/lib/utils";
import { useLeaveGuard } from "@/components/LeaveGuard";
import { Alert, Avatar, Button, Card, Field, PageHeader, Segmented, req, toast, useForm } from "@/components/ui";
import { SearchSelect, type SearchOption } from "@/components/ui/SearchSelect";

const SectionTitle = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cx("mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500", className)}>{children}</div>
);

/** Create / edit an area. With `onCreated` it runs inside a popup (e.g. from the customer form): no page header, and the new id is handed back. */
export function AreaForm({ id, onCreated, onCancel, initialName }: { id?: string; onCreated?: (id: string) => void; onCancel?: () => void; initialName?: string }) {
  const embedded = !!onCreated;
  const db = useDB();
  const can = useCan();
  const [newAgent, setNewAgent] = useState<string | null>(null); // search text when "Add new agent" was picked
  const router = useRouter();
  const saveArea = useStore((s) => s.saveArea);
  const area = id ? byId(db.areas, id) : undefined;
  const f = useForm({
    name: area?.name || initialName || "", code: area?.code || "", description: area?.description || "",
    notes: area?.notes || "", status: (area?.status || "Active") as Area["status"],
  });
  const [agentId, setAgentId] = useState(area?.agentId || "");
  const [agentErr, setAgentErr] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const v = f.values;
  useLeaveGuard(!saved && (f.dirty || agentId !== (area?.agentId || "")), area ? "Your changes to this area have not been saved." : "The area details you entered have not been saved and will be lost.");
  const agent = byId(db.agents, agentId);
  const prevAgent = area && area.agentId !== agentId ? byId(db.agents, area.agentId) : undefined;
  const customers = area ? db.customers.filter((c) => c.areaId === area.id).length : 0;
  // active agents (plus the current one), A–Z; searchable by name, ID and mobile
  const agentOptions: SearchOption[] = db.agents.filter((a) => a.status === "Active" || a.id === area?.agentId)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((a) => ({ value: a.id, label: a.name, hint: `${agentAreas(db, a.id).length} area(s)`, keywords: `${a.id} ${a.mobile}` }));
  const inp = (k: keyof typeof v) => cx("input", f.errors[k] && "invalid");

  if (id && !area) return <Alert tone="danger" title="Area not found">No area with ID {id}.</Alert>;

  const save = () => {
    const ok = f.validate({
      name: (x) => req("Area name")(x) || (String(x).trim().length < 3 && "Enter the full area name"),
      code: (x) => req("Area code")(x) || (!/^[A-Za-z0-9-]{2,12}$/.test(String(x).trim()) && "2–12 letters, digits or dashes, e.g. H-GDM"),
    });
    const aErr = agentId ? "" : "Select the collection agent";
    setAgentErr(aErr);
    if (!ok || aErr) { toast.error("Please correct the highlighted fields."); return; }
    const r = saveArea({
      name: v.name.trim(), code: v.code.trim().toUpperCase(),
      description: v.description.trim(), notes: v.notes.trim(), agentId, status: v.status,
    }, area?.id);
    if (!r.ok) {
      if (/agent/i.test(r.error)) setAgentErr(r.error); else if (/inactive/i.test(r.error)) f.setErrors({ status: r.error }); else f.setErrors({ code: r.error });
      toast.error(r.error); return;
    }
    if (area) { toast.success(`Area ${v.name} updated.`); router.push(`/areas/view?id=${encodeURIComponent(area.id)}`); }
    else if (onCreated) { toast.success(`Area ${v.name} created.`); onCreated(r.id); }
    else setSaved(r.id);
  };

  if (saved) {
    return (
      <div className="mx-auto max-w-lg surface rounded-3xl p-8 text-center">
        <CheckCircle2 size={48} className="mx-auto text-emerald-500" />
        <h1 className="mt-3 text-xl font-semibold">Area created</h1>
        <p className="mt-1 text-sm text-slate-500"><b>{v.name}</b> · {v.code.toUpperCase()} · {saved}</p>
        <p className="mt-1 text-sm text-slate-500">Collection agent: <b>{agent?.name}</b></p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button href={`/areas/view?id=${encodeURIComponent(saved)}`}>View area</Button>
          <Button variant="secondary" href="/customers/new">Register a customer</Button>
          <Button variant="ghost" onClick={() => location.reload()}>Create another</Button>
        </div>
      </div>
    );
  }

  return (
    <div className={embedded ? "" : "mx-auto max-w-3xl"}>
      {!embedded && <PageHeader title={area ? `Edit area · ${area.name}` : "Create new area"} subtitle={area ? `${customers} customer${customers === 1 ? "" : "s"} in this area · fields marked * are required` : "Fields marked * are required."}
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Areas", href: "/areas" }, ...(area ? [{ label: area.code, href: `/areas/view?id=${encodeURIComponent(area.id)}` }] : []), { label: area ? "Edit" : "Create" }]} />}
      {db.agents.every((a) => a.status !== "Active") && (
        <div className="mb-4"><Alert tone="warning" title="No active collection agents">Create a collection agent first (Collection Agents → Add agent). An area cannot be saved without one.</Alert></div>
      )}
      <Card>
        <SectionTitle>Area</SectionTitle>
        <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
          <Field label="Area name" required error={f.errors.name}>
            <input className={inp("name")} value={v.name} onChange={(e) => f.set("name", e.target.value)} placeholder="e.g. Area H – Gudimangalam" />
          </Field>
          <Field label="Area code" required error={f.errors.code} hint="Short unique code, e.g. H-GDM">
            <input className={cx(inp("code"), "uppercase")} maxLength={12} value={v.code} onChange={(e) => f.set("code", e.target.value.toUpperCase().replace(/\s/g, ""))} />
          </Field>
          <Field label="Location description" className="sm:col-span-2">
            <input className="input" value={v.description} onChange={(e) => f.set("description", e.target.value)} placeholder="Localities and streets covered, e.g. Gudimangalam, Pethappampatti" />
          </Field>
        </div>

        <div className="mt-3">
          <div className="grid items-start gap-x-4 gap-y-3 sm:grid-cols-2">
            <Field label="Collection agent" required error={agentErr}
              hint={!agentErr && (area ? "Changes take effect today. For another date use “Change agent” on the area page." : "Collects from every customer in this area.")}>
              <SearchSelect options={agentOptions} value={agentId} onChange={(x) => { setAgentId(x); setAgentErr(""); }} invalid={!!agentErr}
                placeholder="Select agent" searchPlaceholder="Search agent name, ID or mobile…" ariaLabel="Collection agent"
                onCreate={can("agents", "create") ? (q) => setNewAgent(q) : undefined} createLabel="Add new agent" />
            </Field>
            {agent ? (
              <div className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 sm:mt-6">
                <Avatar name={agent.name} size={34} />
                <div className="min-w-0 text-xs text-slate-600">
                  <div className="truncate text-sm font-semibold text-slate-900">{agent.name}</div>
                  <div className="flex items-center gap-1"><Phone size={12} /> {phone(agent.mobile)} · {agent.id}</div>
                  <div className="truncate">Also covers: {agentAreas(db, agent.id).filter((x) => x.id !== area?.id).map((x) => x.code).join(", ") || "no other areas"}</div>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-400 sm:mt-6">No agent selected</div>
            )}
          </div>
          {prevAgent && agent && (
            <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Agent will change from <b>{prevAgent.name}</b> to <b>{agent.name}</b>, effective today.</div>
          )}
        </div>

        <div className="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-2">
          <Field label="Area status" error={f.errors.status} hint={v.status === "Active" ? "Customers can be registered here." : "No new customers can be registered here."}>
            <div><Segmented options={[{ key: "Active", label: "Active" }, { key: "Inactive", label: "Inactive" }]} value={v.status} onChange={(k) => f.set("status", k)} /></div>
          </Field>
          <Field label="Notes">
            <textarea className="input" rows={2} value={v.notes} onChange={(e) => f.set("notes", e.target.value)} placeholder="Optional" />
          </Field>
        </div>

        <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button variant="secondary" onClick={() => (onCancel ? onCancel() : router.back())}>Cancel</Button>
          <Button onClick={save}>{area ? "Save changes" : "Create area"}</Button>
        </div>
      </Card>
      {newAgent !== null && <AgentForm initialName={newAgent} onClose={() => setNewAgent(null)} onSaved={(nid) => { setAgentId(nid); setAgentErr(""); }} />}
    </div>
  );
}
