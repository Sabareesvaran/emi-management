"use client";
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import { useViewState } from "@/lib/nav";
import { useDB, useMe } from "@/lib/store";
import { OFFICE_REPORTS } from "@/lib/permissions";
import { addDays, addMonths, cx, fmtDate, fmtDT, fmtShort, monthStart, nowISO, today, weekStart } from "@/lib/utils";
import { downloadExcel } from "@/lib/excel";
import { Alert, Button, Card, PageHeader } from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { DateFilter, ExportButtons, useDateRange } from "@/components/common";
import { fmtVal, REPORTS, type RCol, type ReportFilters } from "./reportDefs";

const GROUP_ORDER = ["Collections", "Performance", "Sales & Accounts", "Risk"] as const;
const DATE_PRESETS = ["today", "week", "month", "last30", "custom"] as const;

/* Daily report: one chosen day (period picker). Weekly / monthly / custom range: From – To dates (see RangePicker). */
type Unit = "day" | "week" | "month";
const PERIOD_UNIT: Record<string, Unit> = { daily: "day" };
function periodRange(unit: Unit, anchor: string) {
  if (unit === "day") return { from: anchor, to: anchor, label: fmtDate(anchor) };
  if (unit === "week") { const f = weekStart(anchor), t = addDays(f, 6); return { from: f, to: t, label: `Week ${fmtShort(f)} – ${fmtDate(t)}` }; }
  const f = monthStart(anchor), t = addDays(addMonths(f, 1), -1);
  return { from: f, to: t, label: new Date(f).toLocaleDateString("en-IN", { month: "long", year: "numeric" }) };
}
const shift = (unit: Unit, anchor: string, n: number) => (unit === "day" ? addDays(anchor, n) : unit === "week" ? addDays(weekStart(anchor), 7 * n) : addMonths(monthStart(anchor), n));
const CURRENT: Record<Unit, string> = { day: "Today", week: "This week", month: "This month" };

/** Default From – To of the date-range reports: this week, this month, or the month so far. */
const RANGE_DEFAULT: Record<string, () => { from: string; to: string }> = {
  weekly: () => { const f = weekStart(today()); return { from: f, to: addDays(f, 6) }; },
  monthly: () => { const f = monthStart(today()); return { from: f, to: addDays(addMonths(f, 1), -1) }; },
  custom: () => ({ from: monthStart(today()), to: today() }),
};
const RANGE_STEP: Record<string, Unit | undefined> = { weekly: "week", monthly: "month" };

function RangePicker({ kind, value, onChange }: { kind: string; value: { from: string; to: string }; onChange: (r: { from: string; to: string }) => void }) {
  const step = RANGE_STEP[kind];
  const def = RANGE_DEFAULT[kind]();
  const isDefault = value.from === def.from && value.to === def.to;
  // ‹ › move the whole range by a week / a month
  const move = (n: number) => step === "week"
    ? onChange({ from: addDays(value.from, 7 * n), to: addDays(value.to, 7 * n) })
    : onChange({ from: addMonths(monthStart(value.from), n), to: addDays(addMonths(monthStart(value.from), n + 1), -1) });
  const set = (k: "from" | "to", v: string) => {
    if (!v) return;
    const r = { ...value, [k]: v };
    onChange(r.from > r.to ? { from: v, to: v } : r); // From after To: start a one-day range on the picked date
  };
  const btn = "rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:border-blue-300 hover:text-primary";
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="block"><span className="mb-1 block text-xs font-medium text-slate-500">From</span>
        <input type="date" className="input !w-auto !py-1.5" value={value.from} max={value.to} onChange={(e) => set("from", e.target.value)} /></label>
      <label className="block"><span className="mb-1 block text-xs font-medium text-slate-500">To</span>
        <input type="date" className="input !w-auto !py-1.5" value={value.to} min={value.from} onChange={(e) => set("to", e.target.value)} /></label>
      {step && (
        <div className="flex items-center gap-1 pb-0.5">
          <button type="button" className={btn} onClick={() => move(-1)} aria-label={`Previous ${step}`} title={`Previous ${step}`}><ChevronLeft size={16} /></button>
          <button type="button" className={btn} onClick={() => move(1)} aria-label={`Next ${step}`} title={`Next ${step}`}><ChevronRight size={16} /></button>
        </div>
      )}
      {!isDefault && <button type="button" onClick={() => onChange(def)} className="pb-2 text-xs font-medium text-primary hover:underline">{kind === "weekly" ? "This week" : kind === "monthly" ? "This month" : "This month so far"}</button>}
    </div>
  );
}

function PeriodPicker({ unit, anchor, onChange }: { unit: Unit; anchor: string; onChange: (d: string) => void }) {
  const T = today();
  const r = periodRange(unit, anchor);
  const isCurrent = r.from <= T && T <= r.to;
  const atLatest = shift(unit, anchor, 1) > T; // no future periods
  return (
    <div>
      <span className="mb-1 block text-xs font-medium text-slate-500">{unit === "day" ? "Date" : unit === "week" ? "Week" : "Month"}</span>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => onChange(shift(unit, anchor, -1))} aria-label="Previous" className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:border-blue-300 hover:text-primary"><ChevronLeft size={16} /></button>
        {unit === "month"
          ? <input type="month" className="input !w-auto !py-1.5" value={anchor.slice(0, 7)} max={T.slice(0, 7)} onChange={(e) => e.target.value && onChange(`${e.target.value}-01`)} aria-label="Month" />
          : <input type="date" className="input !w-auto !py-1.5" value={unit === "week" ? r.from : anchor} max={T} onChange={(e) => e.target.value && onChange(e.target.value)} aria-label={unit === "week" ? "Any date in the week" : "Date"} />}
        <button type="button" onClick={() => onChange(shift(unit, anchor, 1))} disabled={atLatest} aria-label="Next" className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:border-blue-300 hover:text-primary disabled:opacity-40"><ChevronRight size={16} /></button>
        {unit === "week" && <span className="text-xs text-slate-500">{fmtShort(r.from)} – {fmtShort(r.to)}</span>}
        {!isCurrent && <button type="button" onClick={() => onChange(T)} className="text-xs font-medium text-primary hover:underline">{CURRENT[unit]}</button>}
      </div>
    </div>
  );
}
const EMPTY = { areaId: "", agentId: "", productId: "", status: "", method: "" };

export function ReportsPage() {
  const db = useDB();
  const me = useMe()!;
  const router = useRouter();
  const params = useSearchParams();
  const allowed = REPORTS.filter((r) => me.role === "Admin" || OFFICE_REPORTS.includes(r.key));
  const initial = allowed.find((r) => r.key === params.get("type"))?.key || allowed[0].key;
  const [type, setType] = useState(initial);
  const dr = useDateRange();
  // the picked day / week / month, kept separately for each of the three reports (default: the current one)
  const [anchors, setAnchors] = useViewState<Partial<Record<Unit, string>>>("period", {});
  const anchorOf = (u: Unit) => anchors[u] || today();
  // weekly / monthly / custom: the chosen From – To, kept for each report
  const [ranges, setRanges] = useViewState<Record<string, { from: string; to: string }>>("ranges", {});
  const rangeOf = (k: string) => ranges[k] || RANGE_DEFAULT[k]();
  // daily uses the picked day, the date-range reports their From – To, the other reports the date filter
  const rangeFor = (k: string) => {
    if (PERIOD_UNIT[k]) return periodRange(PERIOD_UNIT[k], anchorOf(PERIOD_UNIT[k]));
    if (RANGE_DEFAULT[k]) { const r = rangeOf(k); return { ...r, label: `${fmtDate(r.from)} – ${fmtDate(r.to)}` }; }
    return dr.range;
  };
  const [draft, setDraft] = useState(EMPTY);
  const [applied, setApplied] = useState<ReportFilters>({ ...EMPTY, ...rangeFor(initial) });
  const [generatedAt, setGeneratedAt] = useState(nowISO());
  const [printing, setPrinting] = useState(false);
  const def = allowed.find((r) => r.key === type)!;

  const out = useMemo(() => REPORTS.find((r) => r.key === type)!.build(db, applied), [type, db, applied]);
  const generate = () => { setApplied({ ...draft, ...rangeFor(type) }); setGeneratedAt(nowISO()); };
  // a new period shows at once (the other filters stay as generated)
  // picking dates or filters only prepares the report – "Generate report" applies them
  const pickRange = (r: { from: string; to: string }) => setRanges((x) => ({ ...x, [type]: r }));
  const pickPeriod = (d: string) => setAnchors((x) => ({ ...x, [PERIOD_UNIT[type]]: d }));
  const pending = { ...draft, ...rangeFor(type) };
  const changed = pending.from !== applied.from || pending.to !== applied.to || (Object.keys(EMPTY) as (keyof typeof EMPTY)[]).some((k) => pending[k] !== applied[k]);
  const choose = (k: string) => {
    setType(k); setDraft(EMPTY); setApplied({ ...EMPTY, ...rangeFor(k) }); setGeneratedAt(nowISO());
    router.replace(`/reports?type=${k}`, { scroll: false });
  };

  const cols = out.columns as RCol<unknown>[];
  const tableCols: Column<unknown>[] = cols.map((c) => ({
    key: c.key, label: c.label, align: c.align, sort: (r) => c.get(r),
    render: (r) => (c.render ? c.render(r) : fmtVal(c.get(r), c.fmt)),
  }));
  const rows = out.rows as unknown[];
  const totalOf = (c: RCol<unknown>) => (c.total === "sum" ? rows.reduce<number>((t, r) => t + Number(c.get(r) || 0), 0) : typeof c.total === "function" ? c.total(rows) : undefined);
  const hasTotals = cols.some((c) => c.total);
  const footer = hasTotals ? (
    <tr>{cols.map((c, i) => { const t = totalOf(c); return <td key={c.key} className={cx("px-4 py-3 whitespace-nowrap", c.align === "right" && "text-right")}>{i === 0 ? `Total (${rows.length})` : t === undefined ? "" : fmtVal(t, c.fmt)}</td>; })}</tr>
  ) : undefined;

  const exportCsv = () => downloadExcel(`${def.key}-report-${applied.from}-to-${applied.to}.xlsx`,
    cols.map((c) => ({ label: c.label, value: (r: unknown) => c.get(r), fmt: c.fmt === "money" ? "money" : c.fmt === "num" || c.fmt === "pct" ? "num" : undefined })), rows,
    hasTotals ? cols.map((c, i) => (i === 0 ? "Total" : totalOf(c) ?? "")) : undefined,
    { title: def.label, subtitle: `${fmtDate(applied.from)} to ${fmtDate(applied.to)}` });
  const print = () => { setPrinting(true); setTimeout(() => { window.print(); setPrinting(false); }, 150); };

  const sel = (k: keyof typeof EMPTY, label: string, opts: { v: string; l: string }[]) => (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-500">{label}</span>
      <select className="input !py-1.5" value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}>
        <option value="">All</option>{opts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
      </select>
    </label>
  );
  const labelOf = (k: string, v: string) => (k === "areaId" ? db.areas.find((a) => a.id === v)?.name : k === "agentId" ? db.agents.find((a) => a.id === v)?.name : k === "productId" ? db.products.find((p) => p.id === v)?.code : v);
  const activeFilters = (Object.keys(EMPTY) as (keyof typeof EMPTY)[]).filter((k) => applied[k]).map((k) => labelOf(k, applied[k]));

  return (
    <>
      <PageHeader title="Reports & Analytics" subtitle={me.role === "Office" ? "Collection and sales reports available to office users" : "Compare areas and agents, track collections, sales and risk"}
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Administration" }, { label: "Reports" }]} />

      {/* one toolbar: report, dates, filters and Generate – pinned on desktop so it is always at hand */}
      <Card className="no-print lg:sticky lg:top-[4.5rem] lg:z-20" bodyClass="p-3 sm:p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block w-full sm:w-72">
            <span className="mb-1 block text-xs font-medium text-slate-500">Report</span>
            <SearchSelect hintBelow compact ariaLabel="Report" searchPlaceholder="Search reports…" value={type} onChange={choose}
              options={GROUP_ORDER.flatMap((g) => allowed.filter((r) => r.group === g).map((r) => ({ value: r.key, label: r.label, hint: r.description, group: g })))} />
          </label>
          {PERIOD_UNIT[type] ? <PeriodPicker unit={PERIOD_UNIT[type]} anchor={anchorOf(PERIOD_UNIT[type])} onChange={pickPeriod} />
            : RANGE_DEFAULT[type] ? <RangePicker kind={type} value={rangeOf(type)} onChange={pickRange} />
            : def.filters.includes("date") && <div><span className="mb-1 block text-xs font-medium text-slate-500">Date range</span><DateFilter state={dr} presets={[...DATE_PRESETS]} /></div>}
          {def.filters.includes("area") && sel("areaId", "Area", db.areas.map((a) => ({ v: a.id, l: a.name })))}
          {def.filters.includes("agent") && sel("agentId", type === "transactions" ? "Collected by agent" : "Collection agent", db.agents.map((a) => ({ v: a.id, l: a.name })))}
          {def.filters.includes("product") && sel("productId", "Product", db.products.map((p) => ({ v: p.id, l: `${p.code} – ${p.name}` })))}
          {def.filters.includes("status") && sel("status", "EMI status", ["Active", "Overdue", "Completed", "Cancelled"].map((s) => ({ v: s, l: s })))}
          {def.filters.includes("method") && sel("method", "Payment method", ["Cash", "UPI", "Bank Transfer", "Other"].map((s) => ({ v: s, l: s })))}
          <Button icon={<Play size={15} />} onClick={generate} disabled={!changed} title={changed ? undefined : "Change the dates or a filter first"}>Generate report</Button>
        </div>
        {changed && <div className="mt-2 text-xs font-medium text-amber-700">Filters changed – press Generate report to update the report below.</div>}
      </Card>

      <div className="print-area mt-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{def.label}</h2>
            <div className="text-sm text-slate-500">
              {def.filters.includes("date") ? out.subtitle || applied.label : "As of today"}
              {activeFilters.length > 0 && <> · Filters: {activeFilters.join(", ")}</>}
              <span className="text-slate-400"> · Generated {fmtDT(generatedAt)} by {me.name}</span>
            </div>
          </div>
          <div className="no-print flex gap-2"><ExportButtons onExcel={exportCsv} onPrint={print} /></div>
        </div>
        {out.note && <Alert tone="info">{out.note}</Alert>}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {out.kpis.map((k) => (
            <div key={k.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-medium text-slate-500">{k.label}</div>
              <div className="mt-1 truncate text-lg font-semibold text-slate-900">{k.value}</div>
              {k.sub && <div className="text-xs text-slate-500">{k.sub}</div>}
            </div>
          ))}
        </div>

        {/* the details first, the chart after */}
        <Card title="Detailed records" subtitle={`${rows.length} rows`} bodyClass="p-0">
          <DataTable columns={tableCols} rows={rows} rowKey={(r) => (out.rowKey as (x: unknown) => string)(r)} pageSize={printing ? 100000 : 15} footer={footer} />
        </Card>
        <div className={cx("grid gap-5", !!out.extra && "xl:grid-cols-2")}>
          <Card title={out.chartTitle}>{out.chart}</Card>
          {out.extra && <Card title="Subtotals" bodyClass="p-0">{out.extra}</Card>}
        </div>
      </div>
    </>
  );
}
