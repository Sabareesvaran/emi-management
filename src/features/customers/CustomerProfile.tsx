"use client";
import Link from "next/link";
import { useMemo } from "react";
import { AlertTriangle, CheckCircle2, FilePlus2, FileText, IdCard, Mail, MapPin, Pencil, Phone, Power, Trash2, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useDelete } from "@/components/useDelete";
import { useViewState } from "@/lib/nav";
import { useCan, useDB, useStore } from "@/lib/store";
import { customerDeactivateError, customerDeleteError, customerView, inScope, paymentViews, userName, type PaymentView } from "@/lib/selectors";
import { cx, fmtDate, fmtDT, maskAadhaar, money, pct, phone, sum } from "@/lib/utils";
import { Alert, Avatar, Badge, Button, Card, Empty, Kpi, PageHeader, Progress, Tabs, toast, useConfirm } from "@/components/ui";
import { AgentCell, DetailGrid, LinkText, useScope } from "@/components/common";
import { ProofList } from "./Proofs";

type Tab = "emis" | "payments" | "activity";
type Activity = ReturnType<typeof useDB>["activities"][number];

export function CustomerProfile({ id }: { id: string }) {
  const db = useDB();
  const can = useCan();
  const scope = useScope();
  const confirm = useConfirm();
  const setStatus = useStore((s) => s.setCustomerStatus);
  const deleteCustomer = useStore((s) => s.deleteCustomer);
  const del = useDelete();
  const router = useRouter();
  const [liveTab, setLiveTab] = useViewState<Tab>("liveTab", "emis");
  const [histTab, setHistTab] = useViewState<Tab>("histTab", "emis");
  const c = customerView(db, id);
  const pays = useMemo(() => paymentViews(db).filter((p) => p.customer.id === id), [db, id]);

  if (!c) return <Alert tone="danger" title="Customer not found">The customer ID {id} does not exist.</Alert>;
  if (!inScope(scope, c.areaId)) {
    return <Alert tone="danger" title="Access restricted">This customer belongs to {c.area.name}, which is not one of your assigned areas.</Alert>;
  }
  const accIds = new Set(c.accounts.map((a) => a.id));
  const activity = db.activities.filter((a) => a.record.startsWith(id + " ") || [...accIds].some((x) => a.record.includes(x)));
  const overdueAccs = c.accounts.filter((a) => a.accStatus === "Overdue");
  const overdueEmis = sum(overdueAccs, (a) => a.overdueRows.length);
  const live = c.accounts.filter((a) => a.accStatus === "Active" || a.accStatus === "Overdue");
  // history = every EMI that is no longer running: completed, pre-closed (paid off before the last due date) and cancelled
  const history = c.accounts.filter((a) => a.accStatus === "Completed" || a.accStatus === "Cancelled").map((a) => {
    const cancelled = a.accStatus === "Cancelled";
    const closedOn = a.closure?.at || (cancelled
      ? db.activities.find((x) => x.record === a.id && x.action === "Cancelled EMI account")?.at
      : a.lastPayment?.at);
    // pre-closed = fully paid while two or more instalments were not yet due (paying just the last one early is a normal completion)
    const secondLastDue = a.schedule[a.schedule.length - 2]?.due;
    const label = cancelled ? "Cancelled" : a.closure?.type === "Preclosed" || (closedOn && secondLastDue && closedOn.slice(0, 10) < secondLastDue) ? "Pre-closed" : "Completed";
    return { ...a, closedOn, label };
  }).sort((a, b) => (b.closedOn || b.startDate).localeCompare(a.closedOn || a.startDate));
  // the cards describe the active EMIs
  const totalPaid = sum(live, (a) => a.paid);
  const emisTotal = sum(live, (a) => a.n);
  const emisPaid = sum(live, (a) => a.instDone);
  const emisLeft = emisTotal - emisPaid;
  // payments / activity split: running EMIs vs completed ones (customer-level entries stay with the active part)
  const histIds = new Set(history.map((a) => a.id));
  const livePays = pays.filter((p) => !histIds.has(p.accountId));
  const histPays = pays.filter((p) => histIds.has(p.accountId));
  const isHist = (r: string) => [...histIds].some((x) => r.includes(x));
  const liveActivity = activity.filter((a) => !isHist(a.record));
  const histActivity = activity.filter((a) => isHist(a.record));
  const plural = (n: number) => `${n} EMI${n === 1 ? "" : "s"}`;

  return (
    <>
      <PageHeader title={c.name} crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Customers", href: "/customers" }, { label: c.id }]}
        actions={<>
          {can("customers", "edit") && <Button variant="secondary" icon={<Pencil size={16} />} href={`/customers/edit?id=${encodeURIComponent(id)}`}>Edit</Button>}
          {can("customers", "edit") && scope.role === "Admin" && (
            <Button variant="secondary" icon={<Power size={16} />} onClick={async () => {
              const next = c.status === "Active" ? "Inactive" : "Active";
              const block = next === "Inactive" ? customerDeactivateError(db, id) : null;
              if (block) { toast.error(block); return; }
              if (await confirm({ title: `${next === "Inactive" ? "Deactivate" : "Activate"} customer?`, message: next === "Inactive" ? "Inactive customers cannot be selected for new EMI accounts. Existing accounts and payment history are kept." : "The customer will be available for new EMI accounts again.", tone: next === "Inactive" ? "danger" : "primary" })) {
                const r = setStatus(id, next);
                if (r.ok) toast.success(`Customer marked ${next}.`); else toast.error(r.error);
              }
            }}>{c.status === "Active" ? "Deactivate" : "Activate"}</Button>
          )}
          {can("customers", "delete") && c.accounts.length === 0 && (
            <Button variant="secondary" icon={<Trash2 size={16} />} onClick={() => del({ noun: "customer", name: c.name, block: customerDeleteError(db, id), run: () => deleteCustomer(id), onDone: () => router.push("/customers") })}>Delete</Button>
          )}
          {can("accounts", "create") && c.status === "Active" && <Button variant="outline" icon={<FilePlus2 size={16} />} href={`/accounts/new?customer=${id}`}>New EMI account</Button>}
          {can("collection", "create") && c.activeCount > 0 && <Button icon={<Wallet size={16} />} href={`/collection?account=${(overdueAccs[0] || c.accounts.find((a) => a.accStatus === "Active"))?.id}`}>Collect payment</Button>}
        </>} />

      {overdueAccs.length > 0 && (
        <div className="mb-5"><Alert tone="danger" title={`${money(c.overdueAmt)} overdue across ${overdueAccs.length} account(s)`}>Oldest unpaid instalment is {c.daysOverdue} days overdue. {c.agent ? `Follow-up: ${c.agent.name} (${phone(c.agent.mobile)}).` : "Area has no assigned agent – office follow-up required."}</Alert></div>
      )}

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-1">
          <div className="flex items-center gap-4">
            <Avatar name={c.name} size={64} src={c.photo} />
            <div>
              <div className="text-lg font-semibold text-slate-900">{c.name}</div>
              <div className="text-sm text-slate-500">{c.id} · since {fmtDate(c.createdAt)}</div>
              <div className="mt-1"><Badge>{c.statusLabel}</Badge></div>
            </div>
          </div>
          <div className="mt-5 space-y-2.5 text-sm">
            <div className="flex items-center gap-2.5"><Phone size={16} className="text-slate-400" /><a href={`tel:${c.mobile}`} className="hover:text-primary">{phone(c.mobile)}</a>{c.altMobile && <span className="text-slate-500">· Alt {phone(c.altMobile)}</span>}</div>
            {c.email && <div className="flex items-center gap-2.5"><Mail size={16} className="text-slate-400" />{c.email}</div>}
            {(c.aadhaar || c.pan) && (
              <div className="flex items-center gap-2.5"><IdCard size={16} className="text-slate-400" />
                <span>{c.aadhaar && <>Aadhaar <span className="font-mono">{maskAadhaar(c.aadhaar)}</span></>}{c.aadhaar && c.pan && <span className="text-slate-400"> · </span>}{c.pan && <>PAN <span className="font-mono">{c.pan}</span></>}</span>
              </div>
            )}
            <div className="flex items-start gap-2.5"><MapPin size={16} className="mt-0.5 shrink-0 text-slate-400" /><span>{c.address}{c.landmark && <span className="block text-xs text-slate-500">Landmark: {c.landmark}</span>}</span></div>
          </div>
          <div className="mt-5 rounded-xl border border-slate-100 bg-slate-50 p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Area & collection agent</div>
            <div className="mt-2 flex items-center justify-between text-sm"><span className="text-slate-500">Area</span><Link href={`/areas/view?id=${encodeURIComponent(c.areaId)}`} className="font-medium hover:text-primary">{c.area.name}</Link></div>
            <div className="mt-1.5 flex items-center justify-between text-sm"><span className="text-slate-500">Collection agent</span><AgentCell agent={c.agent} /></div>
            {c.agent && <div className="mt-1.5 flex items-center justify-between text-sm"><span className="text-slate-500">Agent mobile</span><span>{phone(c.agent.mobile)}</span></div>}
          </div>
          <div className="mt-5">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Proofs</div>
            <ProofList proofs={c.proofs} />
          </div>
          <div className="mt-4 text-xs text-slate-400">Registered by {userName(db, c.createdBy)} on {fmtDT(c.createdAt)}</div>
        </Card>

        <div className="space-y-5 xl:col-span-2">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Active EMI accounts" value={c.activeCount} sub={live.length ? `${emisPaid} paid · ${emisLeft} to pay (of ${emisTotal})` : "No running EMIs"} icon={<FileText size={20} />} tone="violet" />
            <Kpi label="Total dues payable" value={money(c.outstanding)} sub={live.length ? `${plural(emisLeft)} to pay` : "Nothing to pay"} icon={<Wallet size={20} />} tone="amber" />
            <Kpi label="Total dues paid" value={money(totalPaid)} sub={live.length ? `${plural(emisPaid)} paid` : "No running EMIs"} icon={<CheckCircle2 size={20} />} tone="green" />
            <Kpi label="Overdues" value={money(c.overdueAmt)} sub={overdueEmis ? `${overdueEmis} EMI${overdueEmis === 1 ? "" : "s"} · ${c.daysOverdue} days` : "None"} icon={<AlertTriangle size={20} />} tone={c.overdueAmt ? "red" : "green"} alert={c.overdueAmt > 0} />
          </div>

          {/* part 1 – EMIs that are still running, with their payments and activity */}
          <Card title="Active EMIs" subtitle={live.length ? `${live.length} ongoing EMI account${live.length === 1 ? "" : "s"}` : undefined} bodyClass="pt-2">
            <Tabs value={liveTab} onChange={setLiveTab} tabs={[
              { key: "emis", label: "EMI details", count: live.length },
              { key: "payments", label: "Payment history", count: livePays.length },
              { key: "activity", label: "Activity", count: liveActivity.length },
            ]} />
            {liveTab === "emis" && (
            <div className="space-y-3">
              {live.map((a) => (
                <div key={a.id} className={cx("rounded-xl border p-4", a.accStatus === "Overdue" ? "border-red-200 bg-red-50/30" : "border-slate-200")}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link href={`/accounts/view?id=${encodeURIComponent(a.id)}`} className="font-semibold text-slate-900 hover:text-primary">{a.product.name}</Link>
                      <div className="text-xs text-slate-500">{a.id} · {a.plan.name} · {money(a.inst)} {a.frequency.toLowerCase()} × {a.n} · started {fmtDate(a.startDate)}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge>{a.accStatus}</Badge>
                      {can("collection", "create") && <Button size="sm" icon={<Wallet size={14} />} href={`/collection?account=${a.id}`}>Collect</Button>}
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <div><div className="text-xs text-slate-500">Total payable</div><div className="font-medium">{money(a.total)}</div></div>
                    <div><div className="text-xs text-slate-500">Paid</div><div className="font-medium text-emerald-700">{money(a.paid)}</div></div>
                    <div><div className="text-xs text-slate-500">Balance</div><div className="font-medium">{money(a.outstanding)}</div></div>
                    <div><div className="text-xs text-slate-500">Next due</div><div className="font-medium">{a.nextDue ? `${money(a.nextDue.balance)} · ${fmtDate(a.nextDue.due)}` : "—"}</div></div>
                  </div>
                  <div className="mt-3 flex items-center gap-3"><Progress value={pct(a.instDone, a.n)} tone="blue" /><span className="shrink-0 text-xs text-slate-500">{a.instDone}/{a.n} instalments paid</span></div>
                  {a.overdueRows.length > 0 && (
                    <div className="mt-3 rounded-lg border border-red-200 bg-white px-3 py-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-red-700"><AlertTriangle size={14} /> {a.overdueRows.length} overdue EMI{a.overdueRows.length === 1 ? "" : "s"} · {money(a.overdueAmt)}</div>
                      <table className="mt-1 w-full text-xs">
                        <thead><tr className="text-left text-slate-500"><th className="py-1 font-medium">Instalment</th><th className="font-medium">Due date</th><th className="font-medium">Days overdue</th><th className="text-right font-medium">Amount</th></tr></thead>
                        <tbody>{a.overdueRows.map((r) => <tr key={r.no} className="border-t border-red-100"><td className="py-1">#{r.no}</td><td>{fmtDate(r.due)}</td><td>{r.daysOverdue}</td><td className="text-right font-medium">{money(r.balance)}</td></tr>)}</tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))}
              {!live.length && <Empty title="No active EMIs" hint={c.status === "Inactive" ? "This customer is inactive. Activate the customer to create a new EMI account." : undefined}
                action={can("accounts", "create") && c.status === "Active" && <Button href={`/accounts/new?customer=${id}`}>Create EMI account</Button>} />}
            </div>
            )}
            {liveTab === "payments" && <PaymentsTable pays={livePays} empty="No payments on the active EMIs yet" />}
            {liveTab === "activity" && <ActivityList items={liveActivity} />}
          </Card>

          {/* part 2 – completed EMIs, with their payments and activity */}
          <Card title="History" subtitle="Completed, pre-closed and cancelled EMIs" bodyClass="pt-2">
            <Tabs value={histTab} onChange={setHistTab} tabs={[
              { key: "emis", label: "EMI history", count: history.length },
              { key: "payments", label: "Payment history", count: histPays.length },
              { key: "activity", label: "Activity", count: histActivity.length },
            ]} />
            {histTab === "emis" && (
              <div className="thin-scroll overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead><tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500"><th className="py-2 pr-3">Account</th><th className="py-2 pr-3">Product</th><th className="py-2 pr-3">Started</th><th className="py-2 pr-3">EMI</th><th className="py-2 pr-3 text-right">Total payable</th><th className="py-2 pr-3 text-right">Paid</th><th className="py-2 pr-3 text-center">Instalments</th><th className="sticky right-0 bg-white py-2 pl-3 shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.18)]">Status</th></tr></thead>
                  <tbody>
                    {history.map((a) => (
                      <tr key={a.id} className="border-b border-slate-100 last:border-0">
                        <td className="py-2.5 pr-3"><LinkText href={`/accounts/view?id=${encodeURIComponent(a.id)}`}>{a.id}</LinkText></td>
                        <td className="py-2.5 pr-3"><div className="font-medium">{a.product.name}</div><div className="text-xs text-slate-500">{a.plan.name}</div></td>
                        <td className="py-2.5 pr-3">{fmtDate(a.startDate)}</td>
                        <td className="py-2.5 pr-3">{money(a.inst)} × {a.n}</td>
                        <td className="py-2.5 pr-3 text-right">{money(a.total)}</td>
                        <td className="py-2.5 pr-3 text-right text-emerald-700">{money(a.paid)}</td>
                        <td className="py-2.5 pr-3 text-center">{a.instDone}/{a.n}</td>
                        <td className="sticky right-0 bg-white py-2.5 pl-3 shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.18)]"><Badge tone={a.label === "Pre-closed" ? "blue" : undefined}>{a.label}</Badge>
                          {a.closedOn && <div className="mt-0.5 text-xs text-slate-500">{a.label === "Cancelled" ? "Cancelled" : "Closed"} {fmtDate(a.closedOn)}</div>}
                          {a.discount > 0 && <div className="text-xs text-slate-500">Discount {money(a.discount)}</div>}
                          {a.closure?.writtenOff ? <div className="text-xs text-slate-500">Not collected {money(a.closure.writtenOff)}</div> : null}
                          {a.cancelReason && <div className="max-w-[200px] text-xs text-slate-500" title={a.cancelReason}>{a.cancelReason}</div>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!history.length && <Empty title="No EMI history yet" hint="EMI accounts move here once they are completed, pre-closed or cancelled." />}
              </div>
            )}

            {histTab === "payments" && <PaymentsTable pays={histPays} empty="No payments on past EMIs" />}
            {histTab === "activity" && <ActivityList items={histActivity} />}
          </Card>

          <Card title="Personal information">
            <DetailGrid cols={3} items={[
              ["Customer ID", c.id], ["Full name", c.name], ["Status", <Badge key="s">{c.status}</Badge>],
              ["Mobile", phone(c.mobile)], ["Alternate mobile", c.altMobile ? phone(c.altMobile) : "—"], ["Email", c.email || "—"],
              ["Area", c.area.name], ["Landmark", c.landmark || "—"], ["Registered on", fmtDate(c.createdAt)],
            ]} />
          </Card>
        </div>
      </div>
    </>
  );
}

function PaymentsTable({ pays, empty }: { pays: PaymentView[]; empty: string }) {
  return (
    <div className="thin-scroll overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead><tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500"><th className="py-2 pr-3">Receipt</th><th className="py-2 pr-3">Date & time</th><th className="py-2 pr-3">Account</th><th className="py-2 pr-3">Collector</th><th className="py-2 pr-3">Method</th><th className="py-2 text-right">Amount</th></tr></thead>
        <tbody>
          {pays.map((p) => (
            <tr key={p.id} className="border-b border-slate-100 last:border-0">
              <td className="py-2.5 pr-3"><LinkText href={`/receipts/view?id=${encodeURIComponent(p.id)}`}>{p.receiptNo}</LinkText></td>
              <td className="py-2.5 pr-3">{fmtDT(p.at)}</td>
              <td className="py-2.5 pr-3">{p.accountId}<div className="text-xs text-slate-500">{p.product.name}</div></td>
              <td className="py-2.5 pr-3">{p.collector?.name} <Badge>{p.mode}</Badge></td>
              <td className="py-2.5 pr-3">{p.method}</td>
              <td className="py-2.5 text-right font-semibold">{p.status === "Reversed" ? <span className="text-red-500"><s>{money(p.amount)}</s> Reversed</span> : money(p.amount)}</td>
            </tr>
          ))}
        </tbody>
        {pays.length > 0 && <tfoot><tr className="border-t border-slate-200 font-semibold"><td className="py-2.5" colSpan={5}>Total paid ({pays.filter((p) => p.status !== "Reversed").length} payments)</td><td className="py-2.5 text-right">{money(sum(pays.filter((p) => p.status !== "Reversed"), (p) => p.amount))}</td></tr></tfoot>}
      </table>
      {!pays.length && <Empty title={empty} />}
    </div>
  );
}

function ActivityList({ items }: { items: Activity[] }) {
  const db = useDB();
  return (
    <ol className="relative ml-2 border-l border-slate-200">
      {items.map((a) => (
        <li key={a.id} className="mb-4 ml-5">
          <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-white bg-primary" />
          <div className="text-sm text-slate-800"><b className="font-medium">{a.action}</b> · {a.record}</div>
          {(a.prev || a.next) && <div className="text-xs text-slate-500">{a.prev && <><s>{a.prev}</s> → </>}{a.next}</div>}
          <div className="text-xs text-slate-400">{userName(db, a.userId)} · {fmtDT(a.at)}</div>
        </li>
      ))}
      {!items.length && <Empty title="No activity recorded" />}
    </ol>
  );
}
