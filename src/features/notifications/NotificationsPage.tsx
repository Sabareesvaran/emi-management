"use client";
/* Notification centre (admin): send a custom message, send a ready-made reminder at any time, and see every
   in-app notification sent. Notifications appear in each user's bell. SMS / WhatsApp are not part of the app for now. */
import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BarChart3, Bell, CalendarClock, CheckCircle2, Inbox, Send } from "lucide-react";
import { fixLink, useViewState } from "@/lib/nav";
import { useDB, useMe, useStore } from "@/lib/store";
import { collectedIn, collectionToday, overdueAccounts, paymentsIn, roleName, userName } from "@/lib/selectors";
import type { DB, Notification, User } from "@/lib/types";
import { fmtDT, match, money, num, sum, today } from "@/lib/utils";
import { Badge, Button, Card, Field, Kpi, PageHeader, SearchInput, Segmented, toast, useConfirm } from "@/components/ui";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { MultiSelect } from "@/components/ui/MultiSelect";

const TYPES: Notification["type"][] = ["Message", "Target Reminder", "Overdue Reminder", "Daily Summary", "Assignment Updated", "New Customer", "New EMI Account", "Password Reset Request"];
const TYPE_TONE: Record<string, string> = {
  Message: "blue", "Target Reminder": "amber", "Overdue Reminder": "red", "Daily Summary": "green", "EMI Overdue": "red", "New Customer": "violet",
  "New EMI Account": "cyan", "Payment Received": "green", "Assignment Updated": "orange", "Upcoming EMI": "blue", "Password Reset Request": "slate",
};
/** Pages a custom message can open when tapped. */
const LINKS = [
  { v: "", l: "No page" }, { v: "/dashboard", l: "Dashboard" }, { v: "/collection", l: "Collect payment" }, { v: "/overdue", l: "Overdue customers" },
  { v: "/customers", l: "Customers" }, { v: "/accounts", l: "EMI accounts" }, { v: "/receipts", l: "Receipts" }, { v: "/my-collections", l: "My collections" },
];
type Draft = Omit<Notification, "id" | "at" | "sentBy">;
const liveUsers = (db: DB) => db.users.filter((u) => u.status === "Active" && !u.deletedAt);
const toUser = (u: User, type: Notification["type"], message: string, link?: string): Draft =>
  ({ type, channel: "In-app", recipient: u.name, recipientUserId: u.id, message, status: "Unread", link });

/* ---------- ready-made reminders: one personalised message per recipient ---------- */
interface Template { key: string; title: string; who: string; icon: React.ReactNode; build: (db: DB) => Draft[] }
const TEMPLATES: Template[] = [
  {
    key: "collection", title: "Today's collection reminder", who: "Collection agents", icon: <CalendarClock size={20} />,
    build: (db) => {
      const T = today();
      const rows = collectionToday(db);
      return db.agents.filter((a) => a.status === "Active").flatMap((ag) => {
        const u = liveUsers(db).find((x) => x.id === ag.userId);
        const areaIds = new Set(db.areas.filter((x) => x.agentId === ag.id).map((x) => x.id));
        if (!u || !areaIds.size) return [];
        const mine = rows.filter((r) => areaIds.has(r.account.customer.areaId) && r.toCollect > 0);
        const od = sum(mine, (r) => r.overdueAmt);
        const got = collectedIn(db, T, T, { collectorId: u.id });
        const msg = mine.length
          ? `Today's collection: ${mine.length} customer${mine.length === 1 ? "" : "s"} to visit, ${money(sum(mine, (r) => r.toCollect))} to collect${od ? ` (${money(od)} overdue included)` : ""}. Collected so far ${money(got)}.`
          : `All of today's collections in your areas are done. Collected today ${money(got)} – well done!`;
        return [toUser(u, "Target Reminder", msg, "/collection")];
      });
    },
  },
  {
    key: "overdue", title: "Overdue follow-up reminder", who: "Agents with overdue customers", icon: <AlertTriangle size={20} />,
    build: (db) => {
      const od = overdueAccounts(db);
      return db.agents.filter((a) => a.status === "Active").flatMap((ag) => {
        const u = liveUsers(db).find((x) => x.id === ag.userId);
        const list = od.filter((a) => a.area.agentId === ag.id).sort((x, y) => y.daysOverdue - x.daysOverdue);
        if (!u || !list.length) return [];
        const top = list[0];
        return [toUser(u, "Overdue Reminder", `${list.length} overdue customer${list.length === 1 ? "" : "s"} in your areas – ${money(sum(list, (a) => a.overdueAmt))} overdue. Longest: ${top.customer.name} (${top.daysOverdue} days). Please follow up.`, "/overdue")];
      });
    },
  },
  {
    key: "summary", title: "Daily collection summary", who: "Admins and office users", icon: <BarChart3 size={20} />,
    build: (db) => {
      const T = today();
      const pays = paymentsIn(db, T, T);
      const pending = collectionToday(db).filter((r) => r.toCollect > 0);
      const od = overdueAccounts(db);
      const msg = `Today so far: ${money(sum(pays, (p) => p.amount))} collected from ${pays.length} receipt${pays.length === 1 ? "" : "s"}. Still to collect today: ${money(sum(pending, (r) => r.toCollect))} from ${pending.length} customer${pending.length === 1 ? "" : "s"}. Overdue: ${od.length} account${od.length === 1 ? "" : "s"}, ${money(sum(od, (a) => a.overdueAmt))}.`;
      return liveUsers(db).filter((u) => u.role === "Admin" || u.role === "Office").map((u) => toUser(u, "Daily Summary", msg, "/dashboard"));
    },
  },
];

export function NotificationsPage() {
  const db = useDB();
  const [q, setQ] = useViewState("q", "");
  const [type, setType] = useViewState("type", "");
  const [status, setStatus] = useViewState("status", "");
  const [from, setFrom] = useViewState("from", "");
  const T = today();

  const rows = db.notifications.filter((n) => (!type || n.type === type) && (!status || n.status === status)
    && (!from || (from === "auto" ? !n.sentBy : !!n.sentBy)) && match(q, n.recipient, n.message, userName(db, n.sentBy)));
  const cols: Column<Notification>[] = [
    { key: "at", label: "Date & time", render: (n) => <span className="text-xs">{fmtDT(n.at)}</span> },
    { key: "type", label: "Type", render: (n) => <Badge tone={TYPE_TONE[n.type]} dot={false}>{n.type}</Badge> },
    { key: "recipient", label: "To", render: (n) => <span className="text-sm">{n.recipient}</span> },
    { key: "from", label: "From", sort: (n) => (n.sentBy ? userName(db, n.sentBy) : ""), render: (n) => (n.sentBy ? <span className="text-sm">{userName(db, n.sentBy)}</span> : <span className="text-xs text-slate-400">Automatic</span>) },
    { key: "message", label: "Message", className: "!whitespace-normal min-w-[280px] max-w-[480px]", render: (n) => <span className="text-xs text-slate-600">{n.link ? <Link href={fixLink(n.link)} className="hover:text-primary">{n.message}</Link> : n.message}</span> },
    { key: "status", label: "Status", stickyRight: true, render: (n) => <Badge>{n.status}</Badge> },
  ];

  return (
    <>
      <PageHeader title="Notifications" subtitle="Send messages and reminders to staff – they appear in each user's bell"
        crumbs={[{ label: "Home", href: "/dashboard" }, { label: "Administration" }, { label: "Notifications" }]} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Sent today" value={db.notifications.filter((n) => n.at.slice(0, 10) === T).length} icon={<Send size={20} />} />
        <Kpi label="Unread" value={db.notifications.filter((n) => n.status === "Unread").length} icon={<Bell size={20} />} tone="amber" />
        <Kpi label="Read" value={db.notifications.filter((n) => n.status === "Read").length} icon={<CheckCircle2 size={20} />} tone="green" />
        <Kpi label="All notifications" value={db.notifications.length} icon={<Inbox size={20} />} tone="slate" />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-5">
        <ComposeCard />
        <Card title="Ready-made reminders" subtitle="Personalised for each person – send any time" className="xl:col-span-2" bodyClass="p-0">
          <ul className="divide-y divide-slate-100">{TEMPLATES.map((t) => <TemplateRow key={t.key} t={t} />)}</ul>
        </Card>
      </div>

      <Card className="mt-5" title="Sent notifications" bodyClass="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-4">
          <SearchInput value={q} onChange={setQ} placeholder="Search recipient, sender or message…" className="w-full sm:w-72" />
          <select className="input !w-auto" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type"><option value="">All types</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
          <select className="input !w-auto" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From"><option value="">Sent by anyone</option><option value="admin">Sent by staff</option><option value="auto">Automatic</option></select>
          <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option><option>Unread</option><option>Read</option></select>
          <span className="ml-auto text-sm text-slate-500">{rows.length} notifications</span>
        </div>
        <DataTable columns={cols} rows={rows} rowKey={(n) => n.id} pageSize={15} initialSort={{ key: "at", dir: "desc" }} />
      </Card>
    </>
  );
}

/* ---------- custom message: everyone, a role, or chosen users ---------- */
function ComposeCard() {
  const db = useDB();
  const me = useMe()!;
  const confirm = useConfirm();
  const sendNotifications = useStore((s) => s.sendNotifications);
  const [mode, setMode] = useState<"all" | "role" | "users">("all");
  const [roleId, setRoleId] = useState("Agent");
  const [userIds, setUserIds] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [link, setLink] = useState("");
  const [err, setErr] = useState("");

  const people = liveUsers(db).filter((u) => u.id !== me.id);
  const recipients = mode === "all" ? people : mode === "role" ? people.filter((u) => (u.roleId || u.role) === roleId) : people.filter((u) => userIds.includes(u.id));
  const MAX = 300;

  const send = async () => {
    const text = message.trim();
    if (!text) return setErr("Write the message first.");
    if (!recipients.length) return setErr(mode === "users" ? "Choose at least one user." : "No active users to send to.");
    const ok = await confirm({ title: "Send message?", message: <>Your message goes to <b>{recipients.length}</b> user{recipients.length === 1 ? "" : "s"} and shows in their bell.</>, confirmText: `Send to ${recipients.length}` });
    if (!ok) return;
    const r = sendNotifications(recipients.map((u) => toUser(u, "Message", text, link || undefined)), `Message: “${text.length > 40 ? text.slice(0, 40) + "…" : text}”`);
    if (!r.ok) return toast.error(r.error);
    toast.success(`Message sent to ${recipients.length} user${recipients.length === 1 ? "" : "s"}.`);
    setMessage(""); setErr("");
  };

  return (
    <Card title="Send a message" subtitle="Write anything – a notice, an instruction, a reminder" className="xl:col-span-3">
      <div className="space-y-4">
        <div>
          <span className="mb-1.5 block text-xs font-medium text-slate-500">Send to</span>
          <Segmented value={mode} onChange={(v) => { setMode(v as typeof mode); setErr(""); }} options={[{ key: "all", label: "Everyone" }, { key: "role", label: "A role" }, { key: "users", label: "Chosen users" }]} />
          <div className="mt-2">
            {mode === "role" && (
              <select className="input sm:!w-72" value={roleId} onChange={(e) => setRoleId(e.target.value)} aria-label="Role">
                {db.roles.map((r) => <option key={r.id} value={r.id}>{r.name} ({people.filter((u) => (u.roleId || u.role) === r.id).length})</option>)}
              </select>
            )}
            {mode === "users" && (
              <MultiSelect className="sm:w-96" options={people.map((u) => ({ value: u.id, label: u.name, hint: roleName(db, u) }))} value={userIds} onChange={(v) => { setUserIds(v); setErr(""); }}
                allLabel="Choose users" noun="users" searchable searchPlaceholder="Search users…" />
            )}
            <p className="mt-1.5 text-xs text-slate-500">{num(recipients.length)} recipient{recipients.length === 1 ? "" : "s"}{recipients.length > 0 && recipients.length <= 4 && <>: {recipients.map((u) => u.name).join(", ")}</>}</p>
          </div>
        </div>
        <Field label="Message" required error={err}>
          <textarea className={`input min-h-[96px] ${err ? "invalid" : ""}`} maxLength={MAX} value={message} placeholder="e.g. Office closed on Monday for Pongal. Collections resume on Tuesday."
            onChange={(e) => { setMessage(e.target.value); setErr(""); }} />
          <div className="mt-1 text-right text-[11px] text-slate-400">{message.length}/{MAX}</div>
        </Field>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="block"><span className="mb-1 block text-xs font-medium text-slate-500">Opens when tapped</span>
            <select className="input !w-auto" value={link} onChange={(e) => setLink(e.target.value)}>{LINKS.map((x) => <option key={x.v} value={x.v}>{x.l}</option>)}</select></label>
          <Button icon={<Send size={15} />} onClick={() => void send()}>Send message</Button>
        </div>
      </div>
    </Card>
  );
}

function TemplateRow({ t }: { t: Template }) {
  const db = useDB();
  const confirm = useConfirm();
  const sendNotifications = useStore((s) => s.sendNotifications);
  const list = useMemo(() => t.build(db), [t, db]);
  const send = async () => {
    if (!list.length) return toast.info("Nobody to send this to right now.");
    const ok = await confirm({ title: `Send ${t.title.toLowerCase()}?`, message: <><b>{list.length}</b> {t.who.toLowerCase()} will get a personalised message in their bell. For example:<span className="mt-2 block rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{list[0].recipient}: {list[0].message}</span></>, confirmText: `Send ${list.length}` });
    if (!ok) return;
    const r = sendNotifications(list, t.title);
    if (r.ok) toast.success(`${t.title} sent to ${list.length}.`); else toast.error(r.error);
  };
  return (
    <li className="flex gap-3 px-5 py-4">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-primary">{t.icon}</div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{t.title}</div>
        <div className="text-xs text-slate-500">{t.who} · {list.length} recipient{list.length === 1 ? "" : "s"} now</div>
        {list[0] && <div className="mt-1.5 line-clamp-2 rounded-md bg-slate-50 px-2 py-1 text-[11px] text-slate-600">e.g. {list[0].message}</div>}
      </div>
      <Button size="sm" variant="outline" disabled={!list.length} onClick={() => void send()}>Send</Button>
    </li>
  );
}
