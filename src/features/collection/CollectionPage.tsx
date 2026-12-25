"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, CalendarClock, Lock, MapPin, Phone, Search, Users, Wallet } from "lucide-react";
import { usePrevPage, useViewState } from "@/lib/nav";
import { useDB, useMe } from "@/lib/store";
import { accountView, accountViews, agentOfUser, inScope, type AccountView, collectionToday } from "@/lib/selectors";
import type { Payment } from "@/lib/types";
import { cx, fmtDate, match, money, phone, sum, today } from "@/lib/utils";
import { Alert, Avatar, Badge, Button, Card, Empty, PageHeader, Tabs } from "@/components/ui";
import { useScope } from "@/components/common";
import { SearchSelect } from "@/components/ui/SearchSelect";

const ALL = "__all";
import { AccountSnapshot, PaymentForm, PaymentSuccess } from "./PaymentForm";

export function CollectionPage() {
  const me = useMe()!;
  return me.role === "Agent" ? <FieldCollection /> : <OfficeCollection />;
}

const crumbs = [{ label: "Home", href: "/dashboard" }, { label: "Collection Management" }, { label: "Payment Collection" }];

/* ============================ OFFICE ============================ */
function OfficeCollection() {
  const db = useDB();
  const sp = useSearchParams();
  const router = useRouter();
  const pre = sp.get("account") || "";
  // where "Back" leads in direct mode: an explicit ?back=/path, otherwise the page the user came from
  const prev = usePrevPage();
  const backTo = sp.get("back")?.startsWith("/") ? sp.get("back")! : prev?.url;
  const goBack = () => (backTo ? router.push(backTo) : router.back());
  const backLabel = prev && prev.url === backTo && prev.title ? `Back to ${prev.title}` : backTo?.startsWith("/accounts/") ? "Back to EMI account" : "Back";
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string>(pre && accountView(db, pre) ? pre : "");
  // opened from "Collect" (dashboard due list, account or customer page): the customer is already chosen,
  // so the search step is hidden until the user asks to find another customer
  const [direct, setDirect] = useState(!!pre && !!accountView(db, pre));
  const [done, setDone] = useState<Payment | null>(null);
  const acc = selected ? accountView(db, selected) : undefined;
  const findAnother = () => { setDirect(false); setSelected(""); setDone(null); setQ(""); router.replace("/collection"); };

  const results = useMemo(() => {
    if (!q.trim()) return [];
    // only ongoing EMIs can take a payment – completed, pre-closed and cancelled accounts are left out
    return accountViews(db).filter((a) => (a.accStatus === "Active" || a.accStatus === "Overdue") && match(q, a.customer.name, a.customer.mobile, a.customer.id, a.id, a.product.name)).slice(0, 12);
  }, [db, q]);
  const byCustomer = useMemo(() => {
    const m = new Map<string, AccountView[]>();
    results.forEach((a) => m.set(a.customerId, [...(m.get(a.customerId) || []), a]));
    return [...m.values()];
  }, [results]);
  const T = today();
  const officeToday = db.payments.filter((p) => p.mode === "Office" && p.status === "Completed" && p.at.startsWith(T));

  const paymentCard = acc && (done ? (
    <PaymentSuccess payment={done} onAnother={direct ? goBack : () => { setDone(null); setSelected(""); setQ(""); }}
      anotherLabel={direct ? backLabel : undefined} />
  ) : (
    <Card title={`Record payment – ${acc.id}`} subtitle={`${acc.customer.name} · ${acc.product.name}`} actions={<Link href={`/accounts/${acc.id}`} className="text-sm text-primary hover:underline">View account</Link>}>
      <AccountSnapshot a={acc} />
      {acc.status === "Cancelled" || acc.outstanding <= 0 ? (
        <div className="mt-4"><Alert tone="info" title={acc.status === "Cancelled" ? "Account cancelled" : "Account fully paid"}>No payment can be recorded on this account.</Alert></div>
      ) : (
        <>
          {acc.overdueRows.length > 0 && <div className="mt-4"><Alert tone="warning">{acc.overdueRows.length} instalment(s) overdue since {fmtDate(acc.overdueRows[0].due)} ({acc.daysOverdue} days).</Alert></div>}
          <div className="mt-5"><PaymentForm key={acc.id} account={acc} onDone={setDone} /></div>
        </>
      )}
    </Card>
  ));

  if (direct && acc) {
    return (
      <>
        <PageHeader title="Payment Collection" subtitle={`Office collection – ${acc.customer.name}`} crumbs={crumbs}
          actions={<>
            <Button variant="secondary" icon={<ArrowLeft size={16} />} onClick={goBack}>{backLabel}</Button>
            <Button variant="ghost" icon={<Search size={16} />} onClick={findAnother}>Find another customer</Button>
          </>} />
        <div className="mx-auto max-w-3xl">{paymentCard}</div>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Payment Collection" subtitle="Office collection – record payments received at the counter" crumbs={crumbs}
        actions={<Badge tone="violet">Mode: Office collection</Badge>} />
      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Find customer" subtitle="Search by name, mobile, customer ID or EMI account">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className="input pl-9" placeholder="e.g. Ramesh, 98…, C001, EMI-…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus={!pre} />
            </div>
            <div className="mt-3 space-y-3">
              {!q.trim() && <p className="text-xs text-slate-500">Start typing to search. Tip: open an EMI account and click “Collect payment” to land here pre-selected.</p>}
              {q.trim() && !results.length && <Empty title="No ongoing EMI accounts match" hint="Completed, pre-closed and cancelled EMIs are not listed – they have nothing left to collect." />}
              {byCustomer.map((list) => (
                <div key={list[0].customerId} className="rounded-lg border border-slate-200">
                  <div className="flex items-center gap-2.5 border-b border-slate-100 px-3 py-2">
                    <Avatar name={list[0].customer.name} size={28} />
                    <div className="min-w-0 text-sm"><div className="font-medium">{list[0].customer.name}</div><div className="text-xs text-slate-500">{phone(list[0].customer.mobile)} · {list[0].area.name}</div></div>
                  </div>
                  {list.map((a) => (
                    <button key={a.id} type="button" onClick={() => { setSelected(a.id); setDone(null); }}
                      className={cx("flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50", selected === a.id && "bg-blue-50")}>
                      <span className="min-w-0"><span className="block font-medium text-primary">{a.id}</span><span className="block truncate text-xs text-slate-500">{a.product.name}</span></span>
                      <span className="shrink-0 text-right"><span className="block font-semibold">{money(a.outstanding)}</span><Badge>{a.accStatus}</Badge></span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </Card>
          <Card title="Office collections today">
            <div className="text-2xl font-semibold">{money(sum(officeToday, (p) => p.amount))}</div>
            <div className="text-xs text-slate-500">{officeToday.length} receipts at the office · <Link href="/receipts" className="text-primary hover:underline">Receipt history</Link></div>
          </Card>
        </div>

        <div className="lg:col-span-3">
          {!acc ? (
            <Card><Empty icon={<Wallet size={22} />} title="Select an EMI account" hint="Search for a customer on the left and pick the EMI account the payment is for." /></Card>
          ) : paymentCard}
        </div>
      </div>
    </>
  );
}

/* ============================ FIELD (agent) ============================ */
function FieldCollection() {
  const db = useDB();
  const me = useMe()!;
  const scope = useScope();
  const sp = useSearchParams();
  const agent = agentOfUser(db, me.id);
  const myAreas = db.areas.filter((a) => !!agent && a.agentId === agent.id);
  const preAcc = sp.get("account") || "";
  const preAccView = preAcc ? accountView(db, preAcc) : undefined;
  const blocked = !!preAccView && !inScope(scope, preAccView.customer.areaId);
  const preArea = sp.get("area") || (preAccView && !blocked ? preAccView.customer.areaId : "") || (myAreas.length === 1 ? myAreas[0].id : "");
  // the chosen area and tab are remembered, so coming back from a customer or receipt lands on the same list
  const [savedArea, setAreaId] = useViewState("area", "", myAreas.some((a) => a.id === preArea) && (sp.get("area") || preAcc) ? preArea : null);
  const areaId = myAreas.some((a) => a.id === savedArea) ? savedArea : myAreas.some((a) => a.id === preArea) ? preArea : "";
  const [tab, setTab] = useViewState<"due" | "overdue" | "all">("tab", "due");
  const [accId, setAccId] = useState(preAccView && !blocked ? preAcc : "");
  const [q, setQ] = useViewState("q", "");
  const [page, setPage] = useViewState("page", 0);
  const [done, setDone] = useState<Payment | null>(null);
  const T = today();

  // not cancelled: an account completed by today's payment stays reachable (receipt screen, ticked in "Due today")
  const accs = useMemo(() => accountViews(db).filter((a) => inScope(scope, a.customer.areaId) && a.status !== "Cancelled"), [db, scope]);
  // today's group: due today + missed earlier on the same weekday (one row per account, with the total to collect)
  const todayRows = useMemo(() => new Map(collectionToday(db).filter((r) => inScope(scope, r.account.customer.areaId)).map((r) => [r.account.id, r])), [db, scope]);
  const areaCards = myAreas.map((ar) => {
    const list = accs.filter((a) => a.customer.areaId === ar.id);
    const due = [...todayRows.values()].filter((r) => r.account.customer.areaId === ar.id);
    return {
      area: ar, customers: db.customers.filter((c) => c.areaId === ar.id).length,
      dueCount: due.length, toCollect: sum(due, (r) => r.toCollect), pending: due.filter((r) => r.toCollect > 0).length,
      overdue: list.filter((a) => a.accStatus === "Overdue").length,
    };
  }).sort((x, y) => y.toCollect - x.toCollect || x.area.code.localeCompare(y.area.code)); // most left to collect first
  const acc = accId ? accs.find((a) => a.id === accId) : undefined;
  const area = myAreas.find((a) => a.id === areaId);
  const inArea = accs.filter((a) => (areaId ? a.customer.areaId === areaId : myAreas.some((x) => x.id === a.customer.areaId)));
  const lists = {
    due: inArea.filter((a) => todayRows.has(a.id)),
    overdue: inArea.filter((a) => a.accStatus === "Overdue"),
    all: inArea.filter((a) => a.accStatus === "Active" || a.accStatus === "Overdue"), // ongoing EMIs only
  };
  // the agent's priority: who still has to pay today comes first, those already collected today go to the end
  // (they stay listed – a customer may pay ahead)
  const paidToday = (a: AccountView) => a.payments.some((p) => p.status === "Completed" && p.at.startsWith(T));
  const rank = (a: AccountView) => {
    const row = todayRows.get(a.id);
    if (row && row.toCollect > 0) return row.overdueAmt > 0 ? 0 : 1; // today's group: missed EMIs first, then due today
    if (row || paidToday(a)) return a.overdueAmt > 0 ? 2 : 4;          // collected today (still overdue elsewhere stays up)
    return a.overdueAmt > 0 ? 2 : 3;                                    // another day's overdue, then nothing due today
  };
  const shown = lists[tab].filter((a) => match(q, a.customer.name, a.customer.mobile, a.id, a.customer.landmark || "", a.area.name, a.area.code))
    .map((a) => ({ a, r: rank(a) }))
    .sort((x, y) => x.r - y.r || (x.r === 0 || x.r === 2 ? y.a.daysOverdue - x.a.daysOverdue : 0)
      || x.a.area.code.localeCompare(y.a.area.code) || x.a.customer.name.localeCompare(y.a.customer.name))
    .map((x) => x.a);
  const collectedCount = shown.filter((a) => rank(a) === 4).length;
  const PER = 15;
  const pages = Math.max(1, Math.ceil(shown.length / PER));
  const pg = Math.min(page, pages - 1);
  const pageRows = shown.slice(pg * PER, pg * PER + PER);
  const myToday = db.payments.filter((p) => p.collectorId === me.id && p.status === "Completed" && p.at.startsWith(T));

  const header = <PageHeader title="Collect Payment" subtitle="Field collection – your assigned areas only" crumbs={crumbs} actions={<Badge tone="cyan">Mode: Field collection</Badge>} />;

  if (blocked) {
    return (
      <>{header}
        <Card><Empty icon={<Lock size={22} />} title="This customer is outside your assigned areas" hint={`EMI account ${preAcc} belongs to an area that is not assigned to you. Agents can only collect payments for customers in their own areas.`} action={<Button href="/collection">Go to my areas</Button>} /></Card>
      </>
    );
  }
  if (!myAreas.length) {
    return <>{header}<Card><Empty icon={<MapPin size={22} />} title="No areas assigned to you" hint="Ask the administrator to assign collection areas to your account." /></Card></>;
  }

  /* --- payment / receipt --- */
  if (acc) {
    return (
      <div className="mx-auto max-w-2xl">
        {header}
        <button type="button" onClick={() => { setAccId(""); setDone(null); }} className="no-print mb-3 inline-flex items-center gap-1 text-sm text-primary"><ArrowLeft size={16} /> Back to {area?.name || "customers"}</button>
        {done ? (
          <PaymentSuccess payment={done} anotherLabel="Next customer" onAnother={() => { setDone(null); setAccId(""); }} />
        ) : (
          <Card>
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <Avatar name={acc.customer.name} size={44} src={acc.customer.photo} />
                <div>
                  <div className="text-base font-semibold">{acc.customer.name}</div>
                  <a href={`tel:${acc.customer.mobile}`} className="flex items-center gap-1 text-sm text-primary"><Phone size={14} />{phone(acc.customer.mobile)}</a>
                  <div className="text-xs text-slate-500">{acc.customer.address}</div>
                </div>
              </div>
              <Badge>{acc.accStatus}</Badge>
            </div>
            <div className="mb-4 rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <div className="font-medium">{acc.id} · {acc.product.name}</div>
              <div className="text-xs text-slate-500">{acc.instDone}/{acc.n} instalments paid · EMI {money(acc.inst)} · <Link href={`/accounts/${acc.id}`} className="text-primary">View account</Link></div>
            </div>
            <AccountSnapshot a={acc} />
            {acc.outstanding <= 0 ? <div className="mt-4"><Alert tone="success" title="Fully paid">This account has no outstanding balance.</Alert></div> : <div className="mt-5"><PaymentForm key={acc.id} account={acc} large onDone={setDone} /></div>}
          </Card>
        )}
      </div>
    );
  }

  return (
    <>
      {header}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3"><div className="text-xs text-slate-500">My collection today</div><div className="text-lg font-semibold text-emerald-700">{money(sum(myToday, (p) => p.amount))}</div><div className="text-xs text-slate-500">{myToday.length} receipts</div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-3"><div className="text-xs text-slate-500">Today&apos;s collection (all my areas)</div><div className="text-lg font-semibold">{sum(areaCards, (c) => c.pending)} pending</div><div className="text-xs text-slate-500">of {sum(areaCards, (c) => c.dueCount)} customers</div></div>
        <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-3 sm:col-span-1"><div className="text-xs text-slate-500">Overdue accounts</div><div className="text-lg font-semibold text-red-600">{sum(areaCards, (c) => c.overdue)}</div><div className="text-xs text-slate-500">in my areas</div></div>
      </div>

      <Card title={area ? `Customers · ${area.name}` : "Customers · all my areas"} subtitle={`${area ? db.customers.filter((c) => c.areaId === area.id).length : db.customers.filter((c) => myAreas.some((x) => x.id === c.areaId)).length} customers · tap a customer to collect`} bodyClass="pt-2">
          <Tabs value={tab} onChange={(t) => { setTab(t); setPage(0); }} tabs={[
            { key: "due", label: <span className="flex items-center gap-1.5"><CalendarClock size={14} />Today&apos;s collection</span>, count: lists.due.length },
            { key: "overdue", label: <span className="flex items-center gap-1.5"><AlertTriangle size={14} />Overdue</span>, count: lists.overdue.length },
            { key: "all", label: <span className="flex items-center gap-1.5"><Users size={14} />All ongoing</span>, count: lists.all.length },
          ]} />
          {/* one filter bar: search + area (a searchable picker – 5 or 50 areas look the same; "All my areas" lists every area) */}
          <div className="mb-3 grid gap-2 sm:grid-cols-2">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className="input pl-9" placeholder="Search customer, mobile or landmark" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
            </div>
            <SearchSelect hintBelow ariaLabel="Area" searchPlaceholder="Search area name or code…" value={areaId || ALL}
              onChange={(v) => { setAreaId(v === ALL ? "" : v); setTab("due"); setPage(0); }}
              options={[
                { value: ALL, label: `All my areas (${myAreas.length})`, hint: `${sum(areaCards, (c) => c.pending)} of ${sum(areaCards, (c) => c.dueCount)} to visit today` },
                ...areaCards.map((c) => ({
                  value: c.area.id, label: `${c.area.code} · ${c.area.name}`, keywords: c.area.description,
                  hint: `${c.pending} of ${c.dueCount} to visit · ${money(c.toCollect)}${c.overdue ? ` · ${c.overdue} overdue` : ""}`,
                })),
              ]} />
          </div>
          {!shown.length && <Empty title={tab === "due" ? "Nothing to collect in this area today" : tab === "overdue" ? "No overdue customers in this area" : "No ongoing EMI accounts"} />}
          <ul className="space-y-2">
            {pageRows.map((a, i) => {
              const row = todayRows.get(a.id);
              const collected = rank(a) === 4;
              const firstCollected = collected && (i === 0 ? pg === 0 || rank(shown[pg * PER - 1]) !== 4 : rank(pageRows[i - 1]) !== 4);
              return (
                <li key={a.id}>
                  {firstCollected && <div className="mb-2 mt-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-700"><span>Collected today ({collectedCount})</span><span className="h-px flex-1 bg-emerald-100" /></div>}
                  <button type="button" onClick={() => { setAccId(a.id); setDone(null); }}
                    className={cx("flex w-full items-center gap-3 rounded-xl border p-3 text-left hover:border-blue-300 hover:bg-blue-50/30",
                      collected ? "border-slate-100 bg-slate-50/60 opacity-75" : rank(a) === 0 ? "border-red-200 bg-red-50/30" : "border-slate-200")}>
                    <Avatar name={a.customer.name} size={40} src={a.customer.photo} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{a.customer.name}</span>{collected ? <Badge tone="green">Collected today</Badge> : <Badge>{a.accStatus}</Badge>}</div>
                      <div className="truncate text-xs text-slate-500">{!area && <span className="font-semibold text-primary">{a.area.code} · </span>}{phone(a.customer.mobile)} · {a.customer.landmark || a.product.name}</div>
                      <div className="text-xs text-slate-500">{a.id}{a.daysOverdue > 0 && <span className="text-red-600"> · {a.daysOverdue} days overdue</span>}</div>
                      {row && row.overdueAmt > 0 && (
                        <div className="text-xs text-red-600">{row.inst ? <>Today {money(row.inst.balance)} + overdue {money(row.overdueAmt)}</> : "Overdue only"} ({row.missed} missed)</div>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      {collected ? (<>
                        <div className="text-sm font-semibold text-emerald-700">{money(sum(a.payments.filter((p) => p.status === "Completed" && p.at.startsWith(T)), (p) => p.amount))}</div>
                        <div className="text-[11px] text-slate-500">received · bal {money(a.outstanding)}</div>
                      </>) : (<>
                        <div className={cx("text-sm font-semibold", a.overdueAmt > 0 && "text-red-600")}>{money(row ? row.toCollect : a.overdueAmt || a.nextDue?.balance || 0)}</div>
                        <div className="text-[11px] text-slate-500">{row || a.overdueAmt > 0 ? "to collect" : `next due ${a.nextDue ? fmtDate(a.nextDue.due) : "—"}`} · bal {money(a.outstanding)}</div>
                      </>)}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
          {pages > 1 && (
            <div className="mt-3 flex items-center justify-between gap-2 text-xs text-slate-500">
              <span>{pg * PER + 1}–{Math.min(shown.length, (pg + 1) * PER)} of {shown.length}</span>
              <span className="flex items-center gap-1">
                <Button size="sm" variant="secondary" disabled={pg === 0} onClick={() => { setPage(pg - 1); window.scrollTo({ top: 0 }); }}>Prev</Button>
                <span className="px-1">Page {pg + 1} of {pages}</span>
                <Button size="sm" variant="secondary" disabled={pg >= pages - 1} onClick={() => { setPage(pg + 1); window.scrollTo({ top: 0 }); }}>Next</Button>
              </span>
            </div>
          )}
      </Card>
    </>
  );
}
