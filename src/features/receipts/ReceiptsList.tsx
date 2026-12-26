"use client";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { Receipt, Wallet, Building2, Bike } from "lucide-react";
import { useViewState } from "@/lib/nav";
import { useCan, useDB, useMe } from "@/lib/store";
import { paymentViews, type PaymentView, paymentState, hasOpenReport } from "@/lib/selectors";
import { fmtDate, fmtDT, inRange, match, money, num, sum } from "@/lib/utils";
import { downloadExcel } from "@/lib/excel";
import { Badge, Button, Card, Kpi, PageHeader, SearchInput } from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { DateFilter, ExportButtons, LinkText, useDateRange } from "@/components/common";

export function ReceiptsList() {
  const db = useDB();
  const me = useMe()!;
  const can = useCan();
  const router = useRouter();
  const dr = useDateRange();
  const [q, setQ] = useViewState("q", "");
  const [method, setMethod] = useViewState("method", "");
  const [mode, setMode] = useViewState("mode", "");
  const [collector, setCollector] = useViewState("collector", "");
  const [status, setStatus] = useViewState("status", "");
  const isAgent = me.role === "Agent";

  const base = useMemo(() => paymentViews(db).filter((p) => !isAgent || p.collectorId === me.id), [db, isAgent, me.id]);
  const rows = useMemo(() => base.filter((p) =>
    inRange(p.at, dr.range.from, dr.range.to) &&
    match(q, p.receiptNo, p.accountId, p.customer.name, p.customer.mobile, p.reference) &&
    (!method || p.method === method) && (!mode || p.mode === mode) && (!collector || p.collectorId === collector) && (!status || paymentState(p) === status)
  ), [base, dr.range, q, method, mode, collector, status]);
  const good = rows.filter((p) => p.status === "Completed");
  const collectors = db.users.filter((u) => base.some((p) => p.collectorId === u.id));

  const cols: Column<PaymentView>[] = [
    { key: "receiptNo", label: "Receipt no.", render: (p) => <LinkText href={`/receipts/view?id=${encodeURIComponent(p.id)}`}>{p.receiptNo}</LinkText> },
    { key: "at", label: "Date & time", render: (p) => fmtDT(p.at) },
    { key: "customer", label: "Customer", sort: (p) => p.customer.name, render: (p) => <><div className="font-medium text-slate-800">{p.customer.name}</div><div className="text-xs text-slate-500">{p.customer.mobile}</div></> },
    { key: "accountId", label: "EMI account", render: (p) => <LinkText href={`/accounts/view?id=${encodeURIComponent(p.accountId)}`}>{p.accountId}</LinkText> },
    { key: "area", label: "Area", sort: (p) => p.area.code, render: (p) => <span title={p.area.name}>{p.area.code}</span> },
    { key: "amount", label: "Amount", align: "right", render: (p) => (p.status === "Reversed" ? <s className="text-red-500">{money(p.amount)}</s> : <b>{money(p.amount)}</b>) },
    { key: "method", label: "Method", render: (p) => <>{p.method}{p.reference && <div className="text-xs text-slate-500">{p.reference}</div>}</> },
    { key: "mode", label: "Mode", render: (p) => <Badge>{p.mode}</Badge> },
    { key: "collector", label: "Collected by", sort: (p) => p.collector?.name || "", render: (p) => p.collector?.name },
    { key: "status", label: "Status", stickyRight: true, render: (p) => <span className="flex items-center gap-1"><Badge>{paymentState(p)}</Badge>{hasOpenReport(p) && <Badge tone="orange" dot={false}>Reported</Badge>}</span> },
  ];

  const exportCsv = () => downloadExcel(`receipts-${dr.range.from}-to-${dr.range.to}.xlsx`, [
    { label: "Receipt No", value: (p: PaymentView) => p.receiptNo },
    { label: "Date Time", value: (p) => p.at.replace("T", " ") },
    { label: "Customer", value: (p) => p.customer.name },
    { label: "Mobile", value: (p) => p.customer.mobile },
    { label: "EMI Account", value: (p) => p.accountId },
    { label: "Area", value: (p) => p.area.name },
    { label: "Amount", value: (p) => p.amount },
    { label: "Method", value: (p) => p.method },
    { label: "Reference", value: (p) => p.reference },
    { label: "Mode", value: (p) => p.mode },
    { label: "Collected By", value: (p) => p.collector?.name },
    { label: "Status", value: (p) => paymentState(p) },
  ], rows, ["Total (completed)", "", "", "", "", "", sum(good, (p) => p.amount)], { title: "Payment Receipts", subtitle: `${fmtDate(dr.range.from)} to ${fmtDate(dr.range.to)}` });

  return (
    <>
      <PageHeader
        title={isAgent ? "My Receipts" : "Payment Receipts"}
        subtitle={isAgent ? "Receipts for payments you collected" : "Receipt history for all office and field collections"}
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Collection Management" }, { label: "Payment Receipts" }]}
        actions={<>
          <ExportButtons onExcel={exportCsv} />
          {can("collection", "create") && <Button icon={<Wallet size={16} />} href="/collection">{isAgent ? "Collect payment" : "Record payment"}</Button>}
        </>}
      />
      <div className="mb-4"><DateFilter state={dr} presets={["today", "week", "month", "last30", "custom"]} /></div>
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={`Collected · ${dr.range.label}`} value={money(sum(good, (p) => p.amount))} icon={<Wallet size={20} />} tone="green" />
        <Kpi label="Receipts issued" value={num(rows.length)} sub={`${rows.length - good.length} reversed`} icon={<Receipt size={20} />} />
        <Kpi label="Office collections" value={money(sum(good.filter((p) => p.mode === "Office"), (p) => p.amount))} icon={<Building2 size={20} />} tone="violet" />
        <Kpi label="Field collections" value={money(sum(good.filter((p) => p.mode === "Field"), (p) => p.amount))} icon={<Bike size={20} />} tone="cyan" />
      </div>
      <Card bodyClass="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-4">
          <SearchInput value={q} onChange={setQ} placeholder="Receipt, account, customer, reference…" className="w-full sm:w-72" />
          <select className="input !w-auto" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Method">
            <option value="">All methods</option>{["Cash", "UPI", "Bank Transfer", "Other"].map((m) => <option key={m}>{m}</option>)}
          </select>
          <select className="input !w-auto" value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Mode">
            <option value="">Office & field</option><option>Office</option><option>Field</option>
          </select>
          {!isAgent && (
            <select className="input !w-auto" value={collector} onChange={(e) => setCollector(e.target.value)} aria-label="Collector">
              <option value="">All collectors</option>{collectors.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          )}
          <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            <option value="">All statuses</option>{["Awaiting approval", "Approved", "Rejected", "Cancelled", "Reversed"].map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <DataTable columns={cols} rows={rows} rowKey={(p) => p.id} onRowClick={(p) => router.push(`/receipts/view?id=${encodeURIComponent(p.id)}`)} pageSize={15}
          footer={<tr><td className="px-4 py-3" colSpan={5}>Total ({good.length} completed receipts)</td><td className="px-4 py-3 text-right">{money(sum(good, (p) => p.amount))}</td><td colSpan={4} /></tr>} />
      </Card>
    </>
  );
}
