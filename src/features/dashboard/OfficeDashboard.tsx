"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CalendarClock, ChevronLeft, ChevronRight, FilePlus2, FileSpreadsheet, FileText, Phone, Printer, Receipt, UserPlus, Wallet } from "lucide-react";
import { useViewState } from "@/lib/nav";
import { useDB, useMe } from "@/lib/store";
import { AGE_BUCKETS, accountViews, ageBucket, collectionToday, customerViews, expectedIn, type CollectionRow, overdueAccounts, paymentsIn, type AccountView } from "@/lib/selectors";
import { fmtDate, fmtDT, fmtTime, match, money, nowISO, num, phone, sum, today, WEEKDAYS, weekdayOf } from "@/lib/utils";
import { downloadExcel } from "@/lib/excel";
import { Badge, Button, Card, IconButton, Kpi, PageHeader, SearchInput } from "@/components/ui";
import type { Area } from "@/lib/types";
import { AgentCell, CustomerCell, LinkText } from "@/components/common";

type DueRow = CollectionRow;
type PayRow = ReturnType<typeof paymentsIn>[number];
type OverdueRow = ReturnType<typeof overdueAccounts>[number];

export function OfficeDashboard() {
  const db = useDB();
  const me = useMe()!;
  const T = today();
  const d = useMemo(() => {
    const pays = paymentsIn(db, T, T);
    const officePays = pays.filter((p) => p.mode === "Office");
    const due = collectionToday(db);
    return {
      pays, officePays, mine: officePays.filter((p) => p.collectorId === me.id),
      expected: expectedIn(db, T, T), due,
      live: accountViews(db).filter((a) => a.accStatus === "Active" || a.accStatus === "Overdue"), // running EMI accounts
      overdue: overdueAccounts(db),
      recent: [...customerViews(db)].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 5),
    };
  }, [db, T, me.id]);

  const actions = [
    { href: "/customers/new", label: "Register customer", icon: <UserPlus size={22} />, tone: "bg-blue-50 text-blue-600" },
    { href: "/accounts/new", label: "New EMI account", icon: <FilePlus2 size={22} />, tone: "bg-violet-50 text-violet-600" },
    { href: "/collection", label: "Record office payment", icon: <Wallet size={22} />, tone: "bg-emerald-50 text-emerald-600" },
    { href: "/receipts", label: "Receipts", icon: <Receipt size={22} />, tone: "bg-amber-50 text-amber-600" },
  ];

  return (
    <>
      <PageHeader title={`Good ${new Date().getHours() < 12 ? "morning" : new Date().getHours() < 17 ? "afternoon" : "evening"}, ${me.name.split(" ")[0]}`}
        subtitle="Office operations for today" crumbs={[{ label: "Home" }, { label: "Dashboard" }]}
        actions={<><Button variant="secondary" href="/customers/new" icon={<UserPlus size={16} />}>Register customer</Button><Button href="/collection" icon={<Wallet size={16} />}>Record payment</Button></>} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <Kpi label="Office collection today" value={money(sum(d.officePays, (p) => p.amount))} sub={`${d.officePays.length} receipts`} icon={<Wallet size={20} />} tone="green" />
        <Kpi label="Collected by me today" value={money(sum(d.mine, (p) => p.amount))} sub={`${d.mine.length} receipts`} icon={<Receipt size={20} />} tone="blue" />
        <Kpi label="Expected today (all areas)" value={money(d.expected)} sub={`${d.due.filter((r) => r.inst).length} instalments due${sum(d.due, (r) => r.overdueAmt) ? ` · + ${money(sum(d.due, (r) => r.overdueAmt))} overdue in today's group` : ""}`} icon={<CalendarClock size={20} />} tone="slate" />
        <Kpi label="Active EMI accounts" value={num(d.live.length)} sub={`${money(sum(d.live, (a) => a.outstanding))} outstanding`} icon={<FileText size={20} />} tone="violet" href="/accounts" />
        <Kpi label="Overdue accounts" value={num(d.overdue.length)} sub={money(sum(d.overdue, (a) => a.overdueAmt))} icon={<AlertTriangle size={20} />} tone="red" href="/overdue" />
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {actions.map((a) => (
          <Link key={a.href} href={a.href} className="flex items-center gap-3 surface lift rounded-2xl p-4">
            <span className={`flex h-11 w-11 items-center justify-center rounded-lg ${a.tone}`}>{a.icon}</span>
            <span className="text-sm font-semibold text-slate-800">{a.label}</span>
          </Link>
        ))}
      </div>

      {/* side by side both cards are the same height: each list fills its card (10 rows a page), pager and totals sit at the bottom */}
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <DueTodayCard rows={d.due} />

        <TodayPaymentsCard pays={d.pays} />
      </div>

      <OverdueCard rows={d.overdue} />

      <Card title="Recent customer registrations" className="mt-5" bodyClass="p-0" actions={<LinkText href="/customers">All customers</LinkText>}>
        <ul className="divide-y divide-slate-100">
          {d.recent.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-sm">
              <CustomerCell id={c.id} name={c.name} sub={`${c.area.name} · ${fmtDate(c.createdAt)}`} photo={c.photo} />
              <AgentCell agent={c.agent} />
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

/** Totals strip shown at the bottom of a list card. */
/** 10 rows per page for the dashboard lists; the bar only shows when there is more than one page. */
const PAGE = 10;
export function usePaged<T>(rows: T[], name: string) {
  const [page, setPage] = useViewState(`${name}:page`, 0);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const pg = Math.min(page, pages - 1); // e.g. the last row of the last page was filtered away
  return { rows: rows.slice(pg * PAGE, pg * PAGE + PAGE), pg, pages, total: rows.length, setPage, reset: () => setPage(0) };
}
export function Pager({ p }: { p: ReturnType<typeof usePaged<unknown>> }) {
  if (p.pages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-5 py-2 text-xs text-slate-500">
      <span>Showing {p.pg * PAGE + 1}–{Math.min(p.total, (p.pg + 1) * PAGE)} of {p.total}</span>
      <span className="flex items-center gap-1">
        <Button size="sm" variant="ghost" icon={<ChevronLeft size={14} />} disabled={p.pg === 0} onClick={() => p.setPage(p.pg - 1)}>Prev</Button>
        <span className="px-1">Page {p.pg + 1} of {p.pages}</span>
        <Button size="sm" variant="ghost" disabled={p.pg >= p.pages - 1} onClick={() => p.setPage(p.pg + 1)}>Next <ChevronRight size={14} /></Button>
      </span>
    </div>
  );
}
function CardTotals({ items }: { items: { label: string; value: string; strong?: boolean; tone?: string }[] }) {
  return (
    <div className="mt-auto flex flex-wrap items-center justify-between gap-x-5 gap-y-1 rounded-b-xl border-t border-slate-200 bg-slate-50 px-5 py-3 text-sm">
      {items.map((i) => (
        <div key={i.label} className={i.strong ? "text-slate-900" : "text-slate-500"}>
          {i.label}: <span className={`tabular-nums ${i.strong ? "text-base font-semibold" : "font-medium text-slate-700"} ${i.tone || ""}`}>{i.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Renders a print sheet only while printing, so each card's Print button prints just its own list. */
export function usePrintSheet() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const done = () => setOn(false);
    window.addEventListener("afterprint", done);
    const t = window.setTimeout(() => window.print(), 50); // let the sheet render first
    return () => { window.clearTimeout(t); window.removeEventListener("afterprint", done); };
  }, [on]);
  return [on, () => setOn(true)] as const;
}

/** All / … segmented filter used on the dashboard lists. */
export function Segmented<K extends string>({ value, onChange, options }: { value: K; onChange: (k: K) => void; options: readonly (readonly [K, string])[] }) {
  return (
    <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium">
      {options.map(([k, l]) => (
        <button key={k} type="button" onClick={() => onChange(k)}
          className={`rounded-md px-3 py-1.5 ${value === k ? "bg-white text-primary shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>{l}</button>
      ))}
    </div>
  );
}

/* ---------- Today's collection: today's group (due today + missed earlier on the same weekday), search, filters, totals, print ---------- */
type DueFilter = "" | "pending" | "overdue" | "paid";
/** Shared by the Office dashboard (all areas) and the agent dashboard (`agent`: own areas – area filter, landmark and a call button on each row). */
export function DueTodayCard({ rows, agent, areas }: { rows: DueRow[]; agent?: boolean; areas?: Area[] }) {
  const [q, setQ] = useViewState("due:q", "");
  const [status, setStatus] = useViewState<DueFilter>("due:status", "");
  const [savedArea, setAreaId] = useViewState("due:area", "");
  const areaId = areas?.some((x) => x.id === savedArea) ? savedArea : "";
  const [printing, print] = usePrintSheet();
  const day = WEEKDAYS[weekdayOf(today())];

  const isPaid = (r: DueRow) => r.toCollect === 0;
  const shown = rows
    .filter((r) => {
      const a = r.account;
      return (!areaId || a.customer.areaId === areaId) && match(q, a.customer.name, a.customer.mobile, a.customer.altMobile, a.customer.id, a.id, a.area.name, a.area.code, a.product.name, a.customer.landmark || "")
        && (!status || (status === "paid" ? isPaid(r) : status === "overdue" ? r.overdueAmt > 0 : !isPaid(r)));
    })
    .sort((x, y) => (isPaid(x) ? 1 : 0) - (isPaid(y) ? 1 : 0) || x.account.area.code.localeCompare(y.account.area.code) || x.account.customer.name.localeCompare(y.account.customer.name));
  const todayEmi = sum(shown, (r) => r.inst?.balance || 0);
  const overdue = sum(shown, (r) => r.overdueAmt);
  const toCollect = sum(shown, (r) => r.toCollect);
  const collected = sum(shown, (r) => r.collectedToday);
  const paidCount = shown.filter(isPaid).length; // part-paid rows still count as pending
  const filtered = q || status || areaId;
  const paged = usePaged(shown, "due");
  const instLabel = (r: DueRow) => (r.inst ? `${r.inst.no}/${r.account.n}` : "—");

  return (
    <Card title={`Today's collection · ${day} group`} className="flex flex-col" bodyClass="flex flex-1 flex-col p-0"
      subtitle={`Due today + missed earlier ${day}s · ${rows.filter(isPaid).length} of ${rows.length} paid${filtered ? ` · showing ${shown.length}` : ""}`}
      actions={<>
        <Button size="sm" variant="secondary" icon={<FileSpreadsheet size={14} className="text-emerald-600" />} disabled={!shown.length} onClick={() => downloadExcel(`emi-collection-${today()}.xlsx`, [
          { label: "Account No", value: (r) => r.account.id }, { label: "Customer", value: (r) => r.account.customer.name },
          { label: "Mobile", value: (r) => r.account.customer.mobile }, { label: "Alternate Mobile", value: (r) => r.account.customer.altMobile },
          { label: "Address", value: (r) => r.account.customer.address },
          { label: "Agent", value: (r) => r.account.agent?.name || "" }, { label: "Product", value: (r) => r.account.product.name },
          { label: "Instalment", value: instLabel }, { label: "Today EMI", value: (r) => r.inst?.balance || 0 },
          { label: "Overdue", value: (r) => r.overdueAmt }, { label: "Missed", value: (r) => r.missed },
          { label: "To Collect", value: (r) => r.toCollect }, { label: "Status", value: (r) => (isPaid(r) ? "Paid" : r.overdueAmt > 0 ? "Overdue" : "To collect") },
        ], shown, ["Total", "", "", "", "", "", "", `${shown.length} EMIs`, todayEmi, overdue, "", toCollect, ""], { title: `EMI Collection – ${day} group`, subtitle: fmtDate(today()) })}>Excel</Button>
        <Button size="sm" variant="secondary" icon={<Printer size={14} />} disabled={!shown.length} onClick={print}>Print list</Button>
      </>}>
      <div className="space-y-2 border-b border-slate-100 p-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <SearchInput value={q} onChange={(x) => { setQ(x); paged.reset(); }} placeholder={agent ? "Search name, mobile, account, landmark…" : "Search name, mobile, account, area…"} className="flex-1" />
          {areas && areas.length > 1 && (
            <select value={areaId} onChange={(e) => { setAreaId(e.target.value); paged.reset(); }} aria-label="Area"
              className="input sm:w-56">
              <option value="">All my areas ({areas.length})</option>
              {areas.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}
            </select>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented value={status} onChange={(x) => { setStatus(x); paged.reset(); }} options={[["", "All"], ["pending", "To collect"], ["overdue", "Overdue"], ["paid", "Paid"]] as const} />
          {filtered && <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => { setQ(""); setStatus(""); setAreaId(""); }}>Clear filters</button>}
        </div>
      </div>
      <ul className="flex-1 divide-y divide-slate-100">
        {paged.rows.map((r) => {
          const a = r.account;
          const paid = isPaid(r);
          return (
            <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
              <Link href={`/accounts/view?id=${encodeURIComponent(a.id)}`} className="min-w-0 hover:text-primary">
                <div className="truncate font-medium">{a.customer.name} <span className="font-normal text-slate-500">· {phone(a.customer.mobile)}</span></div>
                <div className="truncate text-xs text-slate-500">{a.id} · {a.area.code} · {agent ? a.customer.landmark || a.area.name : a.agent?.name}</div>
                {r.overdueAmt > 0 && (
                  <div className="text-xs text-red-600">
                    {r.inst ? <>Today {money(r.inst.balance)} + overdue {money(r.overdueAmt)}</> : <>Overdue only · last due {fmtDate(a.overdueRows[a.overdueRows.length - 1].due)}</>} ({r.missed} missed)
                  </div>
                )}
              </Link>
              <div className="flex shrink-0 items-center gap-3">
                <div className="text-right">
                  <div className="font-semibold tabular-nums">{money(paid ? r.collectedToday || r.inst?.amount || 0 : r.toCollect)}</div>
                  <div className="text-[11px] text-slate-500">{paid ? "received" : r.collectedToday > 0 ? <span className="text-amber-600">{money(r.collectedToday)} received · rest due</span> : "to collect"}</div>
                </div>
                {agent && <IconButton title={`Call ${a.customer.name}`} href={`tel:${a.customer.mobile}`}><Phone size={16} /></IconButton>}
                {paid ? <Badge>Paid</Badge> : <Button size="sm" variant="outline" href={`/collection?account=${a.id}`}>Collect</Button>}
              </div>
            </li>
          );
        })}
        {!shown.length && <li className="px-5 py-8 text-center text-sm text-slate-400">{rows.length ? "No accounts match the filters" : `Nothing to collect from the ${day} group today`}</li>}
      </ul>
      <Pager p={paged} />
      <CardTotals items={[
        { label: "Total to collect", value: money(toCollect), strong: true },
        { label: "Today's EMIs", value: money(todayEmi) },
        { label: "Overdue", value: money(overdue), tone: overdue ? "text-red-600" : "" },
        { label: "Received", value: money(collected), tone: "text-emerald-700" },
        { label: "Accounts", value: `${num(paidCount)} paid · ${num(shown.length - paidCount)} pending` },
      ]} />
      {printing && (
        <AgentPrintSheet title={`EMI collection – ${day} group – ${fmtDate(today())}`} rows={shown} rowKey={(r) => r.account.id} account={(r) => r.account}
          filterNote={[areaId && areas?.find((x) => x.id === areaId)?.name, status === "pending" ? "To collect only" : status === "overdue" ? "Overdue only" : status === "paid" ? "Paid only" : "", q && `Search: “${q}”`].filter(Boolean).join(" · ")}
          unit="accounts" amount={(r) => r.toCollect}
          cols={[
            { label: "Inst.", cell: instLabel },
            { label: "Today EMI", right: true, cell: (r) => money(r.inst?.balance || 0), total: (r) => r.inst?.balance || 0 },
            { label: "Overdue", right: true, cell: (r) => (r.overdueAmt ? `${money(r.overdueAmt)} (${r.missed})` : "—"), total: (r) => r.overdueAmt },
            { label: "To collect", right: true, cell: (r) => money(r.toCollect), total: true },
          ]}
          collectedCell={(r) => (isPaid(r) ? "Paid" : "")} />
      )}
    </Card>
  );
}

/* ---------- Overdue accounts: search, age filter, totals, printable list ---------- */
type AgeKey = "" | (typeof AGE_BUCKETS)[number];
function OverdueCard({ rows }: { rows: OverdueRow[] }) {
  const [q, setQ] = useViewState("od:q", "");
  const [age, setAge] = useViewState<AgeKey>("od:age", "");
  const [printing, print] = usePrintSheet();

  const shown = rows
    .filter((a) => match(q, a.customer.name, a.customer.mobile, a.customer.altMobile, a.customer.id, a.id, a.area.name, a.area.code, a.product.name, a.agent?.name || "")
      && (!age || ageBucket(a.daysOverdue) === age))
    .sort((x, y) => y.daysOverdue - x.daysOverdue || y.overdueAmt - x.overdueAmt);
  const emis = sum(shown, (a) => a.overdueRows.length);
  const filtered = q || age;

  return (
    <Card title="Overdue accounts" className="mt-5" bodyClass="p-0"
      subtitle={`${rows.length} accounts · ${money(sum(rows, (a) => a.overdueAmt))} overdue${filtered ? ` · showing ${shown.length}` : ""}`}
      actions={<>
        <LinkText href="/overdue">Overdue details</LinkText>
        <Button size="sm" variant="secondary" icon={<FileSpreadsheet size={14} className="text-emerald-600" />} disabled={!shown.length} onClick={() => downloadExcel(`emi-overdue-${today()}.xlsx`, [
          { label: "Account No", value: (a) => a.id }, { label: "Customer", value: (a) => a.customer.name },
          { label: "Mobile", value: (a) => a.customer.mobile }, { label: "Alternate Mobile", value: (a) => a.customer.altMobile },
          { label: "Address", value: (a) => a.customer.address },
          { label: "Agent", value: (a) => a.agent?.name || "" }, { label: "Product", value: (a) => a.product.name },
          { label: "EMI Amount", value: (a) => a.inst }, { label: "Overdue EMIs", value: (a) => a.overdueRows.length }, { label: "Overdue Since", value: (a) => a.overdueRows[0].due },
          { label: "Days Overdue", value: (a) => a.daysOverdue }, { label: "Overdue Age", value: (a) => ageBucket(a.daysOverdue) },
          { label: "Overdue Amount", value: (a) => a.overdueAmt }, { label: "Total Outstanding", value: (a) => a.outstanding },
        ], shown, ["Total", "", "", "", "", "", "", "", emis, "", "", "", sum(shown, (a) => a.overdueAmt), sum(shown, (a) => a.outstanding)], { title: "Overdue EMI Accounts", subtitle: `As of ${fmtDate(today())}` })}>Excel</Button>
        <Button size="sm" variant="secondary" icon={<Printer size={14} />} disabled={!shown.length} onClick={print}>Print list</Button>
      </>}>
      <div className="flex flex-col gap-2 border-b border-slate-100 p-3 lg:flex-row lg:items-center">
        <SearchInput value={q} onChange={setQ} placeholder="Search name, mobile, account, area, agent…" className="lg:flex-1" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Segmented value={age} onChange={setAge} options={[["", "All"], ...AGE_BUCKETS.map((b) => [b, b] as const)] as const} />
          {filtered && <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => { setQ(""); setAge(""); }}>Clear filters</button>}
        </div>
      </div>
      <ul className="thin-scroll max-h-[420px] divide-y divide-slate-100 overflow-y-auto">
        {shown.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
            <Link href={`/accounts/view?id=${encodeURIComponent(a.id)}`} className="min-w-0 hover:text-primary">
              <div className="truncate font-medium">{a.customer.name} <span className="font-normal text-slate-500">· {phone(a.customer.mobile)}</span></div>
              <div className="text-xs text-slate-500">{a.id} · {a.area.code} · {a.agent?.name} · {a.overdueRows.length} EMI{a.overdueRows.length > 1 ? "s" : ""} since {fmtDate(a.overdueRows[0].due)}</div>
            </Link>
            <div className="flex shrink-0 items-center gap-3">
              <Badge tone={a.daysOverdue > 30 ? "red" : "amber"} dot={false}>{a.daysOverdue} days</Badge>
              <div className="w-24 text-right font-semibold tabular-nums text-red-700">{money(a.overdueAmt)}</div>
              <Button size="sm" variant="outline" href={`/collection?account=${a.id}`}>Collect</Button>
            </div>
          </li>
        ))}
        {!shown.length && <li className="px-5 py-8 text-center text-sm text-slate-400">{rows.length ? "No overdue accounts match the filters" : "No overdue accounts"}</li>}
      </ul>
      <CardTotals items={[
        { label: "Total overdue amount", value: money(sum(shown, (a) => a.overdueAmt)), strong: true, tone: "text-red-700" },
        { label: "Overdue accounts", value: num(shown.length) },
        { label: "Overdue EMIs", value: num(emis) },
      ]} />
      {printing && (
        <AgentPrintSheet title={`Overdue EMI accounts – as of ${fmtDate(today())}`} rows={shown} rowKey={(a) => a.id} account={(a) => a}
          filterNote={[age && `Overdue ${age}`, q && `Search: “${q}”`].filter(Boolean).join(" · ")}
          unit="accounts" amount={(a) => a.overdueAmt}
          cols={[
            { label: "Overdue EMIs", cell: (a) => `${a.overdueRows.length} × ${money(a.inst)}` },
            { label: "Since", cell: (a) => fmtDate(a.overdueRows[0].due) },
            { label: "Days", right: true, cell: (a) => String(a.daysOverdue) },
            { label: "Overdue amount", right: true, cell: (a) => money(a.overdueAmt), total: true },
          ]} />
      )}
    </Card>
  );
}

interface PrintCol<T> { label: string; cell: (r: T) => string; right?: boolean; total?: boolean | ((r: T) => number) }
/** Printable list – one page per collection agent (to hand out), with blank columns to write in the collection by hand.
    Rendered straight under <body> so that, when printing, everything else can be removed from the page. */
export function AgentPrintSheet<T>({ title, rows, rowKey, account, cols, amount, unit, filterNote, collectedCell }: {
  title: string; rows: T[]; rowKey: (r: T) => string; account: (r: T) => AccountView; cols: PrintCol<T>[];
  amount: (r: T) => number; unit: string; filterNote: string; collectedCell?: (r: T) => string;
}) {
  const db = useDB();
  const me = useMe()!;
  const groups = new Map<string, T[]>();
  rows.forEach((r) => { const k = account(r).agent?.name || "—"; groups.set(k, [...(groups.get(k) || []), r]); });
  const list = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const th = "border border-slate-400 px-1.5 py-1 text-left font-semibold";
  const td = "border border-slate-400 px-1.5 py-1 align-top";
  const tdn = `${td} whitespace-nowrap`; // never wrap: mobile numbers, account numbers, amounts
  const fixed = 5; // #, account, customer, mobile, area
  const firstTotal = cols.findIndex((c) => c.total);
  const head = (
    <div className="mb-3 flex items-end justify-between border-b-2 border-slate-800 pb-2">
      <div><div className="text-lg font-bold">{db.settings.company.name}</div><div className="text-sm font-semibold">{title}</div>{filterNote && <div className="text-xs">{filterNote}</div>}</div>
      <div className="text-right text-xs">Printed {fmtDT(nowISO())}<br />by {me.name}</div>
    </div>
  );
  return createPortal(
    <div className="print-portal print-area hidden text-[11px] text-black print:block">
      {list.map(([agent, items], gi) => (
        <section key={agent} style={gi < list.length - 1 ? { breakAfter: "page" } : undefined}>
          {head}
          <div className="mb-1 text-sm font-semibold">Collection agent: {agent} <span className="font-normal">({items.length} {unit})</span></div>
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-slate-100">
                <th className={th}>#</th><th className={th}>Account no.</th><th className={th}>Customer</th><th className={th}>Mobile</th><th className={th}>Area</th>
                {cols.map((c) => <th key={c.label} className={`${th} ${c.right ? "text-right" : ""}`}>{c.label}</th>)}
                <th className={th} style={{ width: "12%" }}>Amount collected</th><th className={th} style={{ width: "14%" }}>Remarks / signature</th>
              </tr>
            </thead>
            <tbody>
              {items.map((r, i) => {
                const a = account(r);
                return (
                  <tr key={rowKey(r)}>
                    <td className={td}>{i + 1}</td><td className={tdn}>{a.id}</td>
                    <td className={td}>{a.customer.name}<div className="text-[10px]">{a.customer.doorNo}, {a.customer.street}, {a.customer.town}</div></td>
                    <td className={tdn}>{phone(a.customer.mobile)}</td><td className={td}>{a.area.name}</td>
                    {cols.map((c) => <td key={c.label} className={`${tdn} ${c.right ? "text-right tabular-nums" : ""}`}>{c.cell(r)}</td>)}
                    <td className={tdn}>{collectedCell?.(r)}</td><td className={td} />
                  </tr>
                );
              })}
              <tr className="font-semibold">
                <td className={td} colSpan={fixed + Math.max(0, firstTotal)}>Total – {agent}</td>
                {cols.slice(Math.max(0, firstTotal)).map((c) => <td key={c.label} className={`${tdn} text-right`}>{c.total ? money(sum(items, typeof c.total === "function" ? c.total : amount)) : ""}</td>)}
                <td className={td} /><td className={td} />
              </tr>
            </tbody>
          </table>
        </section>
      ))}
      <div className="mt-4 border-t-2 border-slate-800 pt-2 text-sm font-semibold">Grand total – {rows.length} {unit} · {money(sum(rows, amount))}</div>
    </div>,
    document.body,
  );
}

/* ---------- Today's payments: search, totals; each row opens its receipt ---------- */
function TodayPaymentsCard({ pays }: { pays: PayRow[] }) {
  const [q, setQ] = useViewState("pay:q", "");
  const shown = pays.filter((p) => match(q, p.customer.name, p.customer.mobile, p.customer.id, p.receiptNo, p.accountId, p.collector?.name, p.method, p.mode, p.reference, p.area.name, p.area.code));
  const amt = (list: PayRow[]) => money(sum(list, (p) => p.amount));
  const paged = usePaged(shown, "pay"); // every payment of the day is reachable, newest first
  return (
    <Card title="Today's payments" subtitle={`Office and field · ${q ? `${shown.length} of ${pays.length}` : pays.length} payment${pays.length === 1 ? "" : "s"}`} className="flex flex-col" bodyClass="flex flex-1 flex-col p-0"
      actions={<LinkText href="/receipts">Receipt history</LinkText>}>
      <div className="border-b border-slate-100 p-3">
        <SearchInput value={q} onChange={(x) => { setQ(x); paged.reset(); }} placeholder="Search name, mobile, receipt no., account, collector…" />
      </div>
      <ul className="flex-1 divide-y divide-slate-100">
        {paged.rows.map((p) => (
          <li key={p.id}>
            <Link href={`/receipts/view?id=${encodeURIComponent(p.id)}`} title="View payment details" className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm hover:bg-slate-50">
              <div className="min-w-0">
                <div className="truncate font-medium">{p.customer.name} <span className="font-normal text-slate-500">· {phone(p.customer.mobile)}</span></div>
                <div className="text-xs text-slate-500"><span className="font-medium text-primary">{p.receiptNo}</span> · {p.accountId} · {fmtTime(p.at)} · {p.method} · {p.collector?.name}</div>
              </div>
              <div className="shrink-0 text-right"><div className="font-semibold tabular-nums">{money(p.amount)}</div><Badge>{p.mode}</Badge></div>
            </Link>
          </li>
        ))}
        {!shown.length && <li className="px-5 py-8 text-center text-sm text-slate-400">{pays.length ? "No payments match the search" : "No payments yet today"}</li>}
      </ul>
      <Pager p={paged} />
      <CardTotals items={[
        { label: "Today's actual collection", value: amt(shown), strong: true },
        { label: "Office", value: amt(shown.filter((p) => p.mode === "Office")) },
        { label: "Field", value: amt(shown.filter((p) => p.mode === "Field")) },
      ]} />
    </Card>
  );
}
