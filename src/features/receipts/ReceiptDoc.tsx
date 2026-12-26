"use client";
/* Printable payment receipt, reused by the receipt page and the collection success panel. */
import { useDB } from "@/lib/store";
import { accountView, balanceAfter, byId } from "@/lib/selectors";
import type { Payment } from "@/lib/types";
import { fmtDate, fmtTime, money, phone } from "@/lib/utils";
import { cx } from "@/lib/utils";

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function two(n: number) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : ""); }
function three(n: number) { const h = Math.floor(n / 100), r = n % 100; return (h ? ONES[h] + " Hundred" + (r ? " " : "") : "") + (r ? two(r) : ""); }
/** Indian numbering: crore, lakh, thousand */
export function amountInWords(amount: number) {
  let n = Math.round(Math.abs(amount));
  if (n === 0) return "Rupees Zero Only";
  const parts: string[] = [];
  const cr = Math.floor(n / 1e7); n %= 1e7;
  const lk = Math.floor(n / 1e5); n %= 1e5;
  const th = Math.floor(n / 1e3); n %= 1e3;
  if (cr) parts.push(two(cr) + " Crore");
  if (lk) parts.push(two(lk) + " Lakh");
  if (th) parts.push(two(th) + " Thousand");
  if (n) parts.push(three(n));
  return "Rupees " + parts.join(" ") + " Only";
}

export function ReceiptDoc({ payment, compact }: { payment: Payment; compact?: boolean }) {
  const db = useDB();
  const { company, receipt } = db.settings;
  const acc = accountView(db, payment.accountId)!;
  const area = byId(db.areas, payment.areaId);
  const collector = byId(db.users, payment.collectorId);
  const remaining = balanceAfter(db, payment);
  const reversed = payment.status === "Reversed";

  const rows: [string, React.ReactNode][] = [
    ["Customer name", acc.customer.name],
    ["Customer mobile", phone(acc.customer.mobile)],
    ["Customer area", area?.name || "—"],
    ["EMI account no.", acc.id],
    ["Product", `${acc.product.name} (${acc.product.code})`],
    ["Payment method", payment.method],
    ["Transaction reference", payment.reference || "—"],
    ["Collection mode", payment.mode === "Field" ? "Field collection" : "Office collection"],
  ];
  if (receipt.showCollector) rows.push(["Collected by", collector ? `${collector.name} (${collector.role === "Agent" ? "Collection Agent" : collector.role === "Office" ? "Office" : "Admin"})` : "—"]);
  if (payment.remarks) rows.push(["Remarks", payment.remarks]);

  return (
    <div className={cx("relative overflow-hidden rounded-xl border border-slate-200 bg-white", compact ? "p-5" : "p-6 sm:p-8")}>
      {reversed && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="-rotate-[24deg] rounded-xl border-4 border-red-500/60 px-6 py-2 text-5xl font-black tracking-widest text-red-500/40">{(payment.reversal?.kind || "Reversed").toUpperCase()}</span>
        </div>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-3">
          {company.logo ? <img src={company.logo} alt="" className="h-12 w-12 rounded-lg object-cover" /> :
            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-navy-900 text-lg font-bold text-white">{company.logoText}</div>}
          <div>
            <div className="text-lg font-bold text-slate-900">{company.name}</div>
            <div className="text-xs text-slate-500">{company.address}</div>
            <div className="text-xs text-slate-500">Ph: {company.phone} · {company.email}</div>
            {company.gstin && <div className="text-xs text-slate-500">GSTIN: {company.gstin}</div>}
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs font-semibold uppercase tracking-widest text-slate-500">Payment receipt</div>
          <div className="mt-1 font-mono text-base font-semibold text-slate-900">{payment.receiptNo}</div>
          <div className="text-xs text-slate-500">{fmtDate(payment.at)} · {fmtTime(payment.at)}</div>
        </div>
      </div>

      <div className="my-5 rounded-lg bg-emerald-50 px-4 py-3 text-center">
        <div className="text-xs uppercase tracking-wide text-emerald-700">Amount received</div>
        <div className={cx("text-3xl font-bold text-emerald-800", reversed && "line-through")}>{money(payment.amount)}</div>
        <div className="mt-0.5 text-xs italic text-emerald-700">{amountInWords(payment.amount)}</div>
      </div>

      <dl className="grid gap-x-8 sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 border-b border-dashed border-slate-100 py-2 text-sm">
            <dt className="text-slate-500">{k}</dt><dd className="text-right font-medium text-slate-800">{v}</dd>
          </div>
        ))}
      </dl>

      {receipt.showOutstanding && (
        <div className="mt-4 flex flex-wrap justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
          <span>Total payable <b>{money(acc.total)}</b></span>
          <span>Remaining outstanding after this payment <b className="text-amber-700">{money(remaining)}</b></span>
        </div>
      )}
      {reversed && payment.reversal && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {payment.reversal.kind || "Reversed"} on {fmtDate(payment.reversal.at)} {fmtTime(payment.reversal.at)} by {byId(db.users, payment.reversal.by)?.name}: {payment.reversal.reason}
        </div>
      )}

      <div className="mt-6 flex items-end justify-between gap-4 text-xs text-slate-500">
        <p className="max-w-sm">{receipt.footer}<br />This is a computer-generated receipt.</p>
        <div className="text-center"><div className="mb-1 h-8 w-36 border-b border-slate-300" />Authorised signatory</div>
      </div>
    </div>
  );
}
