"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { BarChart3, Eye, EyeOff, Lock, MapPin, RotateCcw, ShieldCheck, User, Wallet } from "lucide-react";
import { SEED_PASSWORD, useStore } from "@/lib/store";
import { DEV_TOOLS, TEMP_RESET_ON_LOGIN } from "@/lib/env";
import { Button, Modal, Toaster, toast } from "@/components/ui";
import { cx } from "@/lib/utils";

/** Development only: one-click login as seeded users. Never rendered in production builds. */
const QUICK_LOGINS = [
  { username: "admin", role: "Admin", name: "Arun Prakash", desc: "Full access – dashboard, areas, agents, reports, users & settings", color: "border-violet-200 hover:border-violet-400 bg-violet-50/40" },
  { username: "office", role: "Office User", name: "Lakshmi Narayanan", desc: "Register customers, create EMI accounts, office collections & receipts", color: "border-blue-200 hover:border-blue-400 bg-blue-50/40" },
  { username: "kumar", role: "Collection Agent", name: "Kumar Selvam", desc: "Field collections – Area A (Palani Town) & Area B (Ayakudi)", color: "border-cyan-200 hover:border-cyan-400 bg-cyan-50/40" },
  { username: "ravi", role: "Collection Agent", name: "Ravi Shankar", desc: "Field collections – Area C (Neikkarapatti) & Area D (Oddanchatram)", color: "border-cyan-200 hover:border-cyan-400 bg-cyan-50/40" },
];

export default function LoginPage() {
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const router = useRouter();
  const uid = useStore((s) => s.session.userId);
  const company = useStore((s) => s.db.settings.company);
  const login = useStore((s) => s.login);
  const sendNotification = useStore((s) => s.sendNotification);
  const users = useStore((s) => s.db.users);
  const [forgotUser, setForgotUser] = useState("");
  const requestReset = () => {
    const name = forgotUser.trim();
    if (!name) { toast.error("Enter your username."); return; }
    const u = users.find((x) => !x.deletedAt && x.username.toLowerCase() === name.toLowerCase());
    // tell every active administrator; the same message is shown whether or not the username exists
    if (u) users.filter((a) => a.role === "Admin" && a.status === "Active" && !a.deletedAt).forEach((a) => sendNotification({
      type: "Password Reset Request", channel: "In-app", recipient: a.name, recipientUserId: a.id,
      message: `${u.name} (@${u.username}) requested a password reset. Reset it under Users.`, status: "Unread", link: "/users",
    }));
    setForgot(false);
    toast.success("Request sent. The administrator will share a temporary password with you.");
  };
  const [f, setF] = useState({ username: "", password: "", remember: true });
  const [show, setShow] = useState(false);
  const [err, setErr] = useState<{ username?: string; password?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  // TEMPORARY – see TEMP_RESET_ON_LOGIN
  const [resetOpen, setResetOpen] = useState(false);
  const resetToSeed = useStore((s) => s.resetToSeed);
  const doReset = () => { resetToSeed(); setResetOpen(false); toast.success("Data has been reset to the initial seed data."); };

  useEffect(() => { if (mounted && uid) router.replace("/dashboard"); }, [mounted, uid, router]);

  const submit = (e?: React.FormEvent, creds?: { username: string; password: string }) => {
    e?.preventDefault();
    const c = creds || f;
    const ve: typeof err = {};
    if (!c.username.trim()) ve.username = "Username is required";
    if (!c.password) ve.password = "Password is required";
    setErr(ve);
    if (Object.keys(ve).length) return;
    setBusy(true);
    setTimeout(() => {
      const r = login(c.username, c.password, f.remember);
      setBusy(false);
      if (!r.ok) setErr({ form: r.error });
      else router.replace("/dashboard");
    }, 350);
  };

  if (!mounted) return null;
  return (
    <div className="flex min-h-screen bg-page">
      {/* Brand panel */}
      <div className="relative hidden w-[46%] flex-col justify-between overflow-hidden bg-navy-900 p-10 text-white lg:flex">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-primary/20" />
        <div className="absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-white/5" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-lg font-bold">{company.logoText}</div>
          <div><div className="text-lg font-semibold">{company.name}</div><div className="text-xs text-slate-400">{company.tagline}</div></div>
        </div>
        <div className="relative max-w-md">
          <h1 className="text-3xl font-semibold leading-tight">Home Appliance<br />EMI Management System</h1>
          <p className="mt-3 text-sm text-slate-300">One connected system for customer registration, EMI accounts, area-wise field collections and management reporting.</p>
          <ul className="mt-8 space-y-4 text-sm">
            {[
              [<MapPin key="1" size={18} />, "Area-based customer management with assigned collection agents"],
              [<Wallet key="2" size={18} />, "Office and field payment collection with instant receipts"],
              [<BarChart3 key="3" size={18} />, "Live dashboards, overdue ageing and agent performance"],
              [<ShieldCheck key="4" size={18} />, "Role-based access for Admin, Office and Agents"],
            ].map(([i, t], k) => (
              <li key={k} className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-blue-300">{i}</span>{t}</li>
            ))}
          </ul>
        </div>
        <div className="relative text-xs text-slate-500">© {new Date().getFullYear()} {company.name}</div>
      </div>

      {/* Form */}
      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary font-bold text-white">{company.logoText}</div>
            <div><div className="font-semibold">{company.name}</div><div className="text-xs text-slate-500">EMI Management System</div></div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <h2 className="text-xl font-semibold text-slate-900">Sign in</h2>
            <p className="mt-1 text-sm text-slate-500">Enter your credentials to access your account.</p>
            <form className="mt-6 space-y-4" onSubmit={submit} noValidate>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">Username</span>
                <div className="relative">
                  <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input className={cx("input pl-9", err.username && "invalid")} value={f.username} autoComplete="username"
                    onChange={(e) => { setF({ ...f, username: e.target.value }); setErr({}); }} placeholder="e.g. admin" />
                </div>
                {err.username && <span className="mt-1 block text-xs text-red-600">{err.username}</span>}
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">Password</span>
                <div className="relative">
                  <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input type={show ? "text" : "password"} className={cx("input px-9", err.password && "invalid")} value={f.password} autoComplete="current-password"
                    onChange={(e) => { setF({ ...f, password: e.target.value }); setErr({}); }} placeholder="••••••••" />
                  <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700" aria-label="Toggle password visibility">{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                </div>
                {err.password && <span className="mt-1 block text-xs text-red-600">{err.password}</span>}
              </label>
              <div className="flex items-center justify-between text-sm">
                <label className="flex items-center gap-2 text-slate-600">
                  <input type="checkbox" className="h-4 w-4 rounded border-slate-300 accent-primary" checked={f.remember} onChange={(e) => setF({ ...f, remember: e.target.checked })} /> Remember me
                </label>
                <button type="button" onClick={() => { setForgotUser(f.username); setForgot(true); }} className="font-medium text-primary hover:underline">Forgot password?</button>
              </div>
              {err.form && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{err.form}</div>}
              <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? "Signing in…" : "Login"}</Button>
            </form>
          </div>

          {DEV_TOOLS && <div className="mt-6 rounded-xl border border-dashed border-slate-300 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Dev: quick login</span>
              <span className="text-xs text-slate-400">Development only · not in production</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {QUICK_LOGINS.map((d) => (
                <button key={d.username} type="button" onClick={() => { setF({ ...f, username: d.username, password: SEED_PASSWORD }); submit(undefined, { username: d.username, password: SEED_PASSWORD }); }}
                  className={cx("rounded-xl border p-3 text-left transition", d.color)}>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{d.role}</div>
                  <div className="text-sm font-semibold text-slate-900">{d.name}</div>
                  <div className="mt-0.5 text-xs leading-snug text-slate-500">{d.desc}</div>
                </button>
              ))}
            </div>
          </div>}

          {/* TEMPORARY – remove with TEMP_RESET_ON_LOGIN */}
          {TEMP_RESET_ON_LOGIN && (
            <div className="mt-4 text-center">
              <button type="button" onClick={() => setResetOpen(true)} className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-red-600">
                <RotateCcw size={13} /> Reset data
              </button>
            </div>
          )}
        </div>
      </div>
      {TEMP_RESET_ON_LOGIN && (
        <Modal open={resetOpen} onClose={() => setResetOpen(false)} title="Reset data?" size="sm"
          footer={<><Button variant="secondary" onClick={() => setResetOpen(false)}>Cancel</Button><Button variant="danger" onClick={doReset}>Reset data</Button></>}>
          <p className="text-sm text-slate-600">All customers, EMI accounts, payments and other changes stored in this browser will be cleared and replaced with the initial seed data. This cannot be undone.</p>
        </Modal>
      )}
      <Modal open={forgot} onClose={() => setForgot(false)} title="Forgot password" size="sm"
        footer={<><Button variant="secondary" onClick={() => setForgot(false)}>Close</Button><Button onClick={requestReset}>Send request</Button></>}>
        <p className="text-sm text-slate-600">Enter your username. The administrator will reset your password and share a temporary password with you.</p>
        <input className="input mt-3" placeholder="Username" value={forgotUser} onChange={(e) => setForgotUser(e.target.value)} onKeyDown={(e) => e.key === "Enter" && requestReset()} />
      </Modal>
      <Toaster />
    </div>
  );
}
