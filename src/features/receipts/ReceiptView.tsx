"use client";
import { Ban, Check, Download, Flag, Lock, Printer, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCan, useDB, useMe, useStore } from "@/lib/store";
import { byId, hasOpenReport, inScope, isPendingApproval, paymentState } from "@/lib/selectors";
import { Alert, Badge, Button, Card, Empty, PageHeader, toast, useConfirm } from "@/components/ui";
import { useScope } from "@/components/common";
import { fmtDT, money } from "@/lib/utils";
import { ReceiptDoc } from "./ReceiptDoc";

export function ReceiptView({ id }: { id: string }) {
  const db = useDB();
  const me = useMe()!;
  const scope = useScope();
  const confirm = useConfirm();
  const can = useCan();
  const router = useRouter();
  const p = byId(db.payments, id);
  const crumbs = [{ label: "Home", href: "/dashboard" }, { label: "Payment Receipts", href: "/receipts" }, { label: p?.receiptNo || id }];

  if (!p) return <><PageHeader title="Receipt not found" crumbs={crumbs} /><Card><Empty title={`No receipt with ID ${id}`} action={<Button href="/receipts">Receipt history</Button>} /></Card></>;
  if (me.role === "Agent" && p.collectorId !== me.id && !inScope(scope, p.areaId)) {
    return <><PageHeader title="Access restricted" crumbs={crumbs} /><Card><Empty icon={<Lock size={22} />} title="This receipt belongs to another agent's area" action={<Button href="/receipts">My receipts</Button>} /></Card></>;
  }

  const s = useStore.getState;
  const done = (r: { ok: boolean; error?: string }, msg: string) => (r.ok ? toast.success(msg) : toast.error(r.error));
  const state = paymentState(p);
  const pending = isPendingApproval(p);
  const reported = hasOpenReport(p);
  const counted = p.status === "Completed";
  const canApprove = can("approvals", "edit");
  // the collector reports their own entry; office staff and approvers can report any collection they can see
  const canReport = counted && !reported && (p.collectorId === me.id || me.role === "Office" || me.role === "Admin" || can("approvals", "view"));

  const report = async () => {
    const r = await confirm({ title: `Report ${p.receiptNo} as wrong?`, confirmText: "Send report", requireReason: "What is wrong with this collection?",
      message: <>For example a wrong customer, wrong amount or a duplicate entry. The collection stays as it is until an administrator cancels or deletes it.</> });
    if (r) done(s().reportPayment(p.id, r.reason), "Report sent to the administrator.");
  };
  const approve = () => done(s().approvePayments([p.id]), `${p.receiptNo} approved.`);
  const reject = async () => {
    const r = await confirm({ title: `Reject ${p.receiptNo}?`, tone: "danger", confirmText: "Reject collection", requireReason: "Reason for rejecting",
      message: <>The collection of <b>{money(p.amount)}</b> will be reverted: the EMI goes back to unpaid / overdue and the receipt is marked <b>Rejected</b>.</> });
    if (r) done(s().rejectPayment(p.id, r.reason), `${p.receiptNo} rejected and reverted.`);
  };
  const cancel = async () => {
    const r = await confirm({ title: `Cancel ${p.receiptNo}?`, tone: "danger", confirmText: "Cancel collection", requireReason: "Reason for cancelling",
      message: <>The collection of <b>{money(p.amount)}</b> will be reverted on the EMI. The receipt stays in history marked <b>Cancelled</b>, with your name and reason.</> });
    if (r) done(s().cancelPayment(p.id, r.reason), `${p.receiptNo} cancelled and reverted.`);
  };
  const remove = async () => {
    const ok = await confirm({ title: `Delete ${p.receiptNo}?`, tone: "danger", confirmText: "Delete collection",
      message: <>The collection of <b>{money(p.amount)}</b> will be removed completely and reverted on the EMI. Only a line in Activity History is kept. This cannot be undone.</> });
    if (!ok) return;
    const r = s().deletePayment(p.id);
    done(r, `${p.receiptNo} deleted and reverted.`);
    if (r.ok) router.replace(`/accounts/view?id=${encodeURIComponent(p.accountId)}`);
  };

  return (
    <>
      <PageHeader
        title={`Receipt ${p.receiptNo}`}
        crumbs={crumbs}
        actions={<>
          <Button variant="secondary" icon={<Printer size={16} />} onClick={() => window.print()}>Print receipt</Button>
          <Button variant="secondary" icon={<Download size={16} />} onClick={() => { toast.info("In the print dialog choose “Save as PDF” as the destination."); setTimeout(() => window.print(), 300); }}>Download PDF</Button>
          {pending && canApprove && <Button variant="success" icon={<Check size={16} />} onClick={approve}>Approve</Button>}
          {pending && canApprove && <Button variant="danger" icon={<X size={16} />} onClick={reject}>Reject</Button>}
          {!pending && counted && canApprove && <Button variant="danger" icon={<Ban size={16} />} onClick={cancel}>Cancel collection</Button>}
          {can("approvals", "delete") && <Button variant="ghost" icon={<Trash2 size={16} />} onClick={remove}>Delete</Button>}
          {canReport && <Button variant="outline" icon={<Flag size={16} />} onClick={report}>Report wrong collection</Button>}
          <Button variant="ghost" href={`/accounts/view?id=${encodeURIComponent(p.accountId)}`}>Go to EMI account</Button>
        </>}
      />
      <div className="mx-auto max-w-3xl">
        <div className="print-area"><ReceiptDoc payment={p} /></div>
        <div className="no-print mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            Status: <Badge>{state}</Badge>
            {p.approval?.status === "Approved" && p.approval.by && <span>by {byId(db.users, p.approval.by)?.name} · {fmtDT(p.approval.at)}</span>}
          </div>
          {pending && <Alert tone="warning" title="Awaiting approval">This collection counts on the EMI already. It is confirmed once the cash is tallied and approved on the Collection Approval page; if it is rejected, the amount is reverted.</Alert>}
          {reported && p.report && <Alert tone="danger" title={`Reported as wrong by ${byId(db.users, p.report.by)?.name} · ${fmtDT(p.report.at)}`}>{p.report.reason}. An administrator will cancel or delete it, or keep it if it is correct.</Alert>}
          {p.report?.outcome === "Dismissed" && <Alert tone="info" title="Report reviewed">The collection was checked and kept as it is{p.report.note ? `: ${p.report.note}` : "."}</Alert>}
          {counted && !pending && !reported && <Alert tone="info" title="Wrong entry?">Payments cannot be edited. Use “Report wrong collection” and an administrator will cancel or delete it.</Alert>}
        </div>
      </div>
    </>
  );
}
