"use client";
import { useState, type ReactNode } from "react";
import { compressLogo, TOO_BIG, TOO_BIG_MSG } from "@/lib/image";
import { Bell, Building2, CloudUpload, Database, FileText, KeyRound, MapPin, RotateCcw, Save, Settings2, Upload, Wallet } from "lucide-react";
import { useDB, useStore } from "@/lib/store";
import { DEV_TOOLS } from "@/lib/env";
import type { PaymentMethod, Settings } from "@/lib/types";
import { cx, fmtDT, money, nowISO } from "@/lib/utils";
import { useLeaveGuard } from "@/components/LeaveGuard";
import { Alert, Button, Card, Field, PageHeader, Toggle, toast, useConfirm } from "@/components/ui";
import { NumInput } from "@/components/ui/NumInput";

type Section = "company" | "receipt" | "emi" | "paymentMethods" | "assignment" | "security" | "notifications" | "backup" | "seed";
const ALL_SECTIONS: { key: Section; label: string; icon: ReactNode }[] = [
  { key: "company", label: "Company details", icon: <Building2 size={16} /> },
  { key: "receipt", label: "Receipt configuration", icon: <FileText size={16} /> },
  { key: "emi", label: "EMI defaults", icon: <Settings2 size={16} /> },
  { key: "paymentMethods", label: "Payment methods", icon: <Wallet size={16} /> },
  { key: "assignment", label: "Area assignment", icon: <MapPin size={16} /> },
  { key: "security", label: "User security", icon: <KeyRound size={16} /> },
  { key: "notifications", label: "Notification preferences", icon: <Bell size={16} /> },
  { key: "backup", label: "Backup", icon: <CloudUpload size={16} /> },
  { key: "seed", label: "Dev: seed data", icon: <Database size={16} /> },
];
// the seed-data section is a development tool and never appears in production builds
const SECTIONS = ALL_SECTIONS.filter((s) => s.key !== "seed" || DEV_TOOLS);

export function SettingsPage() {
  const db = useDB();
  const { saveSettings, resetToSeed } = useStore.getState();
  const confirm = useConfirm();
  const [sec, setSec] = useState<Section>("company");
  const [d, setD] = useState<Settings>(() => structuredClone(db.settings));
  const [err, setErr] = useState<Record<string, string>>({});
  useLeaveGuard(JSON.stringify(d) !== JSON.stringify(db.settings), "Some settings were changed but not saved. Use Save in each section to keep them.");

  const up = <K extends keyof Settings>(k: K, patch: Partial<Settings[K]>) => setD((s) => ({ ...s, [k]: { ...s[k], ...patch } }));
  const save = (k: Exclude<Section, "seed">) => {
    if (k === "company") {
      const e: Record<string, string> = {};
      if (!d.company.name.trim()) e.name = "Company name is required";
      if (!d.company.phone.trim()) e.phone = "Phone is required";
      if (!d.company.address.trim()) e.address = "Address is required";
      setErr(e);
      if (Object.keys(e).length) return;
    }
    if (k === "paymentMethods" && !Object.values(d.paymentMethods).some(Boolean)) return toast.error("At least one payment method must stay enabled.");
    if (k === "receipt" && !/^[A-Z0-9]{2,6}$/.test(d.receipt.prefix)) return toast.error("Receipt prefix must be 2–6 uppercase letters/digits.");
    saveSettings({ ...db.settings, [k]: d[k] }, SECTIONS.find((s) => s.key === k)!.label);
    toast.success(`${SECTIONS.find((s) => s.key === k)!.label} saved.`);
  };
  const saveBar = (k: Exclude<Section, "seed">) => (
    <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4">
      <Button variant="secondary" onClick={() => setD((s) => ({ ...s, [k]: structuredClone(db.settings[k]) }))}>Discard changes</Button>
      <Button icon={<Save size={16} />} onClick={() => save(k)}>Save</Button>
    </div>
  );
  // any size is accepted – shrunk to about 512 px / 80 KB, transparency kept
  const onLogo = async (f?: File) => {
    if (!f) return;
    if (f.size > TOO_BIG) return toast.error(TOO_BIG_MSG);
    try { up("company", { logo: await compressLogo(f) }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "This image could not be used."); }
  };

  return (
    <>
      <PageHeader title="Settings" subtitle="Company profile and application configuration" crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Administration" }, { label: "Settings" }]} />
      <div className="grid gap-5 lg:grid-cols-[240px_1fr]">
        <nav className="thin-scroll flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-2 shadow-sm lg:h-fit lg:flex-col">
          {SECTIONS.map((s) => (
            <button key={s.key} type="button" onClick={() => setSec(s.key)}
              className={cx("flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-left text-sm transition", sec === s.key ? "bg-blue-50 font-medium text-primary" : "text-slate-600 hover:bg-slate-50")}>
              {s.icon}{s.label}
            </button>
          ))}
        </nav>

        <div className="min-w-0">
          {sec === "company" && (
            <Card title="Company details" subtitle="Shown on the login screen, sidebar and receipts">
              <div className="mb-5 flex items-center gap-4">
                {d.company.logo ? <img src={d.company.logo} alt="Logo" className="h-16 w-16 rounded-xl border object-cover" /> :
                  <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-primary text-xl font-bold text-white">{d.company.logoText}</div>}
                <div className="space-y-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
                    <Upload size={15} /> Upload logo<input type="file" accept="image/*" className="hidden" onChange={(e) => { void onLogo(e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                  {d.company.logo && <button type="button" className="ml-2 text-xs text-red-600 hover:underline" onClick={() => up("company", { logo: undefined })}>Remove</button>}
                  <div className="text-xs text-slate-500">PNG/JPG, square works best, any size – compressed automatically. Without a logo, the initials below are used.</div>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Company name" required error={err.name}><input className={cx("input", err.name && "invalid")} value={d.company.name} onChange={(e) => up("company", { name: e.target.value })} /></Field>
                <Field label="Logo initials"><input className="input" maxLength={3} value={d.company.logoText} onChange={(e) => up("company", { logoText: e.target.value.toUpperCase() })} /></Field>
                <Field label="Tagline" className="sm:col-span-2"><input className="input" value={d.company.tagline} onChange={(e) => up("company", { tagline: e.target.value })} /></Field>
                <Field label="Phone" required error={err.phone}><input className={cx("input", err.phone && "invalid")} value={d.company.phone} onChange={(e) => up("company", { phone: e.target.value })} /></Field>
                <Field label="Email"><input className="input" value={d.company.email} onChange={(e) => up("company", { email: e.target.value })} /></Field>
                <Field label="Website"><input className="input" value={d.company.website} onChange={(e) => up("company", { website: e.target.value })} /></Field>
                <Field label="GSTIN"><input className="input" value={d.company.gstin} onChange={(e) => up("company", { gstin: e.target.value })} /></Field>
                <Field label="Address" required error={err.address} className="sm:col-span-2"><textarea rows={2} className={cx("input", err.address && "invalid")} value={d.company.address} onChange={(e) => up("company", { address: e.target.value })} /></Field>
              </div>
              {saveBar("company")}
            </Card>
          )}

          {sec === "receipt" && (
            <Card title="Receipt configuration">
              <div className="grid gap-6 xl:grid-cols-2">
                <div className="space-y-4">
                  <Field label="Receipt number prefix" hint={`Next receipt: ${d.receipt.prefix}-${new Date().getFullYear()}-000${(db.counters.payment || 0) + 1}`}><input className="input" value={d.receipt.prefix} onChange={(e) => up("receipt", { prefix: e.target.value.toUpperCase() })} /></Field>
                  <Field label="Footer message"><textarea rows={3} className="input" value={d.receipt.footer} onChange={(e) => up("receipt", { footer: e.target.value })} /></Field>
                  <Field label="Copies to print"><select className="input" value={d.receipt.copies} onChange={(e) => up("receipt", { copies: Number(e.target.value) })}><option value={1}>1 – Customer copy</option><option value={2}>2 – Customer + office copy</option></select></Field>
                  <Toggle checked={d.receipt.showOutstanding} onChange={(v) => up("receipt", { showOutstanding: v })} label="Show remaining outstanding on receipt" />
                  <div><Toggle checked={d.receipt.showCollector} onChange={(v) => up("receipt", { showCollector: v })} label="Show collector name on receipt" /></div>
                </div>
                <div>
                  <div className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Live preview</div>
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
                    <div className="mx-auto max-w-xs rounded-lg bg-white p-4 text-xs shadow-sm">
                      <div className="border-b pb-2 text-center"><div className="text-sm font-bold">{db.settings.company.name}</div><div className="text-slate-500">{db.settings.company.address}</div></div>
                      <div className="mt-2 flex justify-between"><span>Receipt No.</span><b>{d.receipt.prefix}-{new Date().getFullYear()}-000123</b></div>
                      <div className="flex justify-between"><span>Customer</span><span>Ramesh Kumar</span></div>
                      <div className="flex justify-between"><span>Amount</span><b>{money(1450)}</b></div>
                      {d.receipt.showCollector && <div className="flex justify-between"><span>Collected by</span><span>Kumar Selvam</span></div>}
                      {d.receipt.showOutstanding && <div className="flex justify-between"><span>Balance outstanding</span><span>{money(18850)}</span></div>}
                      <div className="mt-2 border-t pt-2 text-center text-slate-500">{d.receipt.footer}</div>
                    </div>
                  </div>
                </div>
              </div>
              {saveBar("receipt")}
            </Card>
          )}

          {sec === "emi" && (
            <Card title="EMI default settings" subtitle="Defaults pre-filled when creating EMI accounts">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Default EMI plan"><select className="input" value={d.emi.defaultPlanId} onChange={(e) => up("emi", { defaultPlanId: e.target.value })}>{db.plans.filter((p) => p.status === "Active").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
                <Field label="Grace period (days)" hint="Days after due date before an instalment counts as late"><NumInput min={0} className="input" value={d.emi.graceDays} onChange={(x) => up("emi", { graceDays: Math.max(0, x) })} /></Field>
                <Field label="Minimum down payment (%)"><NumInput min={0} max={90} className="input" value={d.emi.minDownPct} onChange={(x) => up("emi", { minDownPct: Math.max(0, x) })} /></Field>
                <Field label="Round instalments to"><select className="input" value={d.emi.roundTo} onChange={(e) => up("emi", { roundTo: Number(e.target.value) })}><option value={1}>Nearest ₹1</option><option value={5}>Nearest ₹5</option><option value={10}>Nearest ₹10</option><option value={50}>Nearest ₹50</option><option value={100}>Nearest ₹100</option></select></Field>
              </div>
              {saveBar("emi")}
            </Card>
          )}

          {sec === "paymentMethods" && (
            <Card title="Payment method settings" subtitle="Methods available on the payment collection screens">
              <div className="space-y-3">
                {(Object.keys(d.paymentMethods) as PaymentMethod[]).map((m) => (
                  <div key={m} className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3">
                    <div><div className="text-sm font-medium">{m}</div><div className="text-xs text-slate-500">{m === "Cash" ? "No reference required" : m === "UPI" ? "UPI transaction ID recorded as reference" : m === "Bank Transfer" ? "NEFT/IMPS UTR recorded as reference" : "Cheque or other instruments"}</div></div>
                    <Toggle checked={d.paymentMethods[m]} onChange={(v) => up("paymentMethods", { [m]: v } as Partial<Settings["paymentMethods"]>)} />
                  </div>
                ))}
              </div>
              {saveBar("paymentMethods")}
            </Card>
          )}

          {sec === "assignment" && (
            <Card title="Area assignment settings">
              <div className="space-y-4">
                <div><Toggle checked={d.assignment.allowMultipleAreas} onChange={(v) => up("assignment", { allowMultipleAreas: v })} label="Allow one agent to be assigned multiple areas" /></div>
                <div><Toggle checked={d.assignment.notifyAgentOnChange} onChange={(v) => up("assignment", { notifyAgentOnChange: v })} label="Notify agents when an area is assigned or transferred" /></div>
                <Alert tone="info">Rules enforced by the system: every area must have exactly one collection agent (chosen when the area is created, changed from the area page), and an agent who still has areas cannot be deactivated. Transfers never change historical payment records – each payment keeps its actual collector.</Alert>
              </div>
              {saveBar("assignment")}
            </Card>
          )}

          {sec === "security" && (
            <Card title="User security settings">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Minimum password length"><NumInput min={6} className="input" value={d.security.minPasswordLength} onChange={(x) => up("security", { minPasswordLength: x })} onBlur={() => d.security.minPasswordLength < 6 && up("security", { minPasswordLength: 6 })} /></Field>
                <Field label="Session timeout (minutes)"><NumInput min={5} className="input" value={d.security.sessionTimeoutMin} onChange={(x) => up("security", { sessionTimeoutMin: Math.max(0, x) })} /></Field>
                <Field label="Lock account after failed logins"><NumInput min={1} className="input" value={d.security.lockAfterFailed} onChange={(x) => up("security", { lockAfterFailed: Math.max(0, x) })} /></Field>
                <div className="flex items-end pb-2"><Toggle checked={d.security.twoFactor} onChange={(v) => up("security", { twoFactor: v })} label="Require OTP (two-factor) for admin login" /></div>
              </div>
              {saveBar("security")}
            </Card>
          )}

          {sec === "notifications" && (
            <Card title="Notification preferences" subtitle="In-app alerts for staff">
              <div className="grid gap-3 sm:grid-cols-2">
                <Toggle checked={d.notifications.agentDailyTarget} onChange={(v) => up("notifications", { agentDailyTarget: v })} label="Daily target reminder to agents" />
                <Toggle checked={d.notifications.channelEmail} onChange={(v) => up("notifications", { channelEmail: v })} label="Also by email" />
              </div>
              {saveBar("notifications")}
            </Card>
          )}

          {sec === "backup" && (
            <Card title="Backup settings">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                <div><div className="text-xs text-slate-500">Last backup</div><div className="text-sm font-semibold">{fmtDT(d.backup.lastBackup)}</div></div>
                <Button variant="outline" icon={<CloudUpload size={16} />} onClick={() => {
                  const at = nowISO();
                  // full data backup as a JSON file (until the backend runs scheduled server-side backups)
                  // passwords are never written to the backup file
                  const users = db.users.map((u) => { const c = { ...u }; delete c.password; return c; });
                  const blob = new Blob([JSON.stringify({ ...db, users, backupAt: at }, null, 2)], { type: "application/json" });
                  const a = document.createElement("a");
                  a.href = URL.createObjectURL(blob);
                  a.download = `emi-backup-${at.slice(0, 16).replace(/[:T]/g, "-")}.json`;
                  a.click();
                  URL.revokeObjectURL(a.href);
                  const next = { ...d, backup: { ...d.backup, lastBackup: at } };
                  setD(next); saveSettings({ ...db.settings, backup: next.backup }, "Backup (manual)");
                  toast.success("Backup file downloaded.");
                }}>Backup now</Button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex items-end pb-2"><Toggle checked={d.backup.auto} onChange={(v) => up("backup", { auto: v })} label="Automatic backups" /></div>
                <Field label="Frequency"><select className="input" value={d.backup.frequency} disabled={!d.backup.auto} onChange={(e) => up("backup", { frequency: e.target.value as "Daily" | "Weekly" })}><option>Daily</option><option>Weekly</option></select></Field>
                <Field label="Retain backups for (days)"><NumInput min={1} className="input" value={d.backup.retainDays} onChange={(x) => up("backup", { retainDays: Math.max(0, x) })} /></Field>
              </div>
              {saveBar("backup")}
            </Card>
          )}

          {DEV_TOOLS && sec === "seed" && (
            <Card title="Seed data" subtitle="Development only – this section is not shown in production builds">
              <Alert tone="warning" title="Local seed data">Until the backend is connected, data is stored in this browser. The seed data was generated on {fmtDT(db.seededOn)}. Reset to discard local changes and regenerate it relative to today.</Alert>
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                {[["Customers", db.customers.length], ["EMI accounts", db.accounts.length], ["Payments", db.payments.length], ["Activities", db.activities.length]].map(([l, v]) => (
                  <div key={l} className="rounded-lg border border-slate-200 p-3"><div className="text-xs text-slate-500">{l}</div><div className="text-lg font-semibold">{v}</div></div>
                ))}
              </div>
              <Button className="mt-5" variant="danger" icon={<RotateCcw size={16} />} onClick={async () => {
                if (await confirm({ title: "Reset to seed data?", message: "All local changes are discarded and the seed data is regenerated.", confirmText: "Reset data", tone: "danger" })) {
                  resetToSeed(); setD(structuredClone(useStore.getState().db.settings)); toast.success("Seed data reloaded.");
                }
              }}>Reset to seed data</Button>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
