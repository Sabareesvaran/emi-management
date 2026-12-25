"use client";
/* Payment entry form shared by office and field collection. */
import { useState } from "react";
import { Banknote, CheckCircle2, CreditCard, Landmark, MoreHorizontal, Printer, ShieldCheck, Smartphone } from "lucide-react";
import { useDB, useMe, useStore } from "@/lib/store";
import type { AccountView } from "@/lib/selectors";
import type { Payment, PaymentMethod } from "@/lib/types";
import { cx, fmtDate, fmtDT, money } from "@/lib/utils";
import { Badge, Button, Field, toast, useConfirm } from "@/components/ui";
import { ReceiptDoc } from "@/features/receipts/ReceiptDoc";

const METHOD_ICON: Record<PaymentMethod, React.ReactNode> = {
  Cash: <Banknote size={18} />, UPI: <Smartphone size={18} />, "Bank Transfer": <Landmark size={18} />, Other: <MoreHorizontal size={18} />,
};
const newToken = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now() + Math.random()));

/** Suggested amount: arrears + today's due, otherwise next instalment balance */
export function suggestedAmount(a: AccountView) {
  const today = a.dueToday && a.dueToday.balance > 0 ? a.dueToday.balance : 0;
  const v = a.overdueAmt + today || a.nextDue?.balance || 0;
  return Math.min(v, a.outstanding);
}

export function AccountSnapshot({ a }: { a: AccountView }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {[
        ["Outstanding", money(a.outstanding), "text-slate-900"],
        ["Overdue", money(a.overdueAmt), a.overdueAmt ? "text-red-600" : "text-slate-900"],
        ["Next due", a.nextDue ? `${money(a.nextDue.balance)} · ${fmtDate(a.nextDue.due)}` : "—", a.nextDue?.status === "Overdue" ? "text-red-600" : "text-slate-900"],
        ["Last payment", a.lastPayment ? `${money(a.lastPayment.amount)} · ${fmtDate(a.lastPayment.at)}` : "None", "text-slate-900"],
      ].map(([k, v, c]) => (
        <div key={k} className="rounded-lg bg-slate-50 p-3">
          <div className="text-xs text-slate-500">{k}</div>
          <div className={cx("mt-0.5 text-sm font-semibold", c)}>{v}</div>
        </div>
      ))}
    </div>
  );
}

export function PaymentForm({ account: a, large, onDone }: { account: AccountView; large?: boolean; onDone: (p: Payment) => void }) {
  const db = useDB();
  const me = useMe()!;
  const recordPayment = useStore((s) => s.recordPayment);
  const confirm = useConfirm();
  const methods = (Object.keys(db.settings.paymentMethods) as PaymentMethod[]).filter((m) => db.settings.paymentMethods[m]);
  const [amount, setAmount] = useState<number>(suggestedAmount(a));
  const [method, setMethod] = useState<PaymentMethod>(methods[0] || "Cash");
  const [reference, setReference] = useState("");
  const [remarks, setRemarks] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState(newToken);
  const mode = me.role === "Agent" ? "Field" : "Office";

  const chips = Array.from(new Set([
    a.nextDue?.balance || 0, a.inst, a.overdueAmt, suggestedAmount(a), a.outstanding,
  ].filter((v) => v > 0 && v <= a.outstanding))).sort((x, y) => x - y);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!(amount > 0)) e.amount = "Enter the amount received";
    else if (amount > a.outstanding) e.amount = `Cannot exceed outstanding balance ${money(a.outstanding)}`;
    if ((method === "UPI" || method === "Bank Transfer") && !reference.trim()) e.reference = `Transaction reference is required for ${method}`;
    setErrors(e);
    if (Object.keys(e).length) return;

    const recent = db.payments.find((p) => p.accountId === a.id && p.status === "Completed" && Date.now() - new Date(p.at).getTime() < 2 * 60 * 1000);
    const ok = await confirm({
      title: "Confirm payment",
      confirmText: `Record ${money(amount)}`,
      message: (
        <div className="space-y-2">
          {recent && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900">
              <b>Possible duplicate:</b> {money(recent.amount)} was already recorded for this account at {fmtDT(recent.at)} ({recent.receiptNo}). Continue only if this is a separate payment.
            </div>
          )}
          <p>Record <b>{money(amount)}</b> by <b>{method}</b> from <b>{a.customer.name}</b> against <b>{a.id}</b>?</p>
          <p className="text-xs text-slate-500">Balance after payment: {money(a.outstanding - amount)}. Collector ({me.name}), mode ({mode}), date and time are recorded automatically.</p>
        </div>
      ),
    });
    if (!ok) return;
    setBusy(true);
    const r = recordPayment({ accountId: a.id, amount, method, reference, remarks, token });
    setBusy(false);
    if (!r.ok) { toast.error(r.error); return; }
    setToken(newToken());
    toast.success(<>Payment of <b>{money(r.id.amount)}</b> recorded. Receipt <b>{r.id.receiptNo}</b> generated.</>);
    onDone(r.id);
  };

  const inputCls = cx("input", large && "!py-3 !text-base");
  return (
    <div className="space-y-4">
      <Field label="Amount received (₹)" required error={errors.amount}>
        <input type="number" inputMode="numeric" min={1} className={cx(inputCls, "font-semibold", large && "!text-xl", errors.amount && "invalid")}
          value={amount || ""} onChange={(e) => { setAmount(Number(e.target.value)); setErrors({}); }} />
      </Field>
      <div className="flex flex-wrap gap-2">
        {chips.map((c) => (
          <button key={c} type="button" onClick={() => { setAmount(c); setErrors({}); }}
            className={cx("rounded-full border px-3 py-1 text-xs font-medium", amount === c ? "border-primary bg-blue-50 text-primary" : "border-slate-300 text-slate-600 hover:bg-slate-50")}>
            {money(c)}{c === a.outstanding ? " · full" : c === a.overdueAmt ? " · overdue" : c === a.inst ? " · 1 EMI" : ""}
          </button>
        ))}
      </div>
      <div>
        <div className="mb-1 text-sm font-medium text-slate-700">Payment method<span className="ml-0.5 text-red-500">*</span></div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {methods.map((m) => (
            <button key={m} type="button" onClick={() => { setMethod(m); setErrors({}); }}
              className={cx("flex items-center justify-center gap-2 rounded-lg border text-sm font-medium transition", large ? "py-3.5" : "py-2.5",
                method === m ? "border-primary bg-blue-50 text-primary ring-2 ring-blue-100" : "border-slate-300 text-slate-600 hover:bg-slate-50")}>
              {METHOD_ICON[m]}{m}
            </button>
          ))}
        </div>
      </div>
      <Field label="Transaction reference" required={method === "UPI" || method === "Bank Transfer"} error={errors.reference} hint={method === "Cash" ? "Optional for cash" : "UPI ref / UTR / cheque number"}>
        <input className={cx(inputCls, errors.reference && "invalid")} value={reference} onChange={(e) => { setReference(e.target.value); setErrors({}); }} placeholder={method === "UPI" ? "e.g. 412345678901" : method === "Bank Transfer" ? "NEFT / IMPS UTR" : ""} />
      </Field>
      <Field label="Remarks">
        <textarea className={inputCls} rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional note (e.g. paid by spouse, partial payment promised…)" />
      </Field>
      <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-600" />
        <span>Recorded automatically: collector <b>{me.name}</b>, mode <Badge>{mode}</Badge>, date & time, area <b>{a.area.code}</b>. A unique receipt number is generated and the EMI ledger updates instantly.</span>
      </div>
      <Button size={large ? "lg" : "md"} variant="success" className="w-full" icon={<CreditCard size={18} />} disabled={busy} onClick={submit}>
        {busy ? "Recording…" : `Record payment ${amount > 0 ? money(amount) : ""}`}
      </Button>
    </div>
  );
}

export function PaymentSuccess({ payment, onAnother, anotherLabel = "Collect another payment" }: { payment: Payment; onAnother: () => void; anotherLabel?: string }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <CheckCircle2 size={28} className="shrink-0 text-emerald-600" />
        <div>
          <div className="font-semibold text-emerald-900">Payment recorded successfully</div>
          <div className="text-sm text-emerald-800">Receipt {payment.receiptNo} · ledger, outstanding balance and dashboards are updated.</div>
        </div>
      </div>
      <div className="print-area"><ReceiptDoc payment={payment} compact /></div>
      <div className="no-print flex flex-wrap gap-2">
        <Button variant="secondary" icon={<Printer size={16} />} onClick={() => window.print()}>Print receipt</Button>
        <Button variant="secondary" href={`/receipts/view?id=${encodeURIComponent(payment.id)}`}>Open receipt</Button>
        <Button variant="secondary" href={`/accounts/view?id=${encodeURIComponent(payment.accountId)}`}>View EMI account</Button>
        <Button onClick={onAnother}>{anotherLabel}</Button>
      </div>
    </div>
  );
}
