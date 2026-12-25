"use client";
import { Download, Lock, Printer, Undo2 } from "lucide-react";
import { useDB, useMe, useStore } from "@/lib/store";
import { byId, inScope } from "@/lib/selectors";
import { Alert, Button, Card, Empty, PageHeader, toast, useConfirm } from "@/components/ui";
import { useScope } from "@/components/common";
import { money } from "@/lib/utils";
import { ReceiptDoc } from "./ReceiptDoc";

export function ReceiptView({ id }: { id: string }) {
  const db = useDB();
  const me = useMe()!;
  const scope = useScope();
  const confirm = useConfirm();
  const reversePayment = useStore((s) => s.reversePayment);
  const p = byId(db.payments, id);
  const crumbs = [{ label: "Home", href: "/dashboard" }, { label: "Payment Receipts", href: "/receipts" }, { label: p?.receiptNo || id }];

  if (!p) return <><PageHeader title="Receipt not found" crumbs={crumbs} /><Card><Empty title={`No receipt with ID ${id}`} action={<Button href="/receipts">Receipt history</Button>} /></Card></>;
  if (me.role === "Agent" && p.collectorId !== me.id && !inScope(scope, p.areaId)) {
    return <><PageHeader title="Access restricted" crumbs={crumbs} /><Card><Empty icon={<Lock size={22} />} title="This receipt belongs to another agent's area" action={<Button href="/receipts">My receipts</Button>} /></Card></>;
  }

  const reverse = async () => {
    const r = await confirm({
      title: `Reverse ${p.receiptNo}?`, tone: "danger", confirmText: "Reverse payment", requireReason: "Reason for reversal",
      message: <>The payment of <b>{money(p.amount)}</b> will be marked as reversed and the account&apos;s outstanding balance restored. The original record stays in history with your name and reason (audit trail).</>,
    });
    if (!r) return;
    const res = reversePayment(p.id, r.reason);
    if (res.ok) toast.success(`${p.receiptNo} reversed. Ledger and outstanding updated.`); else toast.error(res.error);
  };

  return (
    <>
      <PageHeader
        title={`Receipt ${p.receiptNo}`}
        crumbs={crumbs}
        actions={<>
          <Button variant="secondary" icon={<Printer size={16} />} onClick={() => window.print()}>Print receipt</Button>
          <Button variant="secondary" icon={<Download size={16} />} onClick={() => { toast.info("In the print dialog choose “Save as PDF” as the destination."); setTimeout(() => window.print(), 300); }}>Download PDF</Button>
          {me.role === "Admin" && p.status === "Completed" && <Button variant="danger" icon={<Undo2 size={16} />} onClick={reverse}>Reverse payment</Button>}
          <Button variant="ghost" href={`/accounts/view?id=${encodeURIComponent(p.accountId)}`}>Go to EMI account</Button>
        </>}
      />
      <div className="mx-auto max-w-3xl">
        <div className="print-area"><ReceiptDoc payment={p} /></div>
        <div className="no-print mt-4">
          <Alert tone="info" title="Payment records are permanent">
            Completed payments cannot be edited or deleted. {me.role === "Admin" ? "As an administrator you can reverse a wrong entry with a reason – the reversal is logged in Activity History." : "If an entry is wrong, ask an administrator to reverse it."}
          </Alert>
        </div>
      </div>
    </>
  );
}
