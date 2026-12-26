"use client";
import Link from "next/link";
import { useMemo } from "react";
import {
  AlertTriangle, CalendarClock, FilePlus2, FileText, Gauge, IndianRupee, MapPin, TrendingUp, UserCheck, Users, Wallet,
} from "lucide-react";
import { fixLink, useViewState } from "@/lib/nav";
import { useDB } from "@/lib/store";
import { AGE_BUCKETS, accountViews, ageBucket, agentStats, areaStats, collectedIn, customerViews, expectedIn, isPendingApproval, overdueAccounts, paymentViews, paymentsIn, userName } from "@/lib/selectors";
import { addDays, eachDay, fmtDate, fmtDT, fmtShort, match, money, moneyShort, num, pct, sum, today } from "@/lib/utils";
import { Badge, Card, Kpi, PageHeader, Progress, SearchInput } from "@/components/ui";
import { Pager, usePaged } from "./OfficeDashboard";
import { AgentCell, CustomerCell, DateFilter, LinkText, useDateRange } from "@/components/common";
import { BarsChart, Donut, EXPECTED_COLOR, HBarsChart, SERIES } from "@/components/charts";

export function AdminDashboard() {
  const db = useDB();
  const dr = useDateRange("today");
  const { from, to, label } = dr.range;
  const T = today();

  const d = useMemo(() => {
    const accs = accountViews(db);
    const live = accs.filter((a) => a.accStatus === "Active" || a.accStatus === "Overdue");
    const expected = expectedIn(db, from, to);
    const pays = paymentsIn(db, from, to);
    const collected = sum(pays, (p) => p.amount);
    const overdue = overdueAccounts(db);
    // chart window: at least the last 14 days
    const cFrom = from === to ? addDays(to, -13) : from;
    const days = eachDay(cFrom, to).map((day) => ({ day: fmtShort(day), Expected: expectedIn(db, day, day), Collected: collectedIn(db, day, day) }));
    const areaRows = db.areas.filter((a) => a.status === "Active").map((a) => areaStats(db, a.id, from, to));
    const agentRows = db.agents.filter((a) => a.status === "Active").map((a) => agentStats(db, a.id, from, to));
    const buckets = AGE_BUCKETS.map((b) => {
      const list = overdue.filter((a) => ageBucket(a.daysOverdue) === b);
      return { bucket: b, count: list.length, amount: sum(list, (a) => a.overdueAmt) };
    });
    const methods = (["Cash", "UPI", "Bank Transfer", "Other"] as const).map((m, i) => ({ name: m, value: sum(pays.filter((p) => p.method === m), (p) => p.amount), color: SERIES[i] })).filter((x) => x.value > 0);
    const upcoming = accs.filter((a) => a.status !== "Cancelled").flatMap((a) => a.rows.filter((r) => r.balance > 0 && r.due > T && r.due <= addDays(T, 7)).map((r) => ({ a, r })))
      .sort((x, y) => (x.r.due < y.r.due ? -1 : 1));
    return {
      customers: db.customers.length, live: live.length,
      newInRange: db.accounts.filter((a) => a.createdAt.slice(0, 10) >= from && a.createdAt.slice(0, 10) <= to).length,
      expected, collected, pays, outstanding: sum(accs, (a) => a.outstanding), overdue, overdueAmt: sum(overdue, (a) => a.overdueAmt),
      areas: db.areas.length, activeAreas: db.areas.filter((a) => a.status === "Active").length,
      agents: db.agents.filter((a) => a.status === "Active").length,
      days, areaRows, agentRows, buckets, methods, upcoming,
      office: sum(pays.filter((p) => p.mode === "Office"), (p) => p.amount), field: sum(pays.filter((p) => p.mode === "Field"), (p) => p.amount),
    };
  }, [db, from, to, T]);

  const recentCustomers = useMemo(() => [...customerViews(db)].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 6), [db]);
  const allPays = useMemo(() => paymentViews(db), [db]); // newest first
  const eff = pct(d.collected, d.expected);

  return (
    <>
      <PageHeader title="Admin Dashboard" subtitle="Business overview" crumbs={[{ label: "Home" }, { label: "Dashboard" }]} />

      {/* live figures – the date filter does not change these */}
      <SectionHead first title="Business at a glance" hint="Current totals · not affected by the date filter" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Total customers" value={num(d.customers)} sub="Registered across all areas" icon={<Users size={20} />} href="/customers" />
        <Kpi label="Active EMI accounts" value={num(d.live)} sub={`${db.accounts.length} accounts in total`} icon={<FileText size={20} />} tone="violet" href="/accounts" />
        <Kpi label="Total outstanding" value={moneyShort(d.outstanding)} sub={money(d.outstanding)} icon={<IndianRupee size={20} />} tone="amber" />
        <Kpi label="Overdue accounts" value={num(d.overdue.length)} sub={`${money(d.overdueAmt)} overdue`} icon={<AlertTriangle size={20} />} tone="red" href="/overdue" alert={d.overdue.length > 0} />
        <Kpi label="Registered areas" value={num(d.areas)} sub={`${d.activeAreas} active`} icon={<MapPin size={20} />} tone="blue" href="/areas" />
        <Kpi label="Active collection agents" value={num(d.agents)} sub="Field staff" icon={<UserCheck size={20} />} tone="cyan" href="/agents" />
      </div>

      {/* everything in this panel follows the date filter in its header */}
      <section className="mt-6 rounded-2xl border border-blue-100 bg-blue-50/40 p-3 sm:p-4">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Collection performance · {label}</h2>
            <p className="text-xs text-slate-500">Every figure in this panel follows the selected period</p>
          </div>
          <DateFilter state={dr} />
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="New EMI accounts" value={num(d.newInRange)} sub={`Created · ${label.toLowerCase()}`} icon={<FilePlus2 size={20} />} tone="cyan" href="/accounts" />
          <Kpi label="Expected collection" value={money(d.expected)} sub="Instalments falling due" icon={<CalendarClock size={20} />} tone="slate" />
          <Kpi label="Actual collection" value={money(d.collected)} sub={<>{d.pays.length} receipts · {eff}% of expected{d.pays.some(isPendingApproval) && <span className="block font-semibold text-amber-700">{money(d.pays.filter(isPendingApproval).reduce((t, p) => t + p.amount, 0))} awaiting approval</span>}</>} icon={<Wallet size={20} />} tone="green" href="/receipts" />
          <Kpi label="Collection efficiency" value={`${eff}%`} sub="Collected vs expected" icon={<Gauge size={20} />} tone={eff >= 80 ? "green" : eff >= 50 ? "amber" : "red"} />
        </div>

      <div className="mt-4 grid gap-5 xl:grid-cols-3">
        <Card title="Collection overview" subtitle={label} className="xl:col-span-1">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-slate-50 p-3"><div className="text-xs text-slate-500">Expected</div><div className="mt-1 font-semibold">{money(d.expected)}</div></div>
            <div className="rounded-lg bg-emerald-50 p-3"><div className="text-xs text-emerald-700">Collected</div><div className="mt-1 font-semibold text-emerald-800">{money(d.collected)}</div></div>
            <div className="rounded-lg bg-amber-50 p-3"><div className="text-xs text-amber-700">Pending</div><div className="mt-1 font-semibold text-amber-800">{money(Math.max(0, d.expected - d.collected))}</div></div>
          </div>
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs text-slate-500"><span>Collection efficiency</span><span className="font-semibold text-slate-800">{eff}%</span></div>
            <Progress value={eff} />
            <p className="mt-1 text-[11px] text-slate-400">Collections can exceed expected when overdue arrears are recovered.</p>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg border border-slate-100 p-3"><Badge>Office</Badge><div className="mt-1.5 font-semibold">{money(d.office)}</div></div>
            <div className="rounded-lg border border-slate-100 p-3"><Badge>Field</Badge><div className="mt-1.5 font-semibold">{money(d.field)}</div></div>
          </div>
          <div className="mt-4 border-t border-slate-100 pt-4">
            <div className="mb-2 text-xs font-medium text-slate-500">By payment method</div>
            {d.methods.length ? <Donut data={d.methods} height={130} centerLabel="collected" /> : <div className="py-6 text-center text-sm text-slate-400">No collections in this period yet</div>}
          </div>
        </Card>

        <Card title="Daily collection performance" subtitle={`Expected vs collected · ${d.days.length} days`} className="xl:col-span-2">
          <BarsChart data={d.days} xKey="day" series={[{ key: "Expected", name: "Expected", color: EXPECTED_COLOR }, { key: "Collected", name: "Collected", color: SERIES[0] }]} height={330} />
        </Card>
      </div>

      <div className="mt-4 grid gap-5 xl:grid-cols-2">
        <Card title="Area-wise collection performance" subtitle={label} actions={<LinkText href="/reports?type=area">Full report</LinkText>}>
          <HBarsChart data={d.areaRows.map((r) => ({ area: r.area.name.replace(/^Area /, ""), Expected: r.expected, Collected: r.collected }))} yKey="area"
            series={[{ key: "Expected", name: "Expected", color: EXPECTED_COLOR }, { key: "Collected", name: "Collected", color: SERIES[0] }]} />
        </Card>
        <Card title="Agent-wise collection performance" subtitle={label} actions={<LinkText href="/reports?type=agent">Full report</LinkText>} bodyClass="p-0">
          <div className="thin-scroll overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr className="border-b border-slate-100 bg-slate-50 text-left text-xs uppercase text-slate-500">
                <th className="px-4 py-2.5">Agent</th><th className="px-4 py-2.5">Areas</th><th className="px-4 py-2.5 text-right">Target</th><th className="px-4 py-2.5 text-right">Collected</th><th className="w-40 px-4 py-2.5">Performance</th>
              </tr></thead>
              <tbody>
                {d.agentRows.map((r) => (
                  <tr key={r.agent.id} className="border-b border-slate-50 last:border-0">
                    <td className="px-4 py-3"><Link href={`/agents/view?id=${encodeURIComponent(r.agent.id)}`} className="hover:text-primary"><AgentCell agent={r.agent} /></Link></td>
                    <td className="px-4 py-3 text-xs text-slate-600">{r.areas.map((a) => a.code).join(", ") || <Badge tone="slate">No areas</Badge>}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{money(r.target)}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">{money(r.collected)}</td>
                    <td className="px-4 py-3"><div className="flex items-center gap-2"><Progress value={r.efficiency} /><span className="w-10 text-right text-xs font-medium">{r.target ? r.efficiency + "%" : "—"}</span></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      </section>

      <SectionHead title="Follow-up & recent activity" hint="Live · not affected by the date filter" />
      <div className="grid gap-5 xl:grid-cols-3">
        <Card title="Overdue accounts summary" subtitle={`${d.overdue.length} accounts · ${money(d.overdueAmt)}`} actions={<LinkText href="/overdue">View all</LinkText>}>
          <div className="grid grid-cols-2 gap-2">
            {d.buckets.map((b, i) => (
              <Link key={b.bucket} href={`/overdue?age=${encodeURIComponent(b.bucket)}`} className={`rounded-lg border p-3 hover:shadow-sm ${["border-amber-200 bg-amber-50/50", "border-orange-200 bg-orange-50/50", "border-red-200 bg-red-50/50", "border-red-300 bg-red-100/50"][i]}`}>
                <div className="text-xs text-slate-600">{b.bucket}</div>
                <div className="mt-1 text-lg font-semibold text-slate-900">{b.count}</div>
                <div className="text-xs text-slate-600">{money(b.amount)}</div>
              </Link>
            ))}
          </div>
          <ul className="mt-4 divide-y divide-slate-100">
            {[...d.overdue].sort((a, b) => b.daysOverdue - a.daysOverdue).slice(0, 4).map((a) => (
              <li key={a.id} className="flex items-center justify-between py-2 text-sm">
                <Link href={`/accounts/view?id=${encodeURIComponent(a.id)}`} className="hover:text-primary"><div className="font-medium">{a.customer.name}</div><div className="text-xs text-slate-500">{a.area.code} · {a.agent?.name}</div></Link>
                <div className="text-right"><div className="font-semibold text-red-600">{money(a.overdueAmt)}</div><div className="text-xs text-slate-500">{a.daysOverdue} days</div></div>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Upcoming EMI collections" subtitle="Next 7 days" actions={<LinkText href="/accounts">EMI accounts</LinkText>} bodyClass="p-0">
          <ul className="thin-scroll max-h-[420px] divide-y divide-slate-100 overflow-y-auto">
            {d.upcoming.slice(0, 12).map(({ a, r }) => (
              <li key={a.id + r.no} className="flex items-center justify-between px-5 py-2.5 text-sm">
                <Link href={`/accounts/view?id=${encodeURIComponent(a.id)}`} className="min-w-0 hover:text-primary">
                  <div className="truncate font-medium">{a.customer.name}</div>
                  <div className="text-xs text-slate-500">{a.area.code} · Inst {r.no}/{a.n} · {a.agent?.name}</div>
                </Link>
                <div className="shrink-0 text-right"><div className="font-semibold">{money(r.balance)}</div><div className="text-xs text-slate-500">{fmtShort(r.due)}</div></div>
              </li>
            ))}
            {!d.upcoming.length && <li className="px-5 py-8 text-center text-sm text-slate-400">No instalments due in the next 7 days</li>}
          </ul>
        </Card>

        <Card title="Recent customer registrations" actions={<LinkText href="/customers">All customers</LinkText>} bodyClass="p-0">
          <ul className="divide-y divide-slate-100">
            {recentCustomers.map((c) => (
              <li key={c.id} className="flex items-center justify-between px-5 py-2.5">
                <CustomerCell id={c.id} name={c.name} sub={`${c.area.name} · ${fmtDate(c.createdAt)}`} photo={c.photo} />
                <AgentCell agent={c.agent} />
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-5">
        <RecentPaymentsCard pays={allPays} />
        <Card title="Recent activities" actions={<LinkText href="/activity">Activity history</LinkText>} className="xl:col-span-2" bodyClass="p-0">
          <ul className="divide-y divide-slate-100">
            {db.activities.slice(0, 8).map((a) => (
              <li key={a.id} className="flex gap-3 px-5 py-2.5 text-sm">
                <TrendingUp size={16} className="mt-0.5 shrink-0 text-slate-400" />
                <div className="min-w-0">
                  <div className="text-slate-800"><b className="font-medium">{userName(db, a.userId)}</b> · {a.action}</div>
                  <div className="truncate text-xs text-slate-500">{a.link ? <Link className="hover:text-primary" href={fixLink(a.link)}>{a.record}</Link> : a.record} · {fmtDT(a.at)}</div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

function SectionHead({ title, hint, first }: { title: string; hint: string; first?: boolean }) {
  return (
    <div className={`mb-3 flex flex-wrap items-baseline gap-x-2 ${first ? "" : "mt-6"}`}>
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      <span className="text-xs text-slate-500">{hint}</span>
    </div>
  );
}

/* ---------- Recent payment transactions: newest first, search across every payment, 10 a page ---------- */
function RecentPaymentsCard({ pays }: { pays: ReturnType<typeof paymentViews> }) {
  const [q, setQ] = useViewState("pays:q", "");
  const shown = q.trim()
    ? pays.filter((p) => match(q, p.receiptNo, p.customer.name, p.customer.mobile, p.accountId, p.area.name, p.area.code, p.collector?.name || "", p.method, p.mode, p.reference || ""))
    : pays;
  const paged = usePaged(shown, "pays");
  return (
    <Card title="Recent payment transactions" subtitle={q.trim() ? `${shown.length} matching payments` : "Newest first"} actions={<LinkText href="/receipts">All receipts</LinkText>}
      className="flex flex-col xl:col-span-3" bodyClass="flex flex-1 flex-col p-0">
      <div className="border-b border-slate-100 p-3">
        <SearchInput value={q} onChange={(x) => { setQ(x); paged.reset(); }} placeholder="Search receipt, customer, mobile, account, area or collector…" />
      </div>
      <div className="thin-scroll flex-1 overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead><tr className="border-b border-slate-100 bg-slate-50 text-left text-xs uppercase text-slate-500">
            <th className="px-4 py-2.5">Receipt</th><th className="px-4 py-2.5">Customer</th><th className="px-4 py-2.5">Collected by</th><th className="px-4 py-2.5">Mode</th><th className="px-4 py-2.5 text-right">Amount</th>
          </tr></thead>
          <tbody>
            {paged.rows.map((p) => (
              <tr key={p.id} className="border-b border-slate-50 last:border-0">
                <td className="px-4 py-2.5"><LinkText href={`/receipts/view?id=${encodeURIComponent(p.id)}`}>{p.receiptNo}</LinkText><div className="text-xs text-slate-500">{fmtDT(p.at)}</div></td>
                <td className="px-4 py-2.5"><div className="font-medium">{p.customer.name}</div><div className="text-xs text-slate-500">{p.accountId} · {p.area.code}</div></td>
                <td className="px-4 py-2.5">{p.collector?.name}</td>
                <td className="px-4 py-2.5"><Badge>{p.mode}</Badge> <span className="text-xs text-slate-500">{p.method}</span></td>
                <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{p.status === "Reversed" ? <s className="text-red-500">{money(p.amount)}</s> : money(p.amount)}</td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-400">{pays.length ? `No payments match “${q}”` : "No payments recorded yet"}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pager p={paged} />
    </Card>
  );
}
