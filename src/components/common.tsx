"use client";
/* Domain-aware building blocks reused across modules. */
import Link from "next/link";
import { useMemo } from "react";
import { useViewState } from "@/lib/nav";
import { Calendar, FileSpreadsheet, Printer } from "lucide-react";
import { useDB, useMe } from "@/lib/store";
import { scopeFor, type Scope } from "@/lib/selectors";
import type { Agent } from "@/lib/types";
import { getRange, today, type DateRange, type RangePreset } from "@/lib/utils";
import { Avatar, Button, Segmented } from "@/components/ui";

/** Data visibility for the logged-in user (agents see only their assigned areas) */
export function useScope(): Scope {
  const db = useDB();
  const me = useMe();
  return useMemo(() => scopeFor(db, me), [db, me]);
}

/* ---------- Date range filter (Today / This week / This month / Custom) ---------- */
/** Date filter state. Every page starts on Today; the user's choice is remembered for the page
    (coming back from a receipt or customer keeps "This month" etc.). */
export function useDateRange(initial: RangePreset = "today") {
  const [preset, setPreset] = useViewState<RangePreset>("range", initial);
  const [custom, setCustom] = useViewState("range:custom", { from: today().slice(0, 8) + "01", to: today() });
  const range: DateRange = useMemo(() => getRange(preset, custom), [preset, custom]);
  return { preset, setPreset, custom, setCustom, range };
}
export function DateFilter({ state, presets = ["today", "week", "month", "custom"] }: { state: ReturnType<typeof useDateRange>; presets?: RangePreset[] }) {
  const labels: Record<RangePreset, string> = { all: "All dates", today: "Today", yesterday: "Yesterday", week: "This week", month: "This month", last30: "Last 30 days", custom: "Custom" };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented options={presets.map((p) => ({ key: p, label: labels[p] }))} value={state.preset} onChange={state.setPreset} />
      {state.preset === "custom" && (
        <div className="flex items-center gap-1.5 text-sm">
          <Calendar size={16} className="text-slate-400" />
          <input type="date" className="input !w-auto !py-1.5" value={state.custom.from} max={state.custom.to} onChange={(e) => state.setCustom({ ...state.custom, from: e.target.value })} aria-label="From date" />
          <span className="text-slate-400">to</span>
          <input type="date" className="input !w-auto !py-1.5" value={state.custom.to} min={state.custom.from} onChange={(e) => state.setCustom({ ...state.custom, to: e.target.value })} aria-label="To date" />
        </div>
      )}
    </div>
  );
}

export function ExportButtons({ onExcel, onPrint }: { onExcel?: () => void; onPrint?: () => void }) {
  return (
    <>
      {onExcel && <Button variant="secondary" icon={<FileSpreadsheet size={16} className="text-emerald-600" />} onClick={onExcel}>Export to Excel</Button>}
      {onPrint && <Button variant="secondary" icon={<Printer size={16} />} onClick={onPrint}>Print</Button>}
    </>
  );
}

/** Customer avatar + name. Links to the profile unless `link={false}` (then a click falls through to the row). */
export function CustomerCell({ id, name, sub, photo, link = true }: { id: string; name: string; sub?: string; photo?: string; link?: boolean }) {
  const body = (
    <>
      <Avatar name={name} size={30} src={photo} />
      <span className="leading-tight">
        <span className="block font-medium text-slate-800">{name}</span>
        <span className="block text-xs text-slate-500">{sub || id}</span>
      </span>
    </>
  );
  if (!link) return <span className="flex items-center gap-2.5">{body}</span>;
  return <Link href={`/customers/view?id=${encodeURIComponent(id)}`} className="flex items-center gap-2.5 hover:text-primary" onClick={(e) => e.stopPropagation()}>{body}</Link>;
}

export function AgentCell({ agent }: { agent: Agent | null | undefined }) {
  if (!agent) return <span className="text-slate-400">—</span>; // e.g. "previous agent" of an area's first assignment
  return <span className="inline-flex items-center gap-2"><Avatar name={agent.name} size={22} />{agent.name}</span>;
}

export function LinkText({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} onClick={(e) => e.stopPropagation()} className="font-medium text-primary hover:underline">{children}</Link>;
}

/** Simple label/value grid used on detail screens */
export function DetailGrid({ items, cols = 2 }: { items: [string, React.ReactNode][]; cols?: 2 | 3 | 4 }) {
  const c = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" }[cols];
  return (
    <dl className={`grid grid-cols-1 gap-x-6 gap-y-3 ${c}`}>
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="text-xs text-slate-500">{k}</dt>
          <dd className="mt-0.5 text-sm font-medium text-slate-800">{v || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
