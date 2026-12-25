"use client";
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useDB, useStore } from "@/lib/store";
import { byId } from "@/lib/selectors";
import { maxRate, METHOD_LABEL, PLAN_METHODS, tenureLabel } from "@/lib/emi";
import type { EmiPlan, Frequency, InterestMethod } from "@/lib/types";
import { useLeaveGuard } from "@/components/LeaveGuard";
import { Alert, Button, Card, Empty, Field, PageHeader, Toggle, req, toast, useForm } from "@/components/ui";
import { PlanPreview } from "./PlanPreview";

/** Create / edit a plan. With `onCreated` it runs inside a popup (New EMI wizard): no page header, buttons at the bottom, the new id is handed back. */
export function PlanForm({ onCreated, onCancel }: { onCreated?: (id: string) => void; onCancel?: () => void } = {}) {
  const embedded = !!onCreated;
  const routeId = useSearchParams().get("id") || undefined;
  const id = embedded ? undefined : routeId;
  const db = useDB();
  const router = useRouter();
  const savePlan = useStore((s) => s.savePlan);
  const plan = id ? byId(db.plans, id) : undefined;
  // /plans/new?copy=PL01 – start a new plan from an existing one
  const sp = useSearchParams();
  const copyId = embedded ? null : sp.get("copy");
  const source = plan || (copyId ? byId(db.plans, copyId) : undefined);
  const copyName = (name: string) => {
    const taken = new Set(db.plans.map((p) => p.name.toLowerCase()));
    for (let i = 1; ; i++) { const n = `${name} (copy${i > 1 ? ` ${i}` : ""})`; if (!taken.has(n.toLowerCase())) return n; }
  };
  const inUse = plan ? db.accounts.filter((a) => a.planId === plan.id).length : 0;
  const f = useForm({
    name: plan ? plan.name : source ? copyName(source.name) : "", description: source?.description || "", rate: source ? String(source.rate) : "12",
    method: (source?.method || "FLAT_TOTAL") as InterestMethod, frequency: (source?.frequency || "Weekly") as Frequency,
    n: source ? String(source.n) : "20", customDays: source ? String(source.customDays) : "15", minDownPct: source ? String(source.minDownPct) : "10",
    lateFeeType: (source?.lateFeeType || "None") as EmiPlan["lateFeeType"], lateFee: source ? String(source.lateFee) : "0",
    graceDays: source ? String(source.graceDays) : "3", isCustom: source?.isCustom || false, status: plan?.status || "Active",
  });
  const v = f.values;
  useLeaveGuard(f.dirty, plan ? "Your changes to this plan have not been saved." : "The plan details you entered have not been saved and will be lost.");
  const [price, setPrice] = useState(20000);
  const [down, setDown] = useState(2000);
  const previewInput = useMemo(() => ({
    rate: v.method === "NONE" ? 0 : Number(v.rate) || 0, method: v.method, frequency: v.frequency,
    n: Math.floor(Number(v.n) || 0), customDays: Number(v.customDays) || 15,
  }), [v.rate, v.method, v.frequency, v.n, v.customDays]);

  if (id && !plan) return <Card><Empty title="Plan not found" action={<Button href="/plans">Back to plans</Button>} /></Card>;

  const num = (label: string, min: number, max: number, int = false) => (x: unknown) => {
    const n = Number(x);
    if (String(x).trim() === "") return `${label} is required`;
    if (isNaN(n) || n < min || n > max) return `${label} must be between ${min} and ${max}`;
    if (int && !Number.isInteger(n)) return `${label} must be a whole number`;
  };
  const save = () => {
    const ok = f.validate({
      name: req("Plan name"), n: num("Number of instalments", 1, 120, true), minDownPct: num("Down payment %", 0, 90),
      rate: (x, all) => (all.method === "NONE" ? undefined : num("Interest %", 0, maxRate(all.method))(x)),
      customDays: (x, all) => (all.frequency === "Custom" ? num("Interval (days)", 1, 90, true)(x) : undefined),
      lateFee: (x, all) => (all.lateFeeType === "None" ? undefined : num("Late charge", 0, all.lateFeeType === "Percent" ? 25 : 5000)(x)),
      graceDays: num("Grace days", 0, 30, true),
    });
    if (!ok) return;
    const r = savePlan({
      name: v.name.trim(), description: v.description.trim(), rate: v.method === "NONE" ? 0 : Number(v.rate), method: v.method, frequency: v.frequency,
      n: Number(v.n), customDays: Number(v.customDays) || 15, minDownPct: Number(v.minDownPct), lateFeeType: v.lateFeeType,
      lateFee: v.lateFeeType === "None" ? 0 : Number(v.lateFee), graceDays: Number(v.graceDays), isCustom: v.isCustom, status: v.status as EmiPlan["status"],
    }, plan?.id);
    if (!r.ok) { f.setErrors({ name: r.error }); toast.error(r.error); return; }
    toast.success(plan ? `Plan "${v.name}" updated.` : `Plan "${v.name}" created (${r.id}).`);
    if (onCreated && !plan) { onCreated(r.id); return; }
    router.push("/plans");
  };
  const inp = (k: keyof typeof v) => `input ${f.errors[k] ? "invalid" : ""}`;

  return (
    <>
      {!embedded && <PageHeader title={plan ? `Edit plan · ${plan.name}` : source ? `Duplicate plan · ${source.name}` : "Create EMI plan"} subtitle={source && !plan ? "All settings are copied from the original plan. Change what you need and save it as a new plan." : "Configure the interest method, frequency and tenure. The preview updates as you type."}
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "EMI Plans", href: "/plans" }, { label: plan ? plan.id : source ? `Copy of ${source.id}` : "New plan" }]}
        actions={<><Button variant="secondary" href="/plans">Cancel</Button><Button onClick={save}>{plan ? "Save changes" : "Create plan"}</Button></>} />}
      {inUse > 0 && <div className="mb-4"><Alert tone="info">{inUse} EMI account(s) use this plan. Changes apply only to new accounts – existing schedules are not recalculated.</Alert></div>}
      <div className="grid gap-5 xl:grid-cols-[1fr_480px]">
        <div className="space-y-5">
          <Card title="Plan details">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Plan name" required error={f.errors.name}><input className={inp("name")} value={v.name} onChange={(e) => f.set("name", e.target.value)} placeholder="e.g. 2.5% · 12 EMIs" /></Field>
              <Field label="Plan status"><select className="input" value={v.status} onChange={(e) => f.set("status", e.target.value as EmiPlan["status"])}><option>Active</option><option>Inactive</option></select></Field>
              <Field label="Description" className="sm:col-span-2"><input className="input" value={v.description} onChange={(e) => f.set("description", e.target.value)} placeholder="Who is this plan for?" /></Field>
            </div>
          </Card>
          <Card title="Interest">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Interest calculation method" required className="sm:col-span-2">
                <select className="input" value={v.method} onChange={(e) => f.set("method", e.target.value as InterestMethod)}>
                  {PLAN_METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
                </select>
              </Field>
              <Field label="Interest percentage (%)" required={v.method !== "NONE"} error={f.errors.rate}
                hint={v.method === "FLAT_TOTAL" ? "Charged once on the financed amount" : v.method === "FLAT_ANNUAL" ? "Per year, pro-rated for the tenure" : v.method === "FLAT_PER_EMI" ? "Charged on the financed amount for every instalment (max 10%)" : v.method === "REDUCING" ? "Annual rate, applied on the reducing balance" : "Zero-interest plan"}>
                <input type="number" step="0.1" min={0} className={inp("rate")} disabled={v.method === "NONE"} value={v.method === "NONE" ? "0" : v.rate} onChange={(e) => f.set("rate", e.target.value)} />
              </Field>
              <div className="flex items-end pb-2">
                <Toggle checked={v.isCustom} onChange={(x) => f.set("isCustom", x)} label="Custom plan – allow interest & tenure to be set per account" />
              </div>
            </div>
          </Card>
          <Card title="Schedule">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Payment frequency" required>
                <select className="input" value={v.frequency} onChange={(e) => f.set("frequency", e.target.value as Frequency)}><option>Weekly</option><option>Monthly</option><option>Custom</option></select>
              </Field>
              {v.frequency === "Custom" && (
                <Field label="Interval (days)" required error={f.errors.customDays}><input type="number" min={1} className={inp("customDays")} value={v.customDays} onChange={(e) => f.set("customDays", e.target.value)} /></Field>
              )}
              <Field label="Number of instalments" required error={f.errors.n}><input type="number" min={1} className={inp("n")} value={v.n} onChange={(e) => f.set("n", e.target.value)} /></Field>
              <Field label="Tenure"><div className="input bg-slate-50">{Number(v.n) > 0 ? tenureLabel(v.frequency, Number(v.n), Number(v.customDays) || 15) : "—"}</div></Field>
              <Field label="Minimum down payment (%)" required error={f.errors.minDownPct}><input type="number" min={0} className={inp("minDownPct")} value={v.minDownPct} onChange={(e) => f.set("minDownPct", e.target.value)} /></Field>
            </div>
          </Card>
          <Card title="Late payment charges (optional)">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Charge type"><select className="input" value={v.lateFeeType} onChange={(e) => f.set("lateFeeType", e.target.value as EmiPlan["lateFeeType"])}><option value="None">No late charge</option><option value="Fixed">Fixed amount (₹)</option><option value="Percent">% of instalment</option></select></Field>
              {v.lateFeeType !== "None" && (
                <Field label={v.lateFeeType === "Fixed" ? "Amount (₹)" : "Percentage (%)"} error={f.errors.lateFee}><input type="number" min={0} className={inp("lateFee")} value={v.lateFee} onChange={(e) => f.set("lateFee", e.target.value)} /></Field>
              )}
              <Field label="Grace period (days)" error={f.errors.graceDays}><input type="number" min={0} className={inp("graceDays")} value={v.graceDays} onChange={(e) => f.set("graceDays", e.target.value)} /></Field>
            </div>
          </Card>
        </div>
        <div className="xl:sticky xl:top-20 xl:self-start">
          <Card title="Calculation preview" subtitle="Example values – does not create an account">
            <PlanPreview input={previewInput} price={price} down={down} onPrice={setPrice} onDown={setDown} />
            {price > 0 && down < (price * Number(v.minDownPct)) / 100 && (
              <div className="mt-3 text-xs text-amber-700">Note: sample down payment is below this plan&apos;s minimum of {v.minDownPct}%.</div>
            )}
          </Card>
        </div>
      </div>
      {embedded && (
        <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-4">
          <Button variant="secondary" onClick={onCancel}>Cancel</Button>
          <Button onClick={save}>Create plan</Button>
        </div>
      )}
    </>
  );
}
