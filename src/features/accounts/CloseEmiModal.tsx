"use client";
import Link from "next/link";
import { useState } from "react";
import { Ban, BadgeCheck } from "lucide-react";
import { useDB, useStore } from "@/lib/store";
import type { AccountView } from "@/lib/selectors";
import type { PaymentMethod } from "@/lib/types";
import { cx, money } from "@/lib/utils";
import { Alert, Button, Field, Modal, toast } from "@/components/ui";

type Kind = "preclose" | "cancel";
const REASONS = ["Product returned", "Customer relocated", "Customer request", "Other"];
const newToken = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now() + Math.random()));

/** Close a running EMI: pre-close with a full settlement (optional discount), or cancel it (return / other reason). */
export function CloseEmiModal({ account: a, open, onClose }: { account: AccountView; open: boolean; onClose: () => void }) {
  const db = useDB();
  const precloseAccount = useStore((s) => s.precloseAccount);
  const cancelAccount = useStore((s) => s.cancelAccount);
  const methods = (Object.keys(db.settings.paymentMethods) as PaymentMethod[]).filter((m) => db.settings.paymentMethods[m]);

  const [kind, setKind] = useState<Kind>("preclose");
  const [discount, setDiscount] = useState(0);
  const [discountReason, setDiscountReason] = useState("");
  const [method, setMethod] = useState<PaymentMethod>(methods[0] || "Cash");
  const [reference, setReference] = useState("");
  const [remarks, setRemarks] = useState("");
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [token] = useState(newToken);

  const settle = Math.max(0, a.outstanding - (discount || 0));
  const futureCount = a.rows.filter((r) => r.balance > 0).length;

  const submit = () => {
    const e: Record<string, string> = {};
    if (kind === "preclose") {
      if (discount < 0) e.discount = "Discount cannot be negative";
      else if (discount >= a.outstanding) e.discount = `Must be less than the balance of ${money(a.outstanding)}`;
      if (discount > 0 && !discountReason.trim()) e.discountReason = "Enter the reason for the discount";
      if ((method === "UPI" || method === "Bank Transfer") && !reference.trim()) e.reference = `Transaction reference is required for ${method}`;
    } else {
      if (!reason) e.reason = "Select the reason for closing";
      if (reason === "Other" && !details.trim()) e.details = "Describe the reason";
    }
    setErrors(e);
    if (Object.keys(e).length) return;

    if (kind === "preclose") {
      const r = precloseAccount({ accountId: a.id, discount: discount || 0, discountReason, method, reference, remarks, token });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(<>{a.id} pre-closed. Settlement of <b>{money(r.id.amount)}</b> received – receipt <Link href={`/receipts/view?id=${encodeURIComponent(r.id.id)}`} className="font-semibold underline">{r.id.receiptNo}</Link>.</>);
      onClose(); // stay on the account page – it now shows the closure; the receipt is linked above and in the payment history
    } else {
      const full = details.trim() ? `${reason} – ${details.trim()}` : reason;
      const r = cancelAccount(a.id, full);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(`${a.id} closed – ${reason.toLowerCase()}.`);
      onClose();
    }
  };

  const option = (k: Kind, icon: React.ReactNode, title: string, sub: string) => (
    <button key={k} type="button" onClick={() => { setKind(k); setErrors({}); }}
      className={cx("flex flex-1 items-start gap-3 rounded-xl border p-3 text-left transition", kind === k ? "border-primary bg-blue-50/60 ring-1 ring-primary" : "border-slate-200 hover:border-slate-300")}>
      <span className={cx("mt-0.5", kind === k ? "text-primary" : "text-slate-400")}>{icon}</span>
      <span><span className="block text-sm font-semibold text-slate-900">{title}</span><span className="block text-xs text-slate-500">{sub}</span></span>
    </button>
  );

  return (
    <Modal open={open} onClose={onClose} title={`Close EMI · ${a.id}`} size="md"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Back</Button>
        {kind === "preclose"
          ? <Button onClick={submit}>Receive {money(settle)} & close</Button>
          : <Button variant="danger" onClick={submit}>Close EMI</Button>}
      </>}>
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-sm">
          <div><div className="text-xs text-slate-500">Customer</div><div className="font-medium">{a.customer.name}</div></div>
          <div><div className="text-xs text-slate-500">Paid so far</div><div className="font-medium text-emerald-700">{money(a.paid)}</div></div>
          <div><div className="text-xs text-slate-500">Balance ({futureCount} EMI{futureCount === 1 ? "" : "s"})</div><div className="font-semibold">{money(a.outstanding)}</div></div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          {option("preclose", <BadgeCheck size={20} />, "Pre-close (full settlement)", "Customer pays the balance at once")}
          {option("cancel", <Ban size={20} />, "Close – return / other", "Product returned or another reason")}
        </div>

        {kind === "preclose" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Discount (₹)" error={errors.discount} hint="Optional – reduces the settlement amount">
              <input type="number" min={0} inputMode="numeric" className={cx("input", errors.discount && "invalid")} value={discount || ""}
                onChange={(e) => { setDiscount(Math.max(0, Math.round(Number(e.target.value) || 0))); setErrors({}); }} placeholder="0" />
            </Field>
            <Field label="Discount reason" required={discount > 0} error={errors.discountReason}>
              <input className={cx("input", errors.discountReason && "invalid")} value={discountReason} disabled={!discount}
                onChange={(e) => setDiscountReason(e.target.value)} placeholder={discount ? "e.g. Interest waived for early payment" : "No discount"} />
            </Field>
            <Field label="Payment method" required>
              <select className="input" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                {methods.map((m) => <option key={m}>{m}</option>)}
              </select>
            </Field>
            <Field label="Reference" required={method === "UPI" || method === "Bank Transfer"} error={errors.reference}>
              <input className={cx("input", errors.reference && "invalid")} value={reference} onChange={(e) => setReference(e.target.value)} placeholder={method === "Cash" ? "Optional" : "Transaction ID"} />
            </Field>
            <Field label="Remarks" className="sm:col-span-2">
              <input className="input" value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Optional" />
            </Field>
            <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 sm:col-span-2">
              <div className="text-sm text-emerald-900">
                Settlement amount
                {discount > 0 && <div className="text-xs text-emerald-800">{money(a.outstanding)} balance − {money(discount)} discount</div>}
              </div>
              <div className="text-xl font-bold text-emerald-900">{money(settle)}</div>
            </div>
            <p className="text-xs text-slate-500 sm:col-span-2">A receipt is generated for the settlement and the EMI moves to the customer&apos;s history as <b>Pre-closed</b>.</p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Reason" required error={errors.reason}>
              <select className={cx("input", errors.reason && "invalid")} value={reason} onChange={(e) => { setReason(e.target.value); setErrors({}); }}>
                <option value="">Select reason</option>
                {REASONS.map((r) => <option key={r}>{r}</option>)}
              </select>
            </Field>
            <Field label="Details" required={reason === "Other"} error={errors.details}>
              <input className={cx("input", errors.details && "invalid")} value={details} onChange={(e) => setDetails(e.target.value)} placeholder={reason === "Other" ? "Describe the reason" : "Optional"} />
            </Field>
            <div className="sm:col-span-2">
              <Alert tone="warning" title={`${money(a.outstanding)} balance will not be collected`}>
                The EMI is closed with no further instalments. Payments already received ({money(a.paid)}) stay on record. No refund is recorded and product stock is not changed.
              </Alert>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
