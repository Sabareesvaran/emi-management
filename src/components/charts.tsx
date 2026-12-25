"use client";
/* Chart wrappers (Recharts). Palette follows a fixed categorical order so a
   series keeps its colour across screens; text stays in neutral inks. */
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { money, moneyShort } from "@/lib/utils";

export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
export const EXPECTED_COLOR = "#b6c3d6"; // neutral for targets/expected
const AXIS = { fontSize: 11, fill: "#64748b" };

interface TipPayload { name?: string; value?: number; color?: string; payload?: Record<string, unknown> }
function MoneyTip({ active, payload, label, isMoney = true }: { active?: boolean; payload?: TipPayload[]; label?: string; isMoney?: boolean }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      {label && <div className="mb-1 font-semibold text-slate-800">{label}</div>}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center gap-2 text-slate-600">
          <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />
          <span>{p.name}</span>
          <span className="ml-auto pl-3 font-semibold text-slate-900">{isMoney ? money(p.value) : p.value}</span>
        </div>
      ))}
    </div>
  );
}

export interface SeriesDef { key: string; name: string; color: string }

/** Vertical grouped bars, e.g. expected vs collected per day/area */
export function BarsChart({ data, xKey, series, height = 260, isMoney = true }: { data: Record<string, unknown>[]; xKey: string; series: SeriesDef[]; height?: number; isMoney?: boolean }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2} barCategoryGap="22%">
        <CartesianGrid vertical={false} stroke="#eef2f7" />
        <XAxis dataKey={xKey} tick={AXIS} tickLine={false} axisLine={{ stroke: "#e2e8f0" }} interval="preserveStartEnd" />
        <YAxis tick={AXIS} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => (isMoney ? moneyShort(v) : String(v))} />
        <Tooltip content={<MoneyTip isMoney={isMoney} />} cursor={{ fill: "#f1f5f9" }} />
        {series.length > 1 && <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12, color: "#475569" }} />}
        {series.map((s) => <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={28} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Horizontal bars – good for ranking areas / agents / products */
export function HBarsChart({ data, yKey, series, height, isMoney = true }: { data: Record<string, unknown>[]; yKey: string; series: SeriesDef[]; height?: number; isMoney?: boolean }) {
  const h = height || Math.max(160, data.length * (series.length > 1 ? 44 : 32) + 40);
  return (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }} barGap={2}>
        <CartesianGrid horizontal={false} stroke="#eef2f7" />
        <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(v) => (isMoney ? moneyShort(v) : String(v))} />
        <YAxis type="category" dataKey={yKey} tick={AXIS} tickLine={false} axisLine={false} width={120} />
        <Tooltip content={<MoneyTip isMoney={isMoney} />} cursor={{ fill: "#f1f5f9" }} />
        {series.length > 1 && <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12, color: "#475569" }} />}
        {series.map((s) => <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} radius={[0, 4, 4, 0]} maxBarSize={18} />)}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function LineTrend({ data, xKey, series, height = 240, isMoney = true }: { data: Record<string, unknown>[]; xKey: string; series: SeriesDef[]; height?: number; isMoney?: boolean }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="#eef2f7" />
        <XAxis dataKey={xKey} tick={AXIS} tickLine={false} axisLine={{ stroke: "#e2e8f0" }} />
        <YAxis tick={AXIS} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => (isMoney ? moneyShort(v) : String(v))} />
        <Tooltip content={<MoneyTip isMoney={isMoney} />} />
        {series.length > 1 && <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, color: "#475569" }} />}
        {series.map((s) => <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />)}
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Donut with an inline legend (label + value + %) so identity is never colour-only */
export function Donut({ data, height = 180, isMoney = true, centerLabel }: { data: { name: string; value: number; color?: string }[]; height?: number; isMoney?: boolean; centerLabel?: string }) {
  const total = data.reduce((t, d) => t + d.value, 0);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative shrink-0" style={{ width: height, height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="100%" paddingAngle={data.length > 1 ? 2 : 0} stroke="#fff" strokeWidth={2}>
              {data.map((d, i) => <Cell key={d.name} fill={d.color || SERIES[i % SERIES.length]} />)}
            </Pie>
            <Tooltip content={<MoneyTip isMoney={isMoney} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <div className="text-sm font-semibold text-slate-900">{isMoney ? moneyShort(total) : total}</div>
          {centerLabel && <div className="text-[11px] text-slate-500">{centerLabel}</div>}
        </div>
      </div>
      <ul className="w-full space-y-1.5 text-sm">
        {data.map((d, i) => (
          <li key={d.name} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: d.color || SERIES[i % SERIES.length] }} />
            <span className="text-slate-600">{d.name}</span>
            <span className="ml-auto font-medium text-slate-900">{isMoney ? money(d.value) : d.value}</span>
            <span className="w-10 text-right text-xs text-slate-500">{total ? Math.round((d.value / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
