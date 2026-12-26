/* Visual identity per section of the app: every module has its own colour and icon.
   Used by the sidebar, the page header tile and the soft glow behind each page. Styling only. */
import type { ReactNode } from "react";
import {
  Activity, AlertTriangle, BarChart3, Bell, Boxes, ClipboardCheck, ClipboardList, CreditCard, FileText, LayoutDashboard, MapPin,
  Receipt, Settings, ShieldCheck, UserCheck, UserCog, Users, Wallet,
} from "lucide-react";
import { MODULES } from "@/lib/permissions";
import type { ModuleKey } from "@/lib/types";

export const MODULE_ICON: Record<ModuleKey, (size?: number) => ReactNode> = {
  dashboard: (s = 18) => <LayoutDashboard size={s} />, customers: (s = 18) => <Users size={s} />, products: (s = 18) => <Boxes size={s} />,
  areas: (s = 18) => <MapPin size={s} />, plans: (s = 18) => <ClipboardList size={s} />, accounts: (s = 18) => <FileText size={s} />,
  collection: (s = 18) => <Wallet size={s} />, receipts: (s = 18) => <Receipt size={s} />, agents: (s = 18) => <UserCheck size={s} />,
  overdue: (s = 18) => <AlertTriangle size={s} />, users: (s = 18) => <UserCog size={s} />, reports: (s = 18) => <BarChart3 size={s} />,
  notifications: (s = 18) => <Bell size={s} />, activity: (s = 18) => <Activity size={s} />, settings: (s = 18) => <Settings size={s} />,
  mycollections: (s = 18) => <CreditCard size={s} />, roles: (s = 18) => <ShieldCheck size={s} />,
  approvals: (s = 18) => <ClipboardCheck size={s} />,
};

/** Section colour: rgb triplet (for glows) + the tile gradient. */
export interface ModuleTone { rgb: string; tile: string; soft: string; text: string }
const T = (rgb: string, tile: string, soft: string, text: string): ModuleTone => ({ rgb, tile, soft, text });
const INDIGO = T("79 70 229", "from-indigo-500 to-blue-500", "bg-indigo-500/10 text-indigo-600", "text-indigo-600");
export const MODULE_TONE: Record<ModuleKey, ModuleTone> = {
  dashboard: INDIGO,
  customers: T("139 92 246", "from-violet-500 to-fuchsia-500", "bg-violet-500/10 text-violet-600", "text-violet-600"),
  products: T("249 115 22", "from-orange-400 to-amber-500", "bg-orange-500/10 text-orange-600", "text-orange-600"),
  areas: T("20 184 166", "from-teal-400 to-emerald-500", "bg-teal-500/10 text-teal-600", "text-teal-600"),
  plans: T("14 165 233", "from-sky-400 to-blue-500", "bg-sky-500/10 text-sky-600", "text-sky-600"),
  accounts: T("59 91 232", "from-blue-500 to-indigo-500", "bg-blue-500/10 text-blue-600", "text-blue-600"),
  collection: T("16 185 129", "from-emerald-400 to-teal-500", "bg-emerald-500/10 text-emerald-600", "text-emerald-600"),
  mycollections: T("16 185 129", "from-emerald-400 to-green-500", "bg-emerald-500/10 text-emerald-600", "text-emerald-600"),
  receipts: T("245 158 11", "from-amber-400 to-orange-500", "bg-amber-500/10 text-amber-600", "text-amber-600"),
  agents: T("6 182 212", "from-cyan-400 to-sky-500", "bg-cyan-500/10 text-cyan-600", "text-cyan-600"),
  approvals: T("101 163 13", "from-lime-500 to-green-600", "bg-lime-500/10 text-lime-700", "text-lime-700"),
  overdue: T("244 63 94", "from-rose-500 to-red-500", "bg-rose-500/10 text-rose-600", "text-rose-600"),
  reports: T("6 182 212", "from-cyan-500 to-blue-500", "bg-cyan-500/10 text-cyan-600", "text-cyan-600"),
  users: T("100 116 139", "from-slate-500 to-slate-700", "bg-slate-500/10 text-slate-600", "text-slate-600"),
  roles: T("192 38 211", "from-fuchsia-500 to-purple-600", "bg-fuchsia-500/10 text-fuchsia-600", "text-fuchsia-600"),
  notifications: T("245 158 11", "from-amber-400 to-yellow-500", "bg-amber-500/10 text-amber-600", "text-amber-600"),
  activity: T("100 116 139", "from-slate-400 to-slate-600", "bg-slate-500/10 text-slate-600", "text-slate-600"),
  settings: T("100 116 139", "from-slate-500 to-zinc-600", "bg-slate-500/10 text-slate-600", "text-slate-600"),
};

/** The section a URL belongs to (dashboard for anything unknown). */
export function moduleOfPath(path: string): ModuleKey {
  const seg = "/" + (path.split("/").filter(Boolean)[0] || "dashboard");
  return MODULES.find((m) => m.href === seg)?.key || "dashboard";
}
