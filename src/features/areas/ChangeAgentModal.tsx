"use client";
/* Change an area's collection agent (from the Area detail page).
   An area always keeps exactly one agent; history is preserved via changeAreaAgent. */
import { useState } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { useCan, useDB, useStore } from "@/lib/store";
import { AgentForm } from "@/features/agents/AgentsPage";
import { agentAreas, byId } from "@/lib/selectors";
import { fmtDate, today } from "@/lib/utils";
import { Alert, Button, Field, Modal, toast, useConfirm } from "@/components/ui";
import { AgentCell } from "@/components/common";

export function ChangeAgentModal({ areaId, onClose, onDone }: { areaId: string; onClose: () => void; onDone?: () => void }) {
  const db = useDB();
  const changeAreaAgent = useStore((s) => s.changeAreaAgent);
  const confirm = useConfirm();
  const area = byId(db.areas, areaId)!;
  const [to, setTo] = useState("");
  const can = useCan();
  const [newAgent, setNewAgent] = useState(false);
  const [date, setDate] = useState(today());
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<Record<string, string>>({});
  const fromAgent = byId(db.agents, area.agentId);
  const toAgent = byId(db.agents, to);
  const customers = db.customers.filter((c) => c.areaId === areaId).length;

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!to) e.to = "Select the new agent";
    else if (to === area.agentId) e.to = "Area is already assigned to this agent";
    if (!date) e.date = "Effective date is required";
    if (!reason.trim()) e.reason = "Enter the reason for the change";
    setErr(e);
    if (Object.keys(e).length) return;
    const ok = await confirm({
      title: "Confirm agent change",
      message: (
        <div className="space-y-2">
          <p><b>{area.name}</b> will move from <b>{fromAgent?.name}</b> to <b>{toAgent?.name}</b>, effective <b>{fmtDate(date)}</b>.</p>
          <p>{customers} customer(s) stay in this area. Past payments keep the identity of the agent who actually collected them.</p>
        </div>
      ),
      confirmText: "Confirm change",
    });
    if (!ok) return;
    const r = changeAreaAgent(areaId, to, date, reason.trim());
    if (!r.ok) { toast.error(r.error); return; }
    toast.success(`${area.name} is now assigned to ${toAgent?.name}.`);
    onDone?.();
    onClose();
  };

  return (
    <>
    <Modal open onClose={onClose} title="Change area agent" size="md"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={submit}>Review & confirm</Button></>}>
      <div className="space-y-4">
        <div className="grid items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-[1fr_auto_1fr]">
          <div><div className="text-xs text-slate-500">Current agent</div><div className="mt-1"><AgentCell agent={fromAgent} /></div></div>
          <ArrowRight className="hidden text-slate-400 sm:block" />
          <div><div className="text-xs text-slate-500">New agent</div><div className="mt-1">{toAgent ? <AgentCell agent={toAgent} /> : <span className="text-sm text-slate-400">Not selected</span>}</div></div>
        </div>
        <Field label="New agent" required error={err.to}>
          <select className={`input ${err.to ? "invalid" : ""}`} value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Select agent</option>
            {db.agents.filter((a) => a.status === "Active").map((a) => (
              <option key={a.id} value={a.id} disabled={a.id === area.agentId}>{a.name} ({agentAreas(db, a.id).length} areas){a.id === area.agentId ? " – current" : ""}</option>
            ))}
          </select>
          {can("agents", "create") && (
            <button type="button" onClick={(e) => { e.preventDefault(); setNewAgent(true); }} className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              <Plus size={13} /> Add new agent
            </button>
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Effective date" required error={err.date}><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Customers affected"><div className="input bg-slate-50">{customers} customers (remain in area)</div></Field>
        </div>
        <Field label="Reason" required error={err.reason}><textarea className={`input ${err.reason ? "invalid" : ""}`} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Workload balancing" /></Field>
        <Alert tone="info">The new agent becomes responsible for future collections. Historical payments and receipts are not changed.</Alert>
      </div>
    </Modal>
    {newAgent && <AgentForm onClose={() => setNewAgent(false)} onSaved={(nid) => setTo(nid)} />}
    </>
  );
}
