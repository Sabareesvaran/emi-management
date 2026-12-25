"use client";
import { useMemo } from "react";
import { ClipboardList, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { useViewState } from "@/lib/nav";
import { useCan, useDB, useStore } from "@/lib/store";
import type { EmiPlan } from "@/lib/types";
import { frequencyLabel, METHOD_SHORT, tenureLabel } from "@/lib/emi";
import { match, money } from "@/lib/utils";
import { Badge, Button, Card, Empty, IconButton, PageHeader, SearchInput, Segmented, toast, useConfirm } from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { PreviewCompact } from "./PlanPreview";

export const lateFeeLabel = (p: Pick<EmiPlan, "lateFeeType" | "lateFee">) =>
  p.lateFeeType === "None" ? "None" : p.lateFeeType === "Fixed" ? `${money(p.lateFee)} / instalment` : `${p.lateFee}% of instalment`;

export function PlansPage() {
  const db = useDB();
  const can = useCan();
  const [view, setView] = useViewState<"cards" | "table">("view", "cards");
  const [q, setQ] = useViewState("q", "");
  const [status, setStatus] = useViewState("status", "");
  const usage = useMemo(() => {
    const m: Record<string, { total: number; active: number }> = {};
    db.accounts.forEach((a) => { const u = (m[a.planId] ||= { total: 0, active: 0 }); u.total++; if (a.status === "Active") u.active++; });
    return m;
  }, [db.accounts]);
  // ordered by interest %, then number of instalments (2.5% · 10, 11, 12 → 3% · 10, 12 …), then name
  const rows = db.plans.filter((p) => match(q, p.name, p.id, p.frequency) && (!status || p.status === status))
    .sort((a, b) => a.rate - b.rate || a.n - b.n || a.name.localeCompare(b.name));
  const editable = can("plans", "edit");
  const deletable = can("plans", "delete");
  const deletePlan = useStore((s) => s.deletePlan);
  const confirm = useConfirm();
  const remove = async (p: EmiPlan) => {
    const used = usage[p.id]?.total || 0;
    if (used) { toast.error(`${p.name} is used by ${used} EMI account${used === 1 ? "" : "s"} and cannot be deleted. Make it inactive instead.`); return; }
    if (!(await confirm({ title: `Delete ${p.name}?`, message: "The plan is removed permanently. It is not used by any EMI account.", confirmText: "Delete plan", tone: "danger" }))) return;
    const r = deletePlan(p.id);
    if (r.ok) toast.success(`Plan ${p.name} deleted.`); else toast.error(r.error);
  };
  const actions = (p: EmiPlan, size: "table" | "card") => (
    <div className="flex justify-end gap-1">
      {editable && <Button size="sm" variant={size === "card" ? "outline" : "ghost"} icon={<Pencil size={14} />} href={`/plans/edit?id=${encodeURIComponent(p.id)}`}>{size === "card" ? "Edit plan" : "Edit"}</Button>}
      {can("plans", "create") && <IconButton title={`Duplicate ${p.name}`} tone="primary" href={`/plans/new?copy=${p.id}`}><Copy size={15} /></IconButton>}
      {deletable && <IconButton tone="danger" title={usage[p.id]?.total ? "Used by EMI accounts – make it inactive instead" : `Delete ${p.name}`} onClick={() => remove(p)}><Trash2 size={15} /></IconButton>}
    </div>
  );

  const cols: Column<EmiPlan>[] = [
    { key: "name", label: "Plan name", render: (p) => <div><div className="font-medium text-slate-800">{p.name}</div><div className="text-xs text-slate-500">{p.id}{p.isCustom ? " · customisable" : ""}</div></div> },
    { key: "rate", label: "Interest", align: "right", render: (p) => `${p.rate}%` },
    { key: "method", label: "Method", render: (p) => METHOD_SHORT[p.method] },
    { key: "frequency", label: "Frequency", render: (p) => frequencyLabel(p.frequency, p.customDays) },
    { key: "n", label: "Instalments", align: "right" },
    { key: "tenure", label: "Tenure", sort: (p) => p.n, render: (p) => tenureLabel(p.frequency, p.n, p.customDays) },
    { key: "minDownPct", label: "Min down", align: "right", render: (p) => `${p.minDownPct}%` },
    { key: "late", label: "Late charge", sort: (p) => p.lateFee, render: (p) => lateFeeLabel(p) },
    { key: "usage", label: "Accounts", align: "right", sort: (p) => usage[p.id]?.total || 0, render: (p) => usage[p.id]?.total || 0 },
    { key: "status", label: "Status", stickyRight: true, render: (p) => <Badge>{p.status}</Badge> },
    ...(editable || deletable || can("plans", "create") ? [{ key: "_a", label: "", stickyRight: true, align: "right" as const, render: (p: EmiPlan) => actions(p, "table") }] : []),
  ];

  return (
    <>
      <PageHeader title="EMI Plans" subtitle="Configurable instalment plans – interest method, frequency and tenure"
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "EMI Management" }, { label: "EMI Plans" }]}
        actions={<>
          <Segmented options={[{ key: "cards", label: "Cards" }, { key: "table", label: "Table" }]} value={view} onChange={setView} />
          {can("plans", "create") && <Button icon={<Plus size={16} />} href="/plans/new">Create plan</Button>}
        </>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Search plans…" className="w-full sm:w-64" />
        <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option><option>Active</option><option>Inactive</option></select>
        {!editable && !deletable && <span className="self-center text-xs text-slate-500">View only – plans are configured by the administrator.</span>}
      </div>

      {view === "table" ? (
        <Card bodyClass="p-0"><DataTable columns={cols} rows={rows} rowKey={(p) => p.id} /></Card>
      ) : rows.length === 0 ? <Card><Empty title="No plans match" icon={<ClipboardList size={22} />} /></Card> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((p) => (
            <Card key={p.id} className={p.status === "Inactive" ? "opacity-75" : ""}
              title={<span className="flex items-center gap-2">{p.name}{p.isCustom && <Badge tone="violet" dot={false}>Custom</Badge>}</span>}
              subtitle={p.description || p.id} actions={<Badge>{p.status}</Badge>}>
              <div className="mb-4 flex items-end gap-2">
                <span className="text-3xl font-semibold text-slate-900">{p.rate}%</span>
                <span className="pb-1 text-sm text-slate-500">{METHOD_SHORT[p.method]}</span>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <div><dt className="text-xs text-slate-500">Frequency</dt><dd className="font-medium">{frequencyLabel(p.frequency, p.customDays)}</dd></div>
                <div><dt className="text-xs text-slate-500">Instalments</dt><dd className="font-medium">{p.n}</dd></div>
                <div><dt className="text-xs text-slate-500">Tenure</dt><dd className="font-medium">{tenureLabel(p.frequency, p.n, p.customDays)}</dd></div>
                <div><dt className="text-xs text-slate-500">Min. down payment</dt><dd className="font-medium">{p.minDownPct}%</dd></div>
                <div><dt className="text-xs text-slate-500">Late charge</dt><dd className="font-medium">{lateFeeLabel(p)}</dd></div>
                <div><dt className="text-xs text-slate-500">Grace period</dt><dd className="font-medium">{p.graceDays} days</dd></div>
              </dl>
              <PreviewCompact plan={p} />
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span>{usage[p.id]?.total || 0} accounts · {usage[p.id]?.active || 0} active</span>
                {(editable || deletable || can("plans", "create")) && actions(p, "card")}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
