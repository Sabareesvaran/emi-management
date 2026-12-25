"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Eye, EyeOff, Lock, User } from "lucide-react";
import { LoginScenes } from "@/components/LoginShowcase";
import { SEED_PASSWORD, useStore } from "@/lib/store";
import { DEV_TOOLS } from "@/lib/env";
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
    <div className="relative min-h-screen overflow-hidden">
      {/* full-screen photo scenes about the system */}
      <LoginScenes />

      {/* Form: a frosted card floating over the photos */}
      <div className="relative z-10 flex min-h-screen items-center justify-center px-4 pb-20 pt-10 lg:pb-44">
        <div className="w-full max-w-[420px]">
          <div className="glass-card anim-pop relative overflow-hidden rounded-[28px] border border-white/20 bg-[#0f1530]/45 p-7 text-white shadow-[0_30px_80px_-20px_rgb(0_0_0/0.6),inset_0_1px_0_rgb(255_255_255/0.15)] backdrop-blur-2xl backdrop-saturate-150 sm:p-9">
            <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#f5a524] via-[#f0782f] to-[#3657e8]" />
            <div className="flex flex-col items-center text-center">
              {company.logo ? <img src={company.logo} alt="" className="h-14 w-14 rounded-2xl object-cover ring-2 ring-white/25" /> :
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f5a524] to-[#f0782f] text-xl font-extrabold shadow-[0_10px_24px_-8px_rgb(245_165_36/0.9)]">{company.logoText}</div>}
              <div className="mt-3 text-sm font-semibold text-white/80">{company.name}</div>
              <h2 className="mt-4 text-[26px] font-extrabold tracking-tight">Welcome back</h2>
              <p className="mt-1 text-sm text-white/65">Sign in to continue to your account.</p>
            </div>
            <form className="mt-7 space-y-4" onSubmit={submit} noValidate>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-white/80">Username</span>
                <div className="relative">
                  <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
                  <input className={cx("input pl-9", err.username && "invalid")} value={f.username} autoComplete="username"
                    onChange={(e) => { setF({ ...f, username: e.target.value }); setErr({}); }} placeholder="e.g. admin" />
                </div>
                {err.username && <span className="mt-1 block text-xs text-rose-300">{err.username}</span>}
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-white/80">Password</span>
                <div className="relative">
                  <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
                  <input type={show ? "text" : "password"} className={cx("input px-9", err.password && "invalid")} value={f.password} autoComplete="current-password"
                    onChange={(e) => { setF({ ...f, password: e.target.value }); setErr({}); }} placeholder="••••••••" />
                  <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 hover:text-white" aria-label="Toggle password visibility">{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                </div>
                {err.password && <span className="mt-1 block text-xs text-rose-300">{err.password}</span>}
              </label>
              <div className="flex items-center justify-between text-sm">
                <label className="flex items-center gap-2 text-white/75">
                  <input type="checkbox" className="h-4 w-4 rounded border-white/30 accent-[#f5a524]" checked={f.remember} onChange={(e) => setF({ ...f, remember: e.target.checked })} /> Remember me
                </label>
                <button type="button" onClick={() => { setForgotUser(f.username); setForgot(true); }} className="font-medium text-[#ffc861] hover:underline">Forgot password?</button>
              </div>
              {err.form && <div className="rounded-xl border border-rose-300/30 bg-rose-500/15 px-3 py-2 text-sm text-rose-100">{err.form}</div>}
              <Button type="submit" size="lg" className="!mt-6 w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
            </form>
          </div>

          {DEV_TOOLS && <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-white/85 p-3 backdrop-blur-xl">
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

        </div>
      </div>
      <Modal open={forgot} onClose={() => setForgot(false)} title="Forgot password" size="sm"
        footer={<><Button variant="secondary" onClick={() => setForgot(false)}>Close</Button><Button onClick={requestReset}>Send request</Button></>}>
        <p className="text-sm text-slate-600">Enter your username. The administrator will reset your password and share a temporary password with you.</p>
        <input className="input mt-3" placeholder="Username" value={forgotUser} onChange={(e) => setForgotUser(e.target.value)} onKeyDown={(e) => e.key === "Enter" && requestReset()} />
      </Modal>
      <Toaster />
    </div>
  );
}
