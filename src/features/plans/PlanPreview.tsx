"use client";
/* Live EMI calculation preview used by the plan form and plan cards. */
import { useMemo } from "react";
import { calcEMI } from "@/lib/emi";
import { useDB } from "@/lib/store";
import type { EmiPlan, Frequency, InterestMethod } from "@/lib/types";
import { fmtDate, money } from "@/lib/utils";

export interface PreviewInput { rate: number; method: InterestMethod; frequency: Frequency; n: number; customDays: number }

export function PreviewCompact({ plan }: { plan: EmiPlan }) {
  const price = 20000;
  const down = Math.round((price * plan.minDownPct) / 100);
  const roundTo = useDB().settings.emi.roundTo;
  const r = useMemo(() => calcEMI({ price, down, rate: plan.rate, method: plan.method, frequency: plan.frequency, n: plan.n, customDays: plan.customDays, roundTo }), [plan, down, roundTo]);
  return (
    <div className="mt-4 rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
      Example: {money(price)} product, {money(down)} down → <b className="text-slate-900">{r.n} × {money(r.inst)}</b> · interest {money(r.interest)} · total {money(r.total + down)}
    </div>
  );
}

export function PlanPreview({ input, price, down, onPrice, onDown }: { input: PreviewInput; price: number; down: number; onPrice: (v: number) => void; onDown: (v: number) => void }) {
  const valid = input.n > 0 && price > down && down >= 0 && input.rate >= 0;
  const roundTo = useDB().settings.emi.roundTo;
  const r = useMemo(() => (valid ? calcEMI({ price, down, ...input, roundTo }) : null), [valid, price, down, input, roundTo]);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Sample product price (₹)</span>
          <input type="number" min={0} className="input" value={price || ""} onChange={(e) => onPrice(Number(e.target.value))} /></label>
        <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Sample down payment (₹)</span>
          <input type="number" min={0} className="input" value={down || ""} onChange={(e) => onDown(Number(e.target.value))} /></label>
      </div>
      {!r ? <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Enter a price greater than the down payment and a valid number of instalments to see the preview.</div> : (
        <>
          <div className="grid grid-cols-2 gap-2 text-sm">
            {([["Principal financed", money(r.principal)], ["Interest amount", money(r.interest)], ["Total payable (EMI)", money(r.total)], ["Instalment amount", money(r.inst)], ["Number of instalments", String(r.n)], ["Tenure", r.tenure]] as const).map(([k, v]) => (
              <div key={k} className="rounded-lg border border-slate-100 bg-white p-2.5"><div className="text-[11px] text-slate-500">{k}</div><div className="font-semibold text-slate-900">{v}</div></div>
            ))}
          </div>
          <div className="rounded-lg border border-blue-100 bg-blue-50/60 p-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-blue-800">Calculation breakdown</div>
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-slate-600">Price − down payment</dt><dd className="text-right font-medium">{money(r.price)} − {money(r.down)} = {money(r.principal)}</dd></div>
              {r.lines.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="shrink-0 text-slate-600">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}
              <div className="flex justify-between gap-3 border-t border-blue-100 pt-1.5"><dt className="text-slate-600">Customer pays in total</dt><dd className="text-right font-semibold">{money(r.down)} + {money(r.total)} = {money(r.down + r.total)}</dd></div>
            </dl>
          </div>
          <div>
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Schedule preview (if started today)</div>
            <table className="w-full text-sm">
              <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500"><th className="py-1.5">#</th><th className="py-1.5">Due date</th><th className="py-1.5 text-right">Principal</th><th className="py-1.5 text-right">Interest</th><th className="py-1.5 text-right">Instalment</th></tr></thead>
              <tbody>
                {(r.schedule.length > 6 ? [...r.schedule.slice(0, 4), null, r.schedule[r.schedule.length - 1]] : r.schedule).map((s, i) => s ? (
                  <tr key={s.no} className="border-b border-slate-50"><td className="py-1.5">{s.no}</td><td className="py-1.5">{fmtDate(s.due)}</td><td className="py-1.5 text-right">{money(s.principal)}</td><td className="py-1.5 text-right">{money(s.interest)}</td><td className="py-1.5 text-right font-medium">{money(s.amount)}</td></tr>
                ) : <tr key={"gap" + i}><td colSpan={5} className="py-1 text-center text-xs text-slate-400">… {r.schedule.length - 5} more instalments …</td></tr>)}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
