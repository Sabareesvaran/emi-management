"use client";
/* Design-system primitives shared by every screen. */
import Link from "next/link";
import { ArrowLeft, ChevronRight, X, Inbox, CheckCircle2, AlertTriangle, Info, XCircle } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { create } from "zustand";
import { cx, initials } from "@/lib/utils";
import { setPageTitle, usePrevPage } from "@/lib/nav";
import { usePathname } from "next/navigation";
import { MODULE_ICON, MODULE_TONE, moduleOfPath } from "@/components/moduleTheme";

/* ---------------- Buttons ---------------- */
type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "success" | "outline";
const BTN: Record<BtnVariant, string> = {
  primary: "bg-gradient-to-b from-[#4a6af0] to-primary text-white shadow-[0_6px_16px_-6px_rgb(54_87_232/0.7),inset_0_1px_0_rgb(255_255_255/0.22)] hover:to-primary-dark hover:shadow-[0_8px_20px_-6px_rgb(54_87_232/0.8)]",
  secondary: "bg-white/90 text-slate-700 border border-slate-200 hover:border-slate-300 hover:bg-white shadow-[0_1px_2px_rgb(29_39_66/0.06)]",
  outline: "bg-white/80 text-primary border border-primary/25 hover:bg-primary/5 hover:border-primary/40",
  ghost: "text-slate-600 hover:bg-slate-900/5",
  danger: "bg-gradient-to-b from-rose-500 to-red-600 text-white shadow-[0_6px_16px_-6px_rgb(225_29_72/0.6)] hover:to-red-700",
  success: "bg-gradient-to-b from-emerald-500 to-emerald-600 text-white shadow-[0_6px_16px_-6px_rgb(16_185_129/0.6)] hover:to-emerald-700",
};
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: BtnVariant; size?: "sm" | "md" | "lg"; icon?: ReactNode; href?: string;
}
export function Button({ variant = "primary", size = "md", icon, href, className, children, ...rest }: ButtonProps) {
  const cls = cx(
    "inline-flex items-center justify-center gap-2 rounded-[10px] font-semibold transition duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:opacity-50 disabled:pointer-events-none disabled:shadow-none whitespace-nowrap",
    size === "sm" ? "px-2.5 py-1.5 text-xs" : size === "lg" ? "px-5 py-3 text-base" : "px-3.5 py-2 text-sm",
    BTN[variant], className
  );
  if (href) return <Link href={href} className={cls}>{icon}{children}</Link>;
  return <button type="button" className={cls} {...rest}>{icon}{children}</button>;
}
export function IconButton({ title, onClick, children, href, tone = "default" }: { title: string; onClick?: () => void; children: ReactNode; href?: string; tone?: "default" | "danger" | "primary" }) {
  const cls = cx("inline-flex h-8 w-8 items-center justify-center rounded-md transition",
    tone === "danger" ? "text-red-600 hover:bg-red-50" : tone === "primary" ? "text-primary hover:bg-primary/8" : "text-slate-500 hover:bg-slate-900/5 hover:text-slate-800");
  if (href) return <Link href={href} title={title} aria-label={title} className={cls}>{children}</Link>;
  return <button type="button" title={title} aria-label={title} onClick={onClick} className={cls}>{children}</button>;
}

/* ---------------- Cards / layout ---------------- */
export function Card({ title, subtitle, actions, children, className, bodyClass, id }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string; id?: string }) {
  return (
    <section id={id} className={cx("surface rounded-2xl", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 px-4 py-3.5 sm:px-5">
          <div>
            {title && <h3 className="text-[15px] font-bold text-ink">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx("p-4 sm:p-5", bodyClass)}>{children}</div>
    </section>
  );
}

export interface Crumb { label: string; href?: string }
/** `title` names the page (Back links, history); `heading` optionally shows richer content in its place. */
export function PageHeader({ title, heading, subtitle, crumbs, actions }: { title: string; heading?: ReactNode; subtitle?: ReactNode; crumbs?: Crumb[]; actions?: ReactNode }) {
  // Back returns to the page the user came from (a customer, an account, the dashboard …);
  // when the page was opened directly it falls back to the parent: the nearest linked breadcrumb (never Home)
  const pathname = usePathname();
  const prev = usePrevPage();
  useEffect(() => { setPageTitle(pathname + window.location.search, title); }, [pathname, title]);
  const crumbParent = crumbs?.slice(1, -1).reverse().find((c) => c.href);
  const parent = prev ? { href: prev.url, label: prev.title || "previous page" } : crumbParent ? { href: crumbParent.href!, label: crumbParent.label } : null;
  const mod = moduleOfPath(pathname);
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {crumbs && crumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="mb-1 flex flex-wrap items-center gap-1 text-xs text-slate-500">
            {crumbs.map((c, i) => (
              <span key={i} className="flex items-center gap-1">
                {i > 0 && <ChevronRight size={12} />}
                {c.href ? <Link href={c.href} className="hover:text-primary">{c.label}</Link> : <span className="text-slate-700">{c.label}</span>}
              </span>
            ))}
          </nav>
        )}
        <div className="flex items-center gap-2">
          {parent && (
            <Link href={parent.href} title={`Back to ${parent.label}`} aria-label={`Back to ${parent.label}`}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/80 bg-white/80 text-slate-500 shadow-[0_1px_2px_rgb(29_39_66/0.06)] backdrop-blur transition hover:-translate-x-0.5 hover:text-primary">
              <ArrowLeft size={16} />
            </Link>
          )}
          {!parent && <span aria-hidden className={cx("hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/80 ring-1 ring-slate-200/70 sm:inline-flex", MODULE_TONE[mod].text)}>{MODULE_ICON[mod](19)}</span>}
          <h1 className="text-xl font-extrabold text-ink sm:text-[26px]">{heading ?? title}</h1>
        </div>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ---------------- KPI tile ---------------- */
const TONES = {
  blue: "bg-blue-500/10 text-blue-600", green: "bg-emerald-500/10 text-emerald-600",
  amber: "bg-amber-500/12 text-amber-600", red: "bg-rose-500/10 text-rose-600",
  violet: "bg-violet-500/10 text-violet-600", slate: "bg-slate-500/10 text-slate-600",
  cyan: "bg-cyan-500/10 text-cyan-700", orange: "bg-orange-500/10 text-orange-600",
};
/* light wash behind each KPI tile, so figures of different kinds are told apart at a glance */
const TONE_WASH: Record<keyof typeof TONES, string> = {
  blue: "from-blue-50/90", green: "from-emerald-50/90", amber: "from-amber-50/90", red: "from-rose-50/90",
  violet: "from-violet-50/90", slate: "from-slate-100/80", cyan: "from-cyan-50/90", orange: "from-orange-50/90",
};
const TONE_GLOW: Record<keyof typeof TONES, string> = {
  blue: "bg-blue-400", green: "bg-emerald-400", amber: "bg-amber-400", red: "bg-rose-400",
  violet: "bg-violet-400", slate: "bg-slate-300", cyan: "bg-cyan-400", orange: "bg-orange-400",
};
export type Tone = keyof typeof TONES;
export function Kpi({ label, value, sub, icon, tone = "blue", href, alert }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: Tone; href?: string; alert?: boolean }) {
  const body = (
    <div className={cx("surface relative flex h-full items-start gap-3 overflow-hidden rounded-2xl bg-gradient-to-br to-white/70 p-4", TONE_WASH[tone], alert && "!border-rose-200", href && "lift")}>
      <span aria-hidden className={cx("pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full opacity-15 blur-2xl", TONE_GLOW[tone])} />
      {icon && <div className={cx("relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl [&_svg]:h-[19px] [&_svg]:w-[19px] [&_svg]:stroke-[1.75]", TONES[tone])}>{icon}</div>}
      <div className="relative min-w-0">
        <div className="text-xs font-semibold text-slate-500">{label}</div>
        <div className="mt-0.5 truncate text-xl font-extrabold text-ink">{value}</div>
        {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
      </div>
    </div>
  );
  return href ? <Link href={href} className="block h-full">{body}</Link> : body;
}

/* ---------------- Badges ---------------- */
const BADGE: Record<string, string> = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/20", red: "bg-red-50 text-red-700 ring-red-600/20",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/25", blue: "bg-blue-50 text-blue-700 ring-blue-600/20",
  slate: "bg-slate-100 text-slate-600 ring-slate-500/20", violet: "bg-violet-50 text-violet-700 ring-violet-600/20",
  orange: "bg-orange-50 text-orange-700 ring-orange-600/20", cyan: "bg-cyan-50 text-cyan-800 ring-cyan-600/20",
};
const STATUS_TONE: Record<string, string> = {
  Active: "green", Completed: "blue", Overdue: "red", Cancelled: "slate", Inactive: "slate", Paid: "green",
  Partial: "amber", "Due Today": "orange", Upcoming: "slate", Reversed: "red", Delivered: "green", Sent: "blue",
  Failed: "red", Pending: "amber", Read: "slate", Unread: "blue", Office: "violet", Field: "cyan", Login: "green",
  Logout: "slate", "Failed login": "red", Unassigned: "amber", "No active EMI": "slate", Admin: "violet",
  "Office User": "blue", "Collection Agent": "cyan", Agent: "cyan",
  "Awaiting approval": "amber", Approved: "green", Rejected: "red", Reported: "orange", Dismissed: "slate",
};
export function Badge({ children, tone, dot = true }: { children: ReactNode; tone?: string; dot?: boolean }) {
  const t = tone || STATUS_TONE[String(children)] || "slate";
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset", BADGE[t])}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />}
      {children}
    </span>
  );
}

export function Avatar({ name, size = 32, src }: { name: string; size?: number; src?: string }) {
  const hue = [...name].reduce((h, c) => h + c.charCodeAt(0), 0) % 360;
  if (src) return <img src={src} alt={name} style={{ width: size, height: size }} className="rounded-full object-cover" />;
  return (
    <span style={{ width: size, height: size, background: `hsl(${hue} 55% 92%)`, color: `hsl(${hue} 50% 32%)`, fontSize: size * 0.38 }}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold">{initials(name)}</span>
  );
}

export function Progress({ value, tone }: { value: number; tone?: "auto" | "blue" }) {
  const v = Math.max(0, Math.min(100, value));
  const color = tone === "blue" ? "bg-primary" : v >= 90 ? "bg-emerald-500" : v >= 60 ? "bg-blue-500" : v >= 35 ? "bg-amber-500" : "bg-red-500";
  return <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70"><div className={cx("h-full rounded-full transition-[width] duration-700 ease-out", color)} style={{ width: `${v}%` }} /></div>;
}

export function Empty({ title = "No records found", hint, icon, action }: { title?: string; hint?: ReactNode; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-100 to-indigo-50 text-indigo-300 ring-1 ring-white">{icon || <Inbox size={24} />}</div>
      <div className="text-sm font-medium text-slate-700">{title}</div>
      {hint && <div className="mt-1 max-w-sm text-xs text-slate-500">{hint}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-dashed border-slate-100 py-2 text-sm last:border-0">
      <span className="shrink-0 text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-800">{children}</span>
    </div>
  );
}

export function Alert({ tone = "info", title, children }: { tone?: "info" | "warning" | "danger" | "success"; title?: string; children?: ReactNode }) {
  const map = {
    info: ["border-blue-200 bg-blue-50 text-blue-900", <Info key="i" size={18} className="text-blue-600" />],
    warning: ["border-amber-200 bg-amber-50 text-amber-900", <AlertTriangle key="w" size={18} className="text-amber-600" />],
    danger: ["border-red-200 bg-red-50 text-red-900", <XCircle key="d" size={18} className="text-red-600" />],
    success: ["border-emerald-200 bg-emerald-50 text-emerald-900", <CheckCircle2 key="s" size={18} className="text-emerald-600" />],
  } as const;
  return (
    <div className={cx("flex gap-3 rounded-lg border px-3.5 py-3 text-sm", map[tone][0])}>
      <span className="mt-0.5 shrink-0">{map[tone][1]}</span>
      <div>{title && <div className="font-semibold">{title}</div>}{children && <div className={title ? "mt-0.5" : ""}>{children}</div>}</div>
    </div>
  );
}

/* ---------------- Tabs ---------------- */
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { key: T; label: ReactNode; count?: number }[]; value: T; onChange: (k: T) => void }) {
  return (
    <div className="thin-scroll mb-4 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl border border-white/70 bg-white/55 p-1 shadow-[0_1px_2px_rgb(29_39_66/0.05)] backdrop-blur">
      {tabs.map((t) => (
        <button key={t.key} type="button" onClick={() => onChange(t.key)}
          className={cx("flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-semibold transition",
            value === t.key ? "bg-white text-primary shadow-[0_2px_8px_-2px_rgb(54_87_232/0.25)]" : "text-slate-500 hover:bg-white/60 hover:text-slate-800")}>
          {t.label}
          {t.count !== undefined && <span className={cx("rounded-full px-1.5 text-xs", value === t.key ? "bg-primary/10" : "bg-slate-900/5")}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* Segmented control (e.g. date presets) */
export function Segmented<T extends string>({ options, value, onChange }: { options: { key: T; label: string }[]; value: T; onChange: (k: T) => void }) {
  return (
    <div className="inline-flex rounded-xl border border-slate-200/80 bg-white/70 p-0.5 shadow-[0_1px_2px_rgb(29_39_66/0.05)] backdrop-blur">
      {options.map((o) => (
        <button key={o.key} type="button" onClick={() => onChange(o.key)}
          className={cx("rounded-[9px] px-3 py-1.5 text-xs font-semibold transition", value === o.key ? "bg-gradient-to-b from-[#4a6af0] to-primary text-white shadow-[0_4px_10px_-4px_rgb(54_87_232/0.7)]" : "text-slate-600 hover:bg-slate-900/5")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------------- Form fields ---------------- */
export function Field({ label, required, error, hint, children, className }: { label: string; required?: boolean; error?: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}{required && <span className="ml-0.5 text-red-500">*</span>}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-red-600">{error}</span> : hint ? <span className="mt-1 block text-xs text-slate-500">{hint}</span> : null}
    </label>
  );
}
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean }) {
  return (
    <label className={cx("inline-flex items-center gap-2.5 text-sm", disabled ? "opacity-60" : "cursor-pointer")}>
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cx("relative h-5 w-9 shrink-0 rounded-full transition", checked ? "bg-gradient-to-r from-[#4a6af0] to-primary shadow-[0_2px_8px_-2px_rgb(54_87_232/0.6)]" : "bg-slate-300")}>
        <span className={cx("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition", checked ? "left-[18px]" : "left-0.5")} />
      </button>
      {label && <span className="text-slate-700">{label}</span>}
    </label>
  );
}
export function SearchInput({ value, onChange, placeholder = "Search…", className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={cx("relative", className)}>
      <svg className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
      <input className="input pl-9" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}

/** Minimal form-validation helper: rules return an error message or "" */
export function useForm<T extends Record<string, unknown>>(initial: T) {
  const [values, setValues] = useState<T>(initial);
  const [start] = useState(() => JSON.stringify(initial));
  const [errors, setErrors] = useState<Partial<Record<keyof T, string>>>({});
  const set = useCallback(<K extends keyof T>(k: K, v: T[K]) => {
    setValues((s) => ({ ...s, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  }, []);
  const validate = (rules: Partial<Record<keyof T, (v: T[keyof T], all: T) => string | undefined | false>>) => {
    const e: Partial<Record<keyof T, string>> = {};
    (Object.keys(rules) as (keyof T)[]).forEach((k) => { const m = rules[k]!(values[k], values); if (m) e[k] = m; });
    setErrors(e);
    if (Object.keys(e).length) {
      setTimeout(() => document.querySelector<HTMLElement>(".input.invalid")?.focus(), 0);
      return false;
    }
    return true;
  };
  /** true once anything differs from the initial values (used by the unsaved-changes guard) */
  const dirty = JSON.stringify(values) !== start;
  return { values, set, setValues, errors, setErrors, validate, dirty };
}
export const req = (label: string) => (v: unknown) => (v === undefined || v === null || String(v).trim() === "" ? `${label} is required` : undefined);
export const mobileRule = (required = true) => (v: unknown) => {
  const s = String(v || "").trim();
  if (!s) return required ? "Mobile number is required" : undefined;
  return /^[6-9]\d{9}$/.test(s) ? undefined : "Enter a valid 10-digit Indian mobile number";
};

/* ---------------- Modal ---------------- */
/** `dirty`: the popup holds unsaved entries – a stray click outside or Esc then does not close it (Cancel / ✕ still do). */
export function Modal({ open, onClose, title, children, footer, size = "md", dirty }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; size?: "sm" | "md" | "lg" | "xl"; dirty?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  // latest close handler / dirty flag, so the open-effect (focus, scroll lock) runs only when the popup opens
  const latest = useRef({ onClose, dirty });
  useEffect(() => { latest.current = { onClose, dirty }; });
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && !latest.current.dirty && latest.current.onClose();
    document.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    setTimeout(() => ref.current?.querySelector<HTMLElement>("input,select,textarea")?.focus(), 30);
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [open]);
  if (!open) return null;
  const w = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-5xl" }[size];
  return (
    <div className="anim-fade no-print fixed inset-0 z-50 flex items-end justify-center bg-[#141a3a]/35 p-0 backdrop-blur-[6px] sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && !dirty && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" className={cx("anim-pop flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-white shadow-[var(--shadow-pop)] ring-1 ring-slate-900/5 sm:rounded-3xl", w)}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-bold text-ink">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={18} /></button>
        </div>
        <div className="thin-scroll overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 rounded-b-3xl border-t border-slate-100 bg-slate-50/70 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------------- Confirm dialog (promise based) ---------------- */
interface ConfirmOpts { title: string; message: ReactNode; confirmText?: string; tone?: "primary" | "danger"; requireReason?: string }
type ConfirmFn = (o: ConfirmOpts) => Promise<false | { reason: string }>;
const ConfirmCtx = createContext<ConfirmFn>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: false | { reason: string }) => void }) | null>(null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const confirm = useCallback<ConfirmFn>((o) => new Promise((resolve) => { setReason(""); setErr(""); setState({ ...o, resolve }); }), []);
  const close = (v: false | { reason: string }) => { state?.resolve(v); setState(null); };
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <Modal open={!!state} onClose={() => close(false)} title={state?.title} size="sm"
        footer={<>
          <Button variant="secondary" onClick={() => close(false)}>Cancel</Button>
          <Button variant={state?.tone === "danger" ? "danger" : "primary"} onClick={() => {
            if (state?.requireReason && !reason.trim()) { setErr("Please enter a reason"); return; }
            close({ reason });
          }}>{state?.confirmText || "Confirm"}</Button>
        </>}>
        <div className="text-sm text-slate-600">{state?.message}</div>
        {state?.requireReason && (
          <Field label={state.requireReason} required error={err} className="mt-4">
            <textarea className={cx("input", err && "invalid")} rows={2} value={reason} onChange={(e) => { setReason(e.target.value); setErr(""); }} />
          </Field>
        )}
      </Modal>
    </ConfirmCtx.Provider>
  );
}

/* ---------------- Toasts ---------------- */
interface Toast { id: number; msg: ReactNode; tone: "success" | "error" | "info" | "warning" }
const useToasts = create<{ list: Toast[]; push: (t: Omit<Toast, "id">) => void; drop: (id: number) => void }>((set) => ({
  list: [],
  push: (t) => {
    const id = Date.now() + Math.random();
    set((s) => ({ list: [...s.list, { ...t, id }] }));
    setTimeout(() => set((s) => ({ list: s.list.filter((x) => x.id !== id) })), 4200);
  },
  drop: (id) => set((s) => ({ list: s.list.filter((x) => x.id !== id) })),
}));
export const toast = {
  success: (msg: ReactNode) => useToasts.getState().push({ msg, tone: "success" }),
  error: (msg: ReactNode) => useToasts.getState().push({ msg, tone: "error" }),
  info: (msg: ReactNode) => useToasts.getState().push({ msg, tone: "info" }),
  warning: (msg: ReactNode) => useToasts.getState().push({ msg, tone: "warning" }),
};
export function Toaster() {
  const { list, drop } = useToasts();
  const icon = { success: <CheckCircle2 size={18} className="text-emerald-500" />, error: <XCircle size={18} className="text-red-500" />, info: <Info size={18} className="text-blue-500" />, warning: <AlertTriangle size={18} className="text-amber-500" /> };
  return (
    <div className="no-print fixed right-4 top-4 z-[60] flex w-[min(92vw,380px)] flex-col gap-2" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="surface-pop anim-toast flex items-start gap-3 rounded-2xl px-4 py-3 text-sm">
          <span className="mt-0.5">{icon[t.tone]}</span>
          <div className="flex-1 text-slate-700">{t.msg}</div>
          <button type="button" aria-label="Dismiss" onClick={() => drop(t.id)} className="text-slate-400 hover:text-slate-700"><X size={16} /></button>
        </div>
      ))}
    </div>
  );
}
