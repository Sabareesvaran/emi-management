/* Customer EMI ledger: instalment demands (debits) and receipts (credits) in date order.
   "Arrears" = demanded − paid so far (negative = paid in advance).
   "Outstanding" = total payable − paid so far. */
import type { AccountView } from "@/lib/selectors";
import { money, sum, today } from "@/lib/utils";

export interface LedgerRow {
  key: string; date: string; particulars: string; ref?: string; refLink?: string;
  debit: number; credit: number; arrears: number; outstanding: number; kind: "sale" | "due" | "payment" | "reversed";
}

export function buildLedger(a: AccountView): LedgerRow[] {
  const T = today();
  type E = Omit<LedgerRow, "arrears" | "outstanding"> & { sortKey: string };
  const events: E[] = [];
  events.push({ key: "sale", sortKey: a.startDate + "T00:00:00", date: a.startDate, particulars: `Sale – ${a.product.name} at ${money(a.price)}; down payment ${money(a.down)} received; financed ${money(a.principal)} + interest ${money(a.interest)}`, debit: 0, credit: 0, kind: "sale" });
  // a pre-closed EMI stops demanding instalments on the closure date; the rest fall due at closure
  const pre = a.closure?.type === "Preclosed" ? a.closure : undefined;
  const cutoff = pre && pre.at.slice(0, 10) < T ? pre.at.slice(0, 10) : T;
  a.schedule.filter((s) => s.due <= cutoff).forEach((s) =>
    events.push({ key: "d" + s.no, sortKey: s.due + "T00:00:01", date: s.due, particulars: `Instalment ${s.no} of ${a.n} due`, debit: s.amount, credit: 0, kind: "due" })
  );
  a.payments.forEach((p) => {
    events.push({
      key: p.id, sortKey: p.at, date: p.at.slice(0, 10),
      particulars: p.status === "Reversed" ? `Payment reversed – ${p.reversal?.reason || ""}` : `Payment received (${p.mode}, ${p.method})`,
      ref: p.receiptNo, refLink: `/receipts/view?id=${encodeURIComponent(p.id)}`, debit: 0, credit: p.status === "Completed" ? p.amount : 0, kind: p.status === "Reversed" ? "reversed" : "payment",
    });
  });
  if (pre) {
    const rest = a.schedule.filter((s) => s.due > cutoff);
    if (rest.length) events.push({ key: "preclose", sortKey: pre.at + "y", date: pre.at.slice(0, 10), particulars: `Pre-closure – remaining ${rest.length} instalment${rest.length > 1 ? "s" : ""} (#${rest[0].no}–#${rest[rest.length - 1].no}) due at once`, debit: sum(rest, (s) => s.amount), credit: 0, kind: "due" });
    if (a.discount > 0) events.push({ key: "discount", sortKey: pre.at + "z", date: pre.at.slice(0, 10), particulars: `Pre-closure discount – ${pre.reason}`, debit: 0, credit: a.discount, kind: "payment" });
  }
  events.sort((x, y) => (x.sortKey < y.sortKey ? -1 : x.sortKey > y.sortKey ? 1 : 0));
  let due = 0, paid = 0;
  return events.map(({ sortKey: _s, ...e }) => {
    void _s;
    due += e.debit; paid += e.credit;
    return { ...e, arrears: due - paid, outstanding: Math.max(0, a.total - paid) };
  });
}
