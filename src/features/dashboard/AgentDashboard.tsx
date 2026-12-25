"use client";
import Link from "next/link";
import { useMemo } from "react";
import { AlertTriangle, CalendarClock, ChevronRight, MapPin, Receipt, Users, Wallet } from "lucide-react";
import { useViewState } from "@/lib/nav";
import type { AreaStats } from "@/lib/selectors";
import { DueTodayCard, Pager, usePaged } from "./OfficeDashboard";
import { useDB, useMe } from "@/lib/store";
import { agentStats, areaStats, collectedIn, expectedIn, paymentsIn, collectionToday } from "@/lib/selectors";
import { addDays, eachDay, fmtShort, fmtTime, fmtDate, match, money, num, pct, sum, today } from "@/lib/utils";
import { Alert, Button, Card, Kpi, PageHeader, Progress, SearchInput } from "@/components/ui";
import { LinkText } from "@/components/common";
import { BarsChart, EXPECTED_COLOR, SERIES } from "@/components/charts";

export function AgentDashboard() {
  const db = useDB();
  const me = useMe()!;
  const T = today();
  const agentId = me.agentId!;

  const d = useMemo(() => {
    const st = agentStats(db, agentId, T, T);
    const ids = new Set(st.areas.map((a) => a.id));
    // today's group: due today + missed earlier on the same weekday
    const due = collectionToday(db).filter((x) => ids.has(x.account.customer.areaId));
    const myPays = paymentsIn(db, addDays(T, -30), T, { collectorId: me.id });
    const history = eachDay(addDays(T, -6), T).map((day) => ({
      day: fmtShort(day), Target: expectedIn(db, day, day, { areaIds: ids }), Collected: collectedIn(db, day, day, { collectorId: me.id }),
    }));
    const areaRows: AreaToday[] = st.areas.map((a) => {
      const rows = due.filter((x) => x.account.customer.areaId === a.id);
      return { stats: areaStats(db, a.id, T, T), toCollect: sum(rows, (x) => x.toCollect), pending: rows.filter((x) => x.toCollect > 0).length, accounts: rows.length };
    });
    return { st, due, myPays, history, areaRows };
  }, [db, agentId, T, me.id]);

  const pendingDue = d.due.filter((x) => x.toCollect > 0);
  const groupOverdue = sum(d.due, (x) => x.overdueAmt);
  const st = d.st;

  return (
    <>
      <PageHeader title={`Hello, ${me.name.split(" ")[0]}`} subtitle={`Your collections for ${fmtDate(T)}`} crumbs={[{ label: "Home" }, { label: "My Dashboard" }]}
        actions={<Button href="/collection" icon={<Wallet size={16} />} size="lg" className="w-full sm:w-auto">Collect payment</Button>} />

      {st.areas.length === 0 && <div className="mb-4"><Alert tone="warning" title="No areas assigned">You currently have no assigned areas. Please contact the administrator. Your past collection history remains available under My Collections.</Alert></div>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Assigned areas" value={num(st.areas.length)} sub={`${d.areaRows.filter((r) => r.pending > 0).length} with collections pending today`} icon={<MapPin size={20} />} href="/areas" />
        <Kpi label="Assigned customers" value={num(st.customers)} sub={`${st.activeAccounts} active EMI accounts`} icon={<Users size={20} />} tone="violet" href="/customers" />
        <Kpi label="Today's expected" value={money(st.target)} sub={`${st.dueCount} instalments due${groupOverdue ? ` · + ${money(groupOverdue)} overdue in today's group` : ""}`} icon={<CalendarClock size={20} />} tone="slate" />
        <Kpi label="Collected today" value={money(st.collected)} sub={`${st.receipts} receipts · ${st.efficiency}%`} icon={<Wallet size={20} />} tone="green" href="/my-collections" />
        <Kpi label="Pending collections" value={num(pendingDue.length)} sub={money(sum(pendingDue, (x) => x.toCollect))} icon={<Receipt size={20} />} tone="amber" />
        <Kpi label="Overdue accounts" value={num(st.overdueAccounts)} sub={money(st.overdueAmt)} icon={<AlertTriangle size={20} />} tone="red" href="/overdue" alert={st.overdueAccounts > 0} />
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-1.5 flex justify-between text-sm"><span className="text-slate-600">Today&apos;s target progress</span><span className="font-semibold">{money(st.collected)} / {money(st.target)}</span></div>
        <Progress value={pct(st.collected, st.target)} />
        <div className="mt-1.5 text-xs text-slate-500">Remaining target: <b className="text-slate-700">{money(st.remaining)}</b></div>
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-5">
        <div className="xl:col-span-3"><DueTodayCard rows={d.due} agent areas={st.areas} /></div>

        <div className="space-y-5 xl:col-span-2">
          <MyAreasCard rows={d.areaRows} />
          <Card title="My collection history" subtitle="Last 7 days · target vs collected by me" actions={<LinkText href="/my-collections">Details</LinkText>}>
            <BarsChart data={d.history} xKey="day" height={220} series={[{ key: "Target", name: "Target", color: EXPECTED_COLOR }, { key: "Collected", name: "Collected", color: SERIES[0] }]} />
          </Card>
          <Card title="My recent payments" bodyClass="p-0" actions={<LinkText href="/receipts">All receipts</LinkText>}>
            <ul className="divide-y divide-slate-100">
              {d.myPays.slice(0, 6).map((p) => (
                <li key={p.id} className="flex items-center justify-between px-5 py-2.5 text-sm">
                  <div><div className="font-medium">{p.customer.name}</div><div className="text-xs text-slate-500"><LinkText href={`/receipts/${p.id}`}>{p.receiptNo}</LinkText> · {fmtShort(p.at)} {fmtTime(p.at)}</div></div>
                  <div className="text-right"><div className="font-semibold">{money(p.amount)}</div><div className="text-xs text-slate-500">{p.method}</div></div>
                </li>
              ))}
              {!d.myPays.length && <li className="px-5 py-6 text-center text-sm text-slate-400">No collections in the last 30 days</li>}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}

/* ---------- My areas: one compact line per area, busiest first – stays short however many areas the agent has ---------- */
type AreaToday = { stats: AreaStats; toCollect: number; pending: number; accounts: number };
function MyAreasCard({ rows }: { rows: AreaToday[] }) {
  const [q, setQ] = useViewState("areas:q", "");
  const shown = rows
    .filter((r) => match(q, r.stats.area.name, r.stats.area.code, r.stats.area.description))
    .sort((x, y) => y.toCollect - x.toCollect || x.stats.area.code.localeCompare(y.stats.area.code));
  const paged = usePaged(shown, "areas");
  if (!rows.length) return null;
  return (
    <Card title="My areas today" subtitle={`${rows.length} assigned area${rows.length === 1 ? "" : "s"} · most to collect first`} bodyClass="p-0" actions={<LinkText href="/areas">All areas</LinkText>}>
      {rows.length > 5 && <div className="border-b border-slate-100 p-3"><SearchInput value={q} onChange={(x) => { setQ(x); paged.reset(); }} placeholder="Search area name or code…" /></div>}
      <ul className="divide-y divide-slate-100">
        {paged.rows.map((r) => {
          const a = r.stats.area;
          return (
            <li key={a.id}>
              <Link href={`/collection?area=${a.id}`} className="group flex items-center gap-3 px-5 py-2.5 text-sm hover:bg-slate-50">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-slate-900"><span className="text-xs font-semibold text-primary">{a.code}</span> · {a.name}</div>
                  <div className="text-xs text-slate-500">
                    {r.stats.customers} customers{r.accounts ? <> · {r.pending} of {r.accounts} to visit today</> : " · none due today"}
                    {r.stats.overdueAccounts > 0 && <span className="text-red-600"> · {r.stats.overdueAccounts} overdue</span>}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-semibold tabular-nums">{money(r.toCollect)}</div>
                  <div className="text-[11px] text-emerald-700">{money(r.stats.collected)} collected</div>
                </div>
                <ChevronRight size={16} className="shrink-0 text-slate-300 group-hover:text-primary" />
              </Link>
            </li>
          );
        })}
        {!shown.length && <li className="px-5 py-6 text-center text-sm text-slate-400">No areas match “{q}”</li>}
      </ul>
      <Pager p={paged} />
    </Card>
  );
}
