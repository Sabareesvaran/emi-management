"use client";
import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, Lock, Printer, Wallet, XCircle } from "lucide-react";
import { useViewState } from "@/lib/nav";
import { useCan, useDB, useMe } from "@/lib/store";
import { accountView, inScope, userName, type InstRow } from "@/lib/selectors";
import { METHOD_LABEL, frequencyLabel, tenureLabel } from "@/lib/emi";
import { fmtDate, fmtDT, money, pct, phone } from "@/lib/utils";
import type { Payment } from "@/lib/types";
import { Alert, Badge, Button, Card, Empty, InfoRow, PageHeader, Progress, Tabs } from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { AgentCell, DetailGrid, LinkText, useScope } from "@/components/common";
import { buildLedger, type LedgerRow } from "./ledger";
import { CloseEmiModal } from "./CloseEmiModal";

export function AccountDetail({ id }: { id: string }) {
  const db = useDB();
  const me = useMe()!;
  const can = useCan();
  const scope = useScope();
  const [closing, setClosing] = useState(false);
  const [tab, setTab] = useViewState<"schedule" | "payments" | "ledger">("tab", "schedule");
  const a = accountView(db, id);
  const crumbs = [{ label: "Home", href: "/dashboard" }, { label: "EMI Accounts", href: "/accounts" }, { label: id }];

  if (!a) return <><PageHeader title="EMI account not found" crumbs={crumbs} /><Card><Empty title={`No EMI account with ID ${id}`} action={<Button href="/accounts">Back to EMI accounts</Button>} /></Card></>;
  if (!inScope(scope, a.customer.areaId)) {
    return (
      <>
        <PageHeader title="Access restricted" crumbs={crumbs} />
        <Card><Empty icon={<Lock size={22} />} title="This EMI account is outside your assigned areas" hint="Collection agents can only view accounts of customers in their own areas." action={<Button href="/accounts">My EMI accounts</Button>} /></Card>
      </>
    );
  }

  const canCollect = can("collection", "create") && a.status === "Active" && a.outstanding > 0;
  const progress = pct(a.paid, a.total);

  // office and admin can close a running EMI (pre-close with settlement, or return / other reason)
  const canClose = me.role !== "Agent" && a.status === "Active" && a.outstanding > 0;
  const cl = a.closure;

  const schedCols: Column<InstRow>[] = [
    { key: "no", label: "#", render: (r) => r.no },
    { key: "due", label: "Due date", render: (r) => fmtDate(r.due) },
    { key: "principal", label: "Principal", align: "right", render: (r) => money(r.principal) },
    { key: "interest", label: "Interest", align: "right", render: (r) => money(r.interest) },
    { key: "amount", label: "Instalment", align: "right", render: (r) => <b>{money(r.amount)}</b> },
    { key: "paid", label: "Paid", align: "right", render: (r) => <span className="text-emerald-700">{money(r.paid)}</span> },
    { key: "balance", label: "Balance", align: "right", render: (r) => money(r.balance) },
    { key: "paidOn", label: "Paid on", render: (r) => (r.paidOn ? fmtDate(r.paidOn) : "—") },
    { key: "status", label: "Status", stickyRight: true, render: (r) => <span className="flex items-center gap-2"><Badge>{r.status}</Badge>{r.daysOverdue > 0 && <span className="text-xs text-red-600">{r.daysOverdue}d</span>}</span> },
  ];
  const payCols: Column<Payment>[] = [
    { key: "receiptNo", label: "Receipt", render: (p) => <LinkText href={`/receipts/view?id=${encodeURIComponent(p.id)}`}>{p.receiptNo}</LinkText> },
    { key: "at", label: "Date & time", render: (p) => fmtDT(p.at) },
    { key: "amount", label: "Amount", align: "right", render: (p) => (p.status === "Reversed" ? <s className="text-red-500">{money(p.amount)}</s> : <b>{money(p.amount)}</b>) },
    { key: "method", label: "Method", render: (p) => <>{p.method}{p.reference && <div className="text-xs text-slate-500">{p.reference}</div>}</> },
    { key: "mode", label: "Mode", render: (p) => <Badge>{p.mode}</Badge> },
    { key: "collectorId", label: "Collected by", render: (p) => userName(db, p.collectorId) },
    { key: "status", label: "Status", stickyRight: true, render: (p) => <Badge>{p.status}</Badge> },
  ];
  const ledger = buildLedger(a);
  const ledCols: Column<LedgerRow>[] = [
    { key: "_date", label: "Date", render: (r) => fmtDate(r.date) },
    { key: "_part", label: "Particulars", render: (r) => <span className={r.kind === "reversed" ? "text-red-600" : r.kind === "sale" ? "whitespace-normal text-slate-600" : ""}>{r.particulars}</span>, className: "max-w-[420px] whitespace-normal" },
    { key: "_ref", label: "Reference", render: (r) => (r.refLink ? <LinkText href={r.refLink}>{r.ref}</LinkText> : "—") },
    { key: "_dr", label: "Debit (due)", align: "right", render: (r) => (r.debit ? money(r.debit) : "") },
    { key: "_cr", label: "Credit (paid)", align: "right", render: (r) => (r.credit ? <span className="text-emerald-700">{money(r.credit)}</span> : "") },
    { key: "_ar", label: "Arrears", align: "right", render: (r) => <span className={r.arrears > 0 ? "font-medium text-red-600" : r.arrears < 0 ? "text-emerald-700" : ""}>{r.arrears < 0 ? `${money(-r.arrears)} adv.` : money(r.arrears)}</span> },
    { key: "_os", label: "Outstanding", align: "right", render: (r) => <b>{money(r.outstanding)}</b> },
  ];

  return (
    <>
      <PageHeader
        title={`${a.customer.name} – ${a.id}`}
        heading={<span className="flex flex-wrap items-center gap-x-3 gap-y-1">{a.customer.name}<span className="rounded-lg bg-slate-900/5 px-2 py-0.5 text-base font-semibold text-slate-500 sm:text-lg">{a.id}</span></span>}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Badge>{a.accStatus}</Badge>{a.product.name}</span>}
        crumbs={crumbs}
        actions={<>
          <Button variant="secondary" icon={<Printer size={16} />} onClick={() => window.print()}>Print statement</Button>
          {canClose && <Button variant="secondary" icon={<XCircle size={16} className="text-red-600" />} onClick={() => setClosing(true)}>Close EMI</Button>}
          {canCollect && <Button icon={<Wallet size={16} />} href={`/collection?account=${a.id}&back=${encodeURIComponent(`/accounts/view?id=${encodeURIComponent(a.id)}`)}`}>Collect payment</Button>}
        </>}
      />

      {canClose && closing && <CloseEmiModal account={a} open={closing} onClose={() => setClosing(false)} />}
      {a.status === "Cancelled" && (
        <div className="mb-4"><Alert tone="danger" title={`EMI closed${cl ? ` on ${fmtDate(cl.at)}` : ""} – ${a.cancelReason || "no reason recorded"}`}>
          {cl?.writtenOff ? <>Balance of {money(cl.writtenOff)} not collected. </> : null}Payments received ({money(a.paid)}) are kept on record.{cl && <> Closed by {userName(db, cl.by)}.</>}
        </Alert></div>
      )}
      {cl?.type === "Preclosed" && a.outstanding <= 0 && (
        <div className="mb-4"><Alert tone="success" title={`Pre-closed on ${fmtDate(cl.at)}`}>
          Settled in full{a.discount > 0 ? <> with a discount of {money(a.discount)} ({cl.reason})</> : null}. Closed by {userName(db, cl.by)}.
          {cl.paymentId && <> Settlement receipt: <LinkText href={`/receipts/view?id=${encodeURIComponent(cl.paymentId)}`}>{byIdReceipt(db, cl.paymentId)}</LinkText>.</>}
        </Alert></div>
      )}
      {a.overdueRows.length > 0 && (
        <div className="mb-4">
          <Alert tone="warning" title={`${a.overdueRows.length} overdue instalment${a.overdueRows.length > 1 ? "s" : ""} · ${money(a.overdueAmt)}`}>
            Oldest unpaid instalment was due on {fmtDate(a.overdueRows[0].due)} ({a.daysOverdue} days overdue). Responsible agent: {a.agent?.name}.
          </Alert>
        </div>
      )}

      <div className="print-area">
        <div className="grid gap-5 lg:grid-cols-3">
          <Card title="Payment summary" className="lg:col-span-2">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="col-span-2 rounded-lg bg-primary/[0.07] p-3 ring-1 ring-primary/15 sm:col-span-1">
                <div className="text-xs text-slate-500">EMI amount</div>
                <div className="mt-1 text-lg font-extrabold text-primary">{money(a.inst)}</div>
                <div className="text-xs text-slate-500">{a.frequency} · {a.n} EMIs</div>
              </div>
              {[
                ["Selling price", money(a.price), ""], ["Down payment", money(a.down), ""], ["Principal financed", money(a.principal), ""], ["Interest", money(a.interest), ""],
                ["Total payable", money(a.total), "font-semibold"], [a.discount ? `Amount paid (+${money(a.discount)} discount)` : "Amount paid", money(a.paid), "text-emerald-700 font-semibold"], ["Outstanding", money(a.outstanding), "text-amber-700 font-semibold"], ["Overdue", money(a.overdueAmt), a.overdueAmt ? "text-red-600 font-semibold" : ""],
              ].map(([k, v, c]) => (
                <div key={k} className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">{k}</div><div className={`mt-1 text-base ${c}`}>{v}</div></div>
              ))}
            </div>
            <div className="mt-4">
              <div className="mb-1 flex justify-between text-xs text-slate-500"><span>{a.instDone} of {a.n} instalments completed</span><span className="font-semibold text-slate-800">{progress}% paid</span></div>
              <Progress value={progress} tone="blue" />
            </div>
            <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
              <div><div className="text-xs text-slate-500">Next due</div><div className="font-medium">{a.nextDue ? `${fmtDate(a.nextDue.due)} · ${money(a.nextDue.balance)}` : "—"}</div></div>
              <div><div className="text-xs text-slate-500">Last payment</div><div className="font-medium">{a.lastPayment ? `${fmtDate(a.lastPayment.at)} · ${money(a.lastPayment.amount)}` : "No payments yet"}</div></div>
              <div><div className="text-xs text-slate-500">Final due date</div><div className="font-medium">{fmtDate(a.schedule[a.schedule.length - 1].due)}</div></div>
            </div>
          </Card>
          <Card title="Assigned area & collection agent">
            <InfoRow label="Area"><Link href={`/areas/view?id=${encodeURIComponent(a.area.id)}`} className="hover:text-primary">{a.area.name}</Link></InfoRow>
            <InfoRow label="Collection agent"><AgentCell agent={a.agent} /></InfoRow>
            {a.agent && <InfoRow label="Agent mobile">{phone(a.agent.mobile)}</InfoRow>}
            <p className="mt-3 text-xs text-slate-500">The account follows the customer&apos;s area. If the area is reassigned, the new agent handles future collections; past receipts keep the original collector.</p>
          </Card>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-3">
          <Card title="Customer information" actions={<LinkText href={`/customers/view?id=${encodeURIComponent(a.customer.id)}`}>Profile</LinkText>}>
            <DetailGrid items={[["Name", a.customer.name], ["Customer ID", a.customer.id], ["Mobile", phone(a.customer.mobile)], ["Alternate", a.customer.altMobile ? phone(a.customer.altMobile) : "—"], ["Address", a.customer.address], ["Landmark", a.customer.landmark]]} />
          </Card>
          <Card title="Product information">
            <DetailGrid items={[["Product", a.product.name], ["Code", a.product.code], ["Category", a.product.category], ["Brand / model", `${a.product.brand} · ${a.product.model}`], ["Standard price", money(a.product.sellingPrice)], ["Sold at", money(a.price)]]} />
          </Card>
          <Card title="EMI plan details">
            <DetailGrid items={[["Plan", a.plan.name], ["Interest", `${a.rate}%`], ["Method", METHOD_LABEL[a.method]], ["Frequency", frequencyLabel(a.frequency, a.customDays)], ["Tenure", tenureLabel(a.frequency, a.n, a.customDays)], ["Instalment", money(a.inst)], ["Start date", fmtDate(a.startDate)], ["Created", `${fmtDT(a.createdAt)} by ${userName(db, a.createdBy)}`]]} />
          </Card>
        </div>

        <Card className="mt-5" bodyClass="p-0">
          <div className="px-4 pt-3">
            <Tabs value={tab} onChange={setTab} tabs={[
              { key: "schedule", label: "Instalment schedule", count: a.n },
              { key: "payments", label: "Payment history", count: a.payments.length },
              { key: "ledger", label: "Customer EMI ledger" },
            ]} />
          </div>
          {tab === "schedule" && <DataTable columns={schedCols} rows={a.rows} rowKey={(r) => String(r.no)} pageSize={30} dense highlight={(r) => (r.status === "Overdue" ? "bg-red-50/40" : r.status === "Due Today" ? "bg-orange-50/40" : false)} />}
          {tab === "payments" && <DataTable columns={payCols} rows={[...a.payments].reverse()} rowKey={(p) => p.id} pageSize={20} dense empty={<Empty title="No payments recorded yet" />} />}
          {tab === "ledger" && (
            <>
              <DataTable columns={ledCols} rows={ledger} rowKey={(r) => r.key} pageSize={60} dense />
              <p className="px-4 py-3 text-xs text-slate-500">Debits are instalments that have fallen due (up to today); credits are receipts. Arrears = due − paid. Reversed payments are shown for audit but carry no credit.</p>
            </>
          )}
        </Card>
      </div>
      {!canCollect && a.outstanding > 0 && a.status === "Active" && me.role !== "Admin" && !can("collection", "create") && (
        <p className="mt-3 flex items-center gap-2 text-xs text-slate-500"><AlertTriangle size={14} /> Your role cannot record payments.</p>
      )}
    </>
  );
}

const byIdReceipt = (db: ReturnType<typeof useDB>, paymentId: string) => db.payments.find((p) => p.id === paymentId)?.receiptNo || paymentId;
