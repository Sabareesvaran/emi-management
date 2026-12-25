"use client";
/* Application chrome: role-aware sidebar, header (title, notifications, profile menu,
   plus the development-only user switcher) and route guard. */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  Activity, AlertTriangle, BarChart3, Bell, Boxes, ChevronDown, ClipboardList, Code2, CreditCard, FileText,
  LayoutDashboard, LogOut, MapPin, Menu, Receipt, RotateCcw, Settings, ShieldCheck, UserCheck, UserCog, Users, Wallet, X, KeyRound,
} from "lucide-react";
import { MODULES, NAV_GROUPS } from "@/lib/permissions";
import { useCan, useMe, useStore } from "@/lib/store";
import { DEV_TOOLS } from "@/lib/env";
import { agentOfUser, roleName } from "@/lib/selectors";
import type { ModuleKey, PermAction } from "@/lib/types";
import { ROLE_LABEL } from "@/lib/types";
import { cx, fmtDT, relDays } from "@/lib/utils";
import { LeaveGuardHost } from "@/components/LeaveGuard";
import { NavTracker } from "@/components/NavTracker";
import { Avatar, Button, ConfirmProvider, Field, Modal, Toaster, toast, useConfirm } from "@/components/ui";

const ICONS: Record<ModuleKey, ReactNode> = {
  dashboard: <LayoutDashboard size={18} />, customers: <Users size={18} />, products: <Boxes size={18} />, areas: <MapPin size={18} />,
  plans: <ClipboardList size={18} />, accounts: <FileText size={18} />, collection: <Wallet size={18} />,
  receipts: <Receipt size={18} />, agents: <UserCheck size={18} />, overdue: <AlertTriangle size={18} />, users: <UserCog size={18} />,
  reports: <BarChart3 size={18} />, roles: <ShieldCheck size={18} />, notifications: <Bell size={18} />, activity: <Activity size={18} />, settings: <Settings size={18} />,
  mycollections: <CreditCard size={18} />,
};
const AGENT_LABEL: Partial<Record<ModuleKey, string>> = { customers: "My Customers", areas: "My Areas", accounts: "EMI Accounts", collection: "Collect Payment", receipts: "My Receipts", overdue: "Overdue Customers" };

/** Which module (and action) a URL belongs to – used by the guard and header */
export function routeInfo(path: string): { module: ModuleKey | null; action: PermAction } {
  const seg = path.split("/").filter(Boolean);
  const mod = MODULES.find((m) => m.href === "/" + seg[0]);
  const action: PermAction = seg.includes("new") ? "create" : seg.includes("edit") ? "edit" : "view";
  return { module: mod?.key || null, action };
}

const useMounted = () => useSyncExternalStore(() => () => {}, () => true, () => false);

export function AppShell({ children }: { children: ReactNode }) {
  const mounted = useMounted();
  const me = useMe();
  const router = useRouter();
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => { if (mounted && !me) router.replace("/login"); }, [mounted, me, router]);

  if (!mounted || !me) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Loading…</div>;
  }
  return (
    <ConfirmProvider>
      <div className="min-h-screen lg:pl-64">
        <Suspense fallback={null}><NavTracker /></Suspense>
        <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
        <Header onMenu={() => setNavOpen(true)} />
        <main className="mx-auto max-w-[1500px] px-3 py-5 sm:px-6 lg:px-8">
          <Guard>{children}</Guard>
        </main>
        <Footer />
      </div>
      <LeaveGuardHost />
      <Toaster />
    </ConfirmProvider>
  );
}

function Footer() {
  const company = useStore((s) => s.db.settings.company.name);
  return <footer className="no-print px-6 pb-6 text-center text-xs text-slate-400">© {new Date().getFullYear()} {company} · EMI Management System</footer>;
}

function Guard({ children }: { children: ReactNode }) {
  const path = usePathname();
  const can = useCan();
  const me = useMe()!;
  const db = useStore((s) => s.db);
  const { module, action } = routeInfo(path);
  if (module && !can(module, action)) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-red-600"><ShieldCheck size={28} /></div>
        <h1 className="text-lg font-semibold text-slate-900">Access restricted</h1>
        <p className="mt-2 text-sm text-slate-500">
          Your role <b>{roleName(db, me)}</b> does not have <b>{action}</b> permission for <b>{MODULES.find((m) => m.key === module)?.label}</b>.
          Contact the administrator if you need access.
        </p>
        <Button className="mt-6" href="/dashboard">Go to dashboard</Button>
      </div>
    );
  }
  return <>{children}</>;
}

function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const path = usePathname();
  const can = useCan();
  const me = useMe()!;
  const db = useStore((s) => s.db);
  const company = db.settings.company;
  const groups = NAV_GROUPS.map((g) => ({ g, items: MODULES.filter((m) => m.group === g && can(m.key)) })).filter((x) => x.items.length);

  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden" onClick={onClose} />}
      <aside className={cx("no-print fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-navy-900 text-slate-300 transition-transform lg:translate-x-0", open ? "translate-x-0" : "-translate-x-full")}>
        <div className="flex h-16 items-center gap-3 border-b border-white/10 px-5">
          {company.logo ? <img src={company.logo} alt="" className="h-9 w-9 rounded-lg object-cover" /> :
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-sm font-bold text-white">{company.logoText}</div>}
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-semibold text-white">{company.name}</div>
            <div className="text-[11px] text-slate-400">EMI Management System</div>
          </div>
          <button type="button" onClick={onClose} className="ml-auto rounded p-1 text-slate-400 hover:text-white lg:hidden" aria-label="Close menu"><X size={18} /></button>
        </div>
        <nav className="dark-scroll flex-1 overflow-y-auto px-3 py-4">
          {groups.map(({ g, items }) => (
            <div key={g} className="mb-4">
              <div className="mb-1.5 px-3 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">{g}</div>
              {items.map((m) => {
                const active = path === m.href || path.startsWith(m.href + "/");
                return (
                  <Link key={m.key} href={m.href} onClick={onClose}
                    className={cx("mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] transition",
                      active ? "bg-primary text-white shadow" : "hover:bg-navy-800 hover:text-white")}>
                    {ICONS[m.key]}
                    <span className="truncate">{(me.role === "Agent" && AGENT_LABEL[m.key]) || m.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="border-t border-white/10 p-3">
          <div className="flex items-center gap-3 rounded-lg bg-navy-800 px-3 py-2.5">
            <Avatar name={me.name} size={32} />
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-medium text-white">{me.name}</div>
              <div className="text-[11px] text-slate-400">{roleName(db, me)}</div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

function useClickAway(cb: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const cbRef = useRef(cb);
  useEffect(() => { cbRef.current = cb; });
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) cbRef.current(); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  return ref;
}

function Header({ onMenu }: { onMenu: () => void }) {
  const path = usePathname();
  const router = useRouter();
  const me = useMe()!;
  const db = useStore((s) => s.db);
  const { logout, switchUser, resetToSeed, markAllRead, markNotification } = useStore.getState();
  const confirm = useConfirm();
  const [menu, setMenu] = useState<"" | "bell" | "user" | "role">("");
  const ref = useClickAway(() => setMenu(""));
  const [pwOpen, setPwOpen] = useState(false);
  const { module } = routeInfo(path);
  const title = module ? (me.role === "Agent" && AGENT_LABEL[module]) || MODULES.find((m) => m.key === module)!.label : "Dashboard";
  const can = useCan();
  const mine = db.notifications.filter((n) => n.recipientUserId === me.id);
  const unread = mine.filter((n) => n.status === "Unread").length;
  const agent = agentOfUser(db, me.id);
  const activeUsers = db.users.filter((u) => u.status === "Active" && !u.deletedAt);

  return (
    <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/95 px-3 backdrop-blur sm:px-6 lg:px-8" ref={ref}>
      <button type="button" onClick={onMenu} className="rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Open menu"><Menu size={20} /></button>
      <div className="min-w-0 flex-1">
        <div className="truncate text-base font-semibold text-slate-900">{title}</div>
        <div className="hidden text-xs text-slate-500 sm:block">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}</div>
      </div>

      {/* Development tool: switch user without a password (never in production builds) */}
      {DEV_TOOLS && <div className="relative">
        <button type="button" onClick={() => setMenu(menu === "role" ? "" : "role")} title="Development only – not shown in production"
          className="flex items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100">
          <Code2 size={14} /> <span className="hidden sm:inline">Dev: switch user</span><ChevronDown size={14} />
        </button>
        {menu === "role" && (
          <div className="absolute right-0 mt-2 w-72 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="border-b border-slate-100 px-4 py-2.5 text-xs text-slate-500">Development only: log in as another user to check role-based access.</div>
            {(["Admin", "Office", "Agent"] as const).map((role) => (
              <div key={role} className="py-1">
                <div className="px-4 pt-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">{ROLE_LABEL[role]}</div>
                {activeUsers.filter((u) => u.role === role).map((u) => (
                  <button key={u.id} type="button" disabled={u.id === me.id}
                    onClick={() => { switchUser(u.id); setMenu(""); router.push("/dashboard"); toast.info(<>Now logged in as <b>{u.name}</b> ({roleName(db, u)})</>); }}
                    className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm hover:bg-slate-50 disabled:bg-blue-50">
                    <Avatar name={u.name} size={26} />
                    <span className="flex-1 truncate">{u.name}</span>
                    {u.id === me.id && <span className="text-[11px] text-primary">current</span>}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>}

      {/* Notifications */}
      <div className="relative">
        <button type="button" onClick={() => setMenu(menu === "bell" ? "" : "bell")} className="relative rounded-full p-2 text-slate-600 hover:bg-slate-100" aria-label="Notifications">
          <Bell size={20} />
          {unread > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{unread}</span>}
        </button>
        {menu === "bell" && (
          <div className="absolute right-0 mt-2 w-[min(92vw,360px)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <span className="text-sm font-semibold">Notifications</span>
              {unread > 0 && <button type="button" className="text-xs text-primary hover:underline" onClick={() => markAllRead(me.id)}>Mark all read</button>}
            </div>
            <div className="thin-scroll max-h-96 overflow-y-auto">
              {mine.length === 0 && <div className="px-4 py-8 text-center text-sm text-slate-500">You&apos;re all caught up.</div>}
              {mine.slice(0, 12).map((n) => (
                <button key={n.id} type="button" onClick={() => { markNotification(n.id, "Read"); setMenu(""); if (n.link) router.push(n.link); }}
                  className={cx("flex w-full gap-3 border-b border-slate-50 px-4 py-3 text-left hover:bg-slate-50", n.status === "Unread" && "bg-blue-50/50")}>
                  <span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.status === "Unread" ? "bg-primary" : "bg-transparent")} />
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold text-slate-800">{n.type}</span>
                    <span className="block text-sm text-slate-600">{n.message}</span>
                    <span className="mt-0.5 block text-[11px] text-slate-400">{relDays(n.at.slice(0, 10))} · {fmtDT(n.at).split(", ")[1]}</span>
                  </span>
                </button>
              ))}
            </div>
            {can("notifications") && <Link href="/notifications" onClick={() => setMenu("")} className="block border-t border-slate-100 px-4 py-2.5 text-center text-xs font-medium text-primary hover:bg-slate-50">Open notification centre</Link>}
          </div>
        )}
      </div>

      {/* Profile */}
      <div className="relative">
        <button type="button" onClick={() => setMenu(menu === "user" ? "" : "user")} className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-slate-100">
          <Avatar name={me.name} size={32} />
          <span className="hidden text-left leading-tight md:block">
            <span className="block text-sm font-medium text-slate-800">{me.name}</span>
            <span className="block text-[11px] text-slate-500">{roleName(db, me)}</span>
          </span>
          <ChevronDown size={14} className="hidden text-slate-400 md:block" />
        </button>
        {menu === "user" && (
          <div className="absolute right-0 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="border-b border-slate-100 px-4 py-3">
              <div className="text-sm font-semibold text-slate-900">{me.name}</div>
              <div className="text-xs text-slate-500">@{me.username} · {roleName(db, me)}</div>
              {agent && <div className="mt-1 text-xs text-slate-500">Agent ID {agent.id}</div>}
              <div className="mt-1 text-[11px] text-slate-400">Last login {fmtDT(me.lastLogin)}</div>
            </div>
            <button type="button" className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm hover:bg-slate-50" onClick={() => { setMenu(""); setPwOpen(true); }}><KeyRound size={16} /> Change password</button>
            {DEV_TOOLS && me.role === "Admin" && (
              <button type="button" className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm hover:bg-slate-50" title="Development only – not shown in production" onClick={async () => {
                setMenu("");
                if (await confirm({ title: "Reset to seed data?", message: "Development only. All local changes (new customers, payments, areas…) are discarded and the seed data is regenerated for today’s date.", confirmText: "Reset data", tone: "danger" })) {
                  resetToSeed(); toast.success("Seed data reloaded.");
                }
              }}><RotateCcw size={16} /> Dev: reset to seed data</button>
            )}
            <button type="button" className="flex w-full items-center gap-2.5 border-t border-slate-100 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50" onClick={() => { logout(); router.replace("/login"); }}><LogOut size={16} /> Logout</button>
          </div>
        )}
      </div>
      <ChangePassword open={pwOpen} onClose={() => setPwOpen(false)} />
    </header>
  );
}

function ChangePassword({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [v, setV] = useState({ cur: "", n1: "", n2: "" });
  const [err, setErr] = useState("");
  const minLen = useStore((s) => s.db.settings.security.minPasswordLength);
  const changePassword = useStore((s) => s.changePassword);
  const save = () => {
    if (!v.cur) return setErr("Enter your current password");
    if (v.n1.length < minLen) return setErr(`New password must be at least ${minLen} characters`);
    if (v.n1 !== v.n2) return setErr("Passwords do not match");
    const r = changePassword(v.cur, v.n1);
    if (!r.ok) return setErr(r.error);
    toast.success("Your password has been changed.");
    setV({ cur: "", n1: "", n2: "" }); setErr(""); onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title="Change password" size="sm" footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save}>Update password</Button></>}>
      <div className="space-y-3">
        <Field label="Current password" required><input type="password" className="input" value={v.cur} onChange={(e) => setV({ ...v, cur: e.target.value })} /></Field>
        <Field label="New password" required hint={`Minimum ${minLen} characters`}><input type="password" className="input" value={v.n1} onChange={(e) => setV({ ...v, n1: e.target.value })} /></Field>
        <Field label="Confirm new password" required><input type="password" className="input" value={v.n2} onChange={(e) => setV({ ...v, n2: e.target.value })} /></Field>
        {err && <div className="text-sm text-red-600">{err}</div>}
      </div>
    </Modal>
  );
}
