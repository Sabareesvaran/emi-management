"use client";
/* Collection approval: every collection (field and office) waits here for the end-of-day tally.
   Awaiting approval is grouped per collector per day with the cash to tally; reported wrong entries are
   cancelled, deleted or dismissed; history shows what was decided. */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Ban, Check, CheckCheck, ClipboardCheck, Flag, Trash2, Wallet, X } from "lucide-react";
import { useViewState } from "@/lib/nav";
import { useCan, useDB, useStore } from "@/lib/store";
import { byId, hasOpenReport, isPendingApproval, paymentState } from "@/lib/selectors";
import type { DB, Payment } from "@/lib/types";
import { fmtDate, fmtDT, fmtTime, match, money, num, sum, today } from "@/lib/utils";
import { Badge, Button, Card, Empty, IconButton, Kpi, PageHeader, SearchInput, Tabs, toast, useConfirm } from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { LinkText } from "@/components/common";

type Tab = "pending" | "reported" | "history";
const TABS: Tab[] = ["pending", "reported", "history"];

const userName = (db: DB, id?: string) => (id ? byId(db.users, id)?.name || id : "");
function customerOf(db: DB, p: Payment) {
  const acc = byId(db.accounts, p.accountId);
  return acc ? byId(db.customers, acc.customerId) : undefined;
}
const receiptHref = (p: Payment) => `/receipts/view?id=${encodeURIComponent(p.id)}`;

export function ApprovalsPage() {
  const db = useDB();
  const can = useCan();
  const params = useSearchParams();
  const urlTab = params.get("tab") as Tab | null;
  const [tab, setTab] = useViewState<Tab>("tab", "pending", urlTab && TABS.includes(urlTab) ? urlTab : null);
  const [q, setQ] = useViewState("q", "");
  const [collector, setCollector] = useViewState("collector", "");
  const act = useApprovalActions();

  const pending = db.payments.filter(isPendingApproval);
  const reported = db.payments.filter(hasOpenReport);
  const T = today();
  const approvedToday = db.payments.filter((p) => p.status === "Completed" && p.approval?.status === "Approved" && p.approval.at?.startsWith(T));

  const textOf = (p: Payment) => [p.receiptNo, p.accountId, customerOf(db, p)?.name || "", customerOf(db, p)?.mobile || "", userName(db, p.collectorId)];
  const shownPending = pending.filter((p) => (!collector || p.collectorId === collector) && match(q, ...textOf(p)));

  // one group per collector per day: what the person hands over at the end of that day
  const groups = new Map<string, Payment[]>();
  shownPending.forEach((p) => { const k = `${p.at.slice(0, 10)}|${p.collectorId}`; groups.set(k, [...(groups.get(k) || []), p]); });
  const groupList = [...groups.entries()]
    .map(([k, list]) => ({ k, date: k.split("|")[0], collectorId: k.split("|")[1], list: list.sort((a, b) => a.at.localeCompare(b.at)) }))
    .sort((a, b) => b.date.localeCompare(a.date) || userName(db, a.collectorId).localeCompare(userName(db, b.collectorId)));
  const collectors = [...new Set(pending.map((p) => p.collectorId))].map((id) => ({ id, name: userName(db, id) })).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <PageHeader title="Collection Approval" subtitle="Tally the cash handed over by each collector, then approve the day's collections. Rejected or cancelled collections are reverted on the EMI."
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Collection Management" }, { label: "Collection Approval" }]} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Awaiting approval" value={money(sum(pending, (p) => p.amount))} sub={`${num(pending.length)} receipts`} icon={<ClipboardCheck size={20} />} tone="amber" />
        <Kpi label="Collectors to tally" value={num(new Set(pending.map((p) => `${p.at.slice(0, 10)}|${p.collectorId}`)).size)} sub="One group per collector per day" icon={<Wallet size={20} />} tone="blue" />
        <Kpi label="Reported as wrong" value={num(reported.length)} sub={reported.length ? money(sum(reported, (p) => p.amount)) : "Nothing reported"} icon={<Flag size={20} />} tone="red" alert={reported.length > 0} />
        <Kpi label="Approved today" value={money(sum(approvedToday, (p) => p.amount))} sub={`${num(approvedToday.length)} receipts`} icon={<CheckCheck size={20} />} tone="green" />
      </div>

      <div className="mt-5">
        <Tabs value={tab} onChange={setTab} tabs={[
          { key: "pending", label: "Awaiting approval", count: pending.length },
          { key: "reported", label: "Reported", count: reported.length },
          { key: "history", label: "History" },
        ]} />
      </div>

      {tab === "pending" && (
        <>
          <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:max-w-3xl">
            <SearchInput value={q} onChange={setQ} placeholder="Search receipt, customer, account, collector…" />
            <select className="input" value={collector} onChange={(e) => setCollector(e.target.value)} aria-label="Filter by collector">
              <option value="">All collectors</option>
              {collectors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          {!groupList.length && <Card><Empty icon={<CheckCheck size={24} />} title={pending.length ? "No collections match the filters" : "All collections are approved"} hint={pending.length ? undefined : "New field and office collections appear here for the end-of-day tally."} /></Card>}
          <div className="space-y-5">
            {groupList.map((g) => <TallyGroup key={g.k} db={db} date={g.date} collectorId={g.collectorId} list={g.list} canEdit={can("approvals", "edit")} act={act} />)}
          </div>
        </>
      )}

      {tab === "reported" && <ReportedList db={db} rows={reported} canEdit={can("approvals", "edit")} canDelete={can("approvals", "delete")} act={act} />}
      {tab === "history" && <HistoryList db={db} />}
    </>
  );
}

/* ---------- actions with their confirmations ---------- */
function useApprovalActions() {
  const confirm = useConfirm();
  const s = useStore.getState;
  const done = (r: { ok: boolean; error?: string }, msg: string) => (r.ok ? toast.success(msg) : toast.error(r.error));
  return {
    approve: async (list: Payment[], who: string) => {
      const total = money(sum(list, (p) => p.amount));
      if (list.length > 1 && !(await confirm({ title: `Approve ${list.length} collections?`, confirmText: "Approve all", message: <>Approve <b>{list.length}</b> collections by <b>{who}</b> totalling <b>{total}</b>. Approve only after the cash is tallied.</> }))) return;
      done(s().approvePayments(list.map((p) => p.id)), list.length > 1 ? `${list.length} collections approved (${total}).` : `${list[0].receiptNo} approved.`);
    },
    reject: async (p: Payment) => {
      const r = await confirm({ title: `Reject ${p.receiptNo}?`, tone: "danger", confirmText: "Reject collection", requireReason: "Reason for rejecting",
        message: <>The collection of <b>{money(p.amount)}</b> will be reverted: the EMI goes back to unpaid / overdue and the receipt is marked <b>Rejected</b>. The collector is notified.</> });
      if (r) done(s().rejectPayment(p.id, r.reason), `${p.receiptNo} rejected and reverted.`);
    },
    cancel: async (p: Payment) => {
      const r = await confirm({ title: `Cancel ${p.receiptNo}?`, tone: "danger", confirmText: "Cancel collection", requireReason: "Reason for cancelling",
        message: <>The collection of <b>{money(p.amount)}</b> will be reverted on the EMI. The receipt stays in history marked <b>Cancelled</b>, with your name and reason.</> });
      if (r) done(s().cancelPayment(p.id, r.reason), `${p.receiptNo} cancelled and reverted.`);
    },
    remove: async (p: Payment) => {
      const ok = await confirm({ title: `Delete ${p.receiptNo}?`, tone: "danger", confirmText: "Delete collection",
        message: <>The collection of <b>{money(p.amount)}</b> will be removed completely and reverted on the EMI. Only a line in Activity History is kept. This cannot be undone.</> });
      if (ok) done(s().deletePayment(p.id), `${p.receiptNo} deleted and reverted.`);
    },
    dismiss: async (p: Payment) => {
      const ok = await confirm({ title: `Keep ${p.receiptNo}?`, confirmText: "Keep collection",
        message: <>The report is closed and the collection stays as it is. The person who reported it is notified.</> });
      if (ok) done(s().dismissReport(p.id, ""), `Report on ${p.receiptNo} closed – collection kept.`);
    },
  };
}
type Actions = ReturnType<typeof useApprovalActions>;

/* ---------- one collector's day ---------- */
function TallyGroup({ db, date, collectorId, list, canEdit, act }: { db: DB; date: string; collectorId: string; list: Payment[]; canEdit: boolean; act: Actions }) {
  const who = userName(db, collectorId);
  const byMethod = new Map<string, number>();
  list.forEach((p) => byMethod.set(p.method, (byMethod.get(p.method) || 0) + p.amount));
  const mode = list[0].mode;
  return (
    <Card bodyClass="p-0"
      title={<span className="flex flex-wrap items-center gap-2">{who} <Badge tone={mode === "Field" ? "cyan" : "violet"} dot={false}>{mode === "Field" ? "Field collection" : "Office collection"}</Badge></span>}
      subtitle={`${fmtDate(date)} · ${list.length} receipt${list.length > 1 ? "s" : ""}`}
      actions={<>
        <div className="text-right">
          <div className="text-lg font-extrabold tabular-nums text-ink">{money(sum(list, (p) => p.amount))}</div>
          <div className="text-xs text-slate-500">{[...byMethod.entries()].map(([m, v]) => `${m} ${money(v)}`).join(" · ")}</div>
        </div>
        {canEdit && <Button variant="success" icon={<CheckCheck size={16} />} onClick={() => act.approve(list, who)}>{list.length > 1 ? "Approve all" : "Approve"}</Button>}
      </>}>
      <div className="thin-scroll overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-slate-200/70 bg-slate-50/80 text-left text-xs font-bold text-slate-500">
              <th className="px-4 py-2.5">Time</th><th className="px-4 py-2.5">Receipt</th><th className="px-4 py-2.5">Customer</th>
              <th className="px-4 py-2.5">EMI account</th><th className="px-4 py-2.5">Method</th><th className="px-4 py-2.5 text-right">Amount</th>
              {canEdit && <th className="px-4 py-2.5 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {list.map((p) => {
              const c = customerOf(db, p);
              return (
                <tr key={p.id} className="border-b border-slate-100/80 last:border-0 hover:bg-indigo-50/40">
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">{fmtTime(p.at)}</td>
                  <td className="whitespace-nowrap px-4 py-2.5"><LinkText href={receiptHref(p)}>{p.receiptNo}</LinkText>{hasOpenReport(p) && <span className="ml-2"><Badge tone="orange" dot={false}>Reported</Badge></span>}</td>
                  <td className="px-4 py-2.5">{c ? <Link href={`/customers/view?id=${encodeURIComponent(c.id)}`} className="font-medium hover:text-primary">{c.name}</Link> : "—"}</td>
                  <td className="whitespace-nowrap px-4 py-2.5"><LinkText href={`/accounts/view?id=${encodeURIComponent(p.accountId)}`}>{p.accountId}</LinkText></td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">{p.method}{p.reference && <div className="text-xs text-slate-400">{p.reference}</div>}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums">{money(p.amount)}</td>
                  {canEdit && (
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <div className="flex justify-end gap-1">
                        <IconButton title="Approve" tone="primary" onClick={() => act.approve([p], who)}><Check size={16} /></IconButton>
                        <IconButton title="Reject and revert" tone="danger" onClick={() => act.reject(p)}><X size={16} /></IconButton>
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/* ---------- reported wrong entries ---------- */
function ReportedList({ db, rows, canEdit, canDelete, act }: { db: DB; rows: Payment[]; canEdit: boolean; canDelete: boolean; act: Actions }) {
  const cols: Column<Payment>[] = [
    { key: "receipt", label: "Receipt", sort: (p) => p.receiptNo, render: (p) => <div><LinkText href={receiptHref(p)}>{p.receiptNo}</LinkText><div className="text-xs text-slate-500">{fmtDT(p.at)}</div></div> },
    { key: "customer", label: "Customer", sort: (p) => customerOf(db, p)?.name || "", render: (p) => <div><div className="font-medium">{customerOf(db, p)?.name || "—"}</div><div className="text-xs text-slate-500">{p.accountId}</div></div> },
    { key: "amount", label: "Amount", align: "right", sort: (p) => p.amount, render: (p) => <b>{money(p.amount)}</b> },
    { key: "collector", label: "Collected by", sort: (p) => userName(db, p.collectorId), render: (p) => <div>{userName(db, p.collectorId)}<div className="text-xs text-slate-500">{p.mode} · {p.method}</div></div> },
    { key: "by", label: "Reported by", sort: (p) => p.report!.at, render: (p) => <div>{userName(db, p.report!.by)}<div className="text-xs text-slate-500">{fmtDT(p.report!.at)}</div></div> },
    { key: "reason", label: "What is wrong", className: "!whitespace-normal min-w-[220px] max-w-[360px]", render: (p) => <span className="text-sm text-slate-700">{p.report!.reason}</span> },
    { key: "state", label: "Status", render: (p) => <Badge>{paymentState(p)}</Badge> },
    {
      key: "_actions", label: "Actions", stickyRight: true, align: "right", render: (p) => (
        <div className="flex justify-end gap-1">
          {canEdit && <Button size="sm" variant="danger" icon={<Ban size={14} />} onClick={() => act.cancel(p)}>Cancel</Button>}
          {canDelete && <IconButton title="Delete collection" tone="danger" onClick={() => act.remove(p)}><Trash2 size={16} /></IconButton>}
          {canEdit && <IconButton title="Keep collection (close the report)" onClick={() => act.dismiss(p)}><Check size={16} /></IconButton>}
        </div>
      ),
    },
  ];
  return (
    <Card bodyClass="p-0" title="Reported wrong collections" subtitle="Cancel keeps the receipt marked Cancelled; Delete removes it completely. Both revert the amount on the EMI.">
      <DataTable columns={cols} rows={rows} rowKey={(p) => p.id} initialSort={{ key: "by", dir: "desc" }}
        empty={<Empty icon={<Flag size={22} />} title="No reported collections" hint="Collectors and office staff can report a wrong entry from its receipt." />} />
    </Card>
  );
}

/* ---------- decisions made ---------- */
function HistoryList({ db }: { db: DB }) {
  const [q, setQ] = useViewState("h:q", "");
  const [state, setState] = useViewState("h:state", "");
  const decidedAt = (p: Payment) => (p.status === "Reversed" ? p.reversal?.at : p.approval?.at) || p.report?.outcomeAt || "";
  const decidedBy = (p: Payment) => (p.status === "Reversed" ? p.reversal?.by : p.approval?.by) || p.report?.outcomeBy;
  const rows = db.payments
    .filter((p) => (p.approval && p.approval.status !== "Pending") || p.status === "Reversed" || p.report?.outcome)
    .filter((p) => (!state || paymentState(p) === state) && match(q, p.receiptNo, p.accountId, customerOf(db, p)?.name || "", userName(db, p.collectorId)));
  const cols: Column<Payment>[] = [
    { key: "receipt", label: "Receipt", sort: (p) => p.receiptNo, render: (p) => <div><LinkText href={receiptHref(p)}>{p.receiptNo}</LinkText><div className="text-xs text-slate-500">{fmtDT(p.at)}</div></div> },
    { key: "customer", label: "Customer", sort: (p) => customerOf(db, p)?.name || "", render: (p) => <div><div className="font-medium">{customerOf(db, p)?.name || "—"}</div><div className="text-xs text-slate-500">{p.accountId}</div></div> },
    { key: "amount", label: "Amount", align: "right", sort: (p) => p.amount, render: (p) => (p.status === "Reversed" ? <s className="text-red-500">{money(p.amount)}</s> : <b>{money(p.amount)}</b>) },
    { key: "collector", label: "Collected by", sort: (p) => userName(db, p.collectorId), render: (p) => userName(db, p.collectorId) },
    { key: "decided", label: "Decided", sort: decidedAt, render: (p) => <div>{userName(db, decidedBy(p)) || "—"}<div className="text-xs text-slate-500">{decidedAt(p) ? fmtDT(decidedAt(p)) : ""}</div></div> },
    { key: "note", label: "Reason / note", className: "!whitespace-normal min-w-[200px] max-w-[340px]", render: (p) => <span className="text-xs text-slate-600">{p.reversal?.reason || (p.report?.outcome === "Dismissed" ? `Report closed, collection kept${p.report.note ? ` – ${p.report.note}` : ""}` : "")}</span> },
    { key: "state", label: "Status", stickyRight: true, render: (p) => <Badge>{paymentState(p)}</Badge> },
  ];
  return (
    <Card bodyClass="p-0">
      <div className="grid gap-2 border-b border-slate-100 p-4 sm:grid-cols-2 lg:max-w-3xl">
        <SearchInput value={q} onChange={setQ} placeholder="Search receipt, customer, account, collector…" />
        <select className="input" value={state} onChange={(e) => setState(e.target.value)} aria-label="Filter by status">
          <option value="">All decisions</option>
          {["Approved", "Rejected", "Cancelled", "Reversed"].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <DataTable columns={cols} rows={rows} rowKey={(p) => p.id} pageSize={15} initialSort={{ key: "decided", dir: "desc" }} empty={<Empty title="No decisions yet" />} />
    </Card>
  );
}
