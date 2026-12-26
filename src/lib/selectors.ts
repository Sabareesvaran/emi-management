/* Derived data. All business figures (paid, outstanding, overdue, targets…) are
   computed from the raw records here, so every screen shows the same numbers.
   Results are memoised per DB object (the store replaces the DB on every change). */
import type { Agent, Area, Customer, DB, EmiAccount, EmiPlan, Payment, Product, Role, User } from "./types";
import { BASE_CATEGORIES } from "./types";
import { diffDays, inRange, sum, today, weekdayOf } from "./utils";

export type InstStatus = "Paid" | "Partial" | "Due Today" | "Overdue" | "Upcoming";
export interface InstRow {
  no: number; due: string; amount: number; principal: number; interest: number;
  paid: number; balance: number; status: InstStatus; paidOn?: string; daysOverdue: number;
}
export type AccStatus = "Active" | "Overdue" | "Completed" | "Cancelled";
export interface AccountView extends EmiAccount {
  customer: Customer; product: Product; plan: EmiPlan; area: Area; agent: Agent | null;
  paid: number; discount: number; outstanding: number; instDone: number; rows: InstRow[];
  nextDue?: InstRow; overdueRows: InstRow[]; overdueAmt: number; daysOverdue: number;
  dueToday?: InstRow; accStatus: AccStatus; lastPayment?: Payment; payments: Payment[];
}

const cache = new WeakMap<DB, Map<string, unknown>>();
function memo<T>(db: DB, key: string, fn: () => T): T {
  let m = cache.get(db);
  if (!m) { m = new Map(); cache.set(db, m); }
  if (!m.has(key)) m.set(key, fn());
  return m.get(key) as T;
}

/* ---------- lookups ---------- */
export const byId = <T extends { id: string }>(arr: T[], id?: string | null) => (id ? arr.find((x) => x.id === id) : undefined);
export const userName = (db: DB, id?: string) => byId(db.users, id)?.name || "—";
/** The role a user has (custom role name, or the built-in one). */
export const roleOf = (db: DB, u?: { role: string; roleId?: string } | null) => (u ? db.roles?.find((r) => r.id === (u.roleId || u.role)) : undefined);
export const roleName = (db: DB, u?: { role: string; roleId?: string } | null) => roleOf(db, u)?.name || "";
export const agentName = (db: DB, id?: string | null) => byId(db.agents, id)?.name || "—";
export const agentOfUser = (db: DB, userId?: string) => db.agents.find((a) => a.userId === userId);
export const areaAgent = (db: DB, areaId: string) => byId(db.agents, byId(db.areas, areaId)?.agentId);
export const agentAreas = (db: DB, agentId: string) => db.areas.filter((a) => a.agentId === agentId);

/* ---------- products ---------- */
/** All product categories: built-in ones first, then user-added ones A–Z (including any still used by a product). */
export function productCategories(db: DB): string[] {
  const extra = [...(db.productCategories || []), ...db.products.map((p) => p.category)]
    .filter((c) => c && !BASE_CATEGORIES.some((b) => b.toLowerCase() === c.toLowerCase()));
  return [...BASE_CATEGORIES, ...[...new Set(extra)].sort((a, b) => a.localeCompare(b))];
}
export const LOW_STOCK = 5; // "low stock" = this many units or fewer

/* ---------- accounts ---------- */
export function accountViews(db: DB): AccountView[] {
  return memo(db, "accounts", () => {
    const T = today();
    const payByAcc: Record<string, Payment[]> = {};
    db.payments.forEach((p) => { (payByAcc[p.accountId] ||= []).push(p); });
    return db.accounts.map((a) => {
      const pays = (payByAcc[a.id] || []).sort((x, y) => (x.at < y.at ? -1 : 1));
      const good = pays.filter((p) => p.status === "Completed");
      const paid = sum(good, (p) => p.amount);
      // a pre-closure discount settles the last part of the schedule
      const pre = a.closure?.type === "Preclosed" ? a.closure : undefined;
      const discount = pre?.discount || 0;
      // FIFO allocation of payments (and any pre-closure discount) to instalments
      let pool = paid + discount;
      let running = 0; let pi = 0;
      const rows: InstRow[] = a.schedule.map((s) => {
        const pAmt = Math.min(pool, s.amount); pool -= pAmt;
        let paidOn: string | undefined;
        if (pAmt === s.amount) {
          const target = sum(a.schedule.filter((x) => x.no <= s.no), (x) => x.amount);
          while (pi < good.length && running + good[pi].amount < target) { running += good[pi].amount; pi++; }
          paidOn = good[pi]?.at || pre?.at;
        }
        const bal = s.amount - pAmt;
        const status: InstStatus = bal === 0 ? "Paid" : s.due < T ? "Overdue" : s.due === T ? "Due Today" : pAmt > 0 ? "Partial" : "Upcoming";
        return { ...s, paid: pAmt, balance: bal, status, paidOn, daysOverdue: bal > 0 && s.due < T ? diffDays(T, s.due) : 0 };
      });
      const cancelled = a.status === "Cancelled";
      const outstanding = cancelled ? 0 : Math.max(0, a.total - paid - discount);
      const overdueRows = cancelled ? [] : rows.filter((r) => r.status === "Overdue");
      const overdueAmt = sum(overdueRows, (r) => r.balance);
      const customer = byId(db.customers, a.customerId)!;
      const area = byId(db.areas, customer.areaId)!;
      const accStatus: AccStatus = cancelled ? "Cancelled" : outstanding <= 0 ? "Completed" : overdueRows.length ? "Overdue" : "Active";
      return {
        ...a, customer, area, product: byId(db.products, a.productId)!, plan: byId(db.plans, a.planId)!,
        agent: byId(db.agents, area?.agentId) || null,
        paid, discount, outstanding, instDone: rows.filter((r) => r.status === "Paid").length, rows,
        nextDue: cancelled ? undefined : rows.find((r) => r.balance > 0),
        overdueRows, overdueAmt, daysOverdue: overdueRows[0]?.daysOverdue || 0,
        dueToday: rows.find((r) => r.due === T), accStatus, payments: pays, lastPayment: good[good.length - 1],
      };
    });
  });
}
export const accountView = (db: DB, id: string) => accountViews(db).find((a) => a.id === id);

/* ---------- customers ---------- */
export interface CustomerView extends Customer {
  area: Area; agent: Agent | null; accounts: AccountView[]; activeCount: number;
  outstanding: number; overdueAmt: number; daysOverdue: number; statusLabel: "Active" | "Overdue" | "Inactive" | "No active EMI";
}
export function customerViews(db: DB): CustomerView[] {
  return memo(db, "customers", () => {
    const accs = accountViews(db);
    return db.customers.map((c) => {
      const mine = accs.filter((a) => a.customerId === c.id);
      const live = mine.filter((a) => a.accStatus === "Active" || a.accStatus === "Overdue");
      const area = byId(db.areas, c.areaId)!;
      const overdueAmt = sum(mine, (a) => a.overdueAmt);
      return {
        ...c, area, agent: byId(db.agents, area?.agentId) || null, accounts: mine, activeCount: live.length,
        outstanding: sum(mine, (a) => a.outstanding), overdueAmt,
        daysOverdue: Math.max(0, ...mine.map((a) => a.daysOverdue)),
        statusLabel: c.status === "Inactive" ? "Inactive" : overdueAmt > 0 ? "Overdue" : live.length ? "Active" : "No active EMI",
      };
    });
  });
}
export const customerView = (db: DB, id: string) => customerViews(db).find((c) => c.id === id);
/** EMI accounts of a customer that are still running (Active or Overdue). */
export const ongoingAccounts = (db: DB, customerId: string) =>
  accountViews(db).filter((a) => a.customerId === customerId && (a.accStatus === "Active" || a.accStatus === "Overdue"));
/** Why a customer cannot be made inactive right now, or null when it is allowed. */
export function customerDeactivateError(db: DB, customerId: string): string | null {
  const live = ongoingAccounts(db, customerId);
  if (!live.length) return null;
  return `This customer has ${live.length} ongoing EMI account${live.length > 1 ? "s" : ""} (${live.map((a) => a.id).join(", ")}). Close ${live.length > 1 ? "them" : "it"} (fully paid or cancelled) before making the customer inactive.`;
}

/* ---------- delete checks: a record still referenced elsewhere cannot be deleted ---------- */
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
export function customerDeleteError(db: DB, id: string): string | null {
  const n = db.accounts.filter((a) => a.customerId === id).length;
  return n ? `This customer has ${plural(n, "EMI account")} (including history) and cannot be deleted. Make the customer inactive instead.` : null;
}
export function productDeleteError(db: DB, id: string): string | null {
  const n = db.accounts.filter((a) => a.productId === id).length;
  return n ? `This product is used by ${plural(n, "EMI account")} and cannot be deleted. Make it inactive instead.` : null;
}
export function areaDeleteError(db: DB, id: string): string | null {
  const n = db.customers.filter((c) => c.areaId === id).length;
  if (n) return `${plural(n, "customer")} ${n === 1 ? "belongs" : "belong"} to this area. Move them to another area before deleting it.`;
  const p = db.payments.filter((x) => x.areaId === id).length;
  return p ? `This area has ${plural(p, "payment")} in its collection history and cannot be deleted. Make it inactive instead.` : null;
}

/* ---------- payments ---------- */
export interface PaymentView extends Payment {
  account: AccountView; customer: Customer; product: Product; area: Area; collector: User | undefined;
}
export function paymentViews(db: DB): PaymentView[] {
  return memo(db, "payments", () => {
    const accs = new Map(accountViews(db).map((a) => [a.id, a]));
    return db.payments
      .map((p) => {
        const account = accs.get(p.accountId)!;
        return { ...p, account, customer: account.customer, product: account.product, area: byId(db.areas, p.areaId)!, collector: byId(db.users, p.collectorId) };
      })
      .sort((a, b) => (a.at < b.at ? 1 : -1));
  });
}
/** Outstanding balance on the account immediately after this payment */
export function balanceAfter(db: DB, p: Payment) {
  const acc = byId(db.accounts, p.accountId)!;
  const paidUpTo = sum(db.payments.filter((x) => x.accountId === p.accountId && x.status === "Completed" && x.at <= p.at), (x) => x.amount);
  return acc.total - paidUpTo;
}

/* ---------- scoping (role-based data visibility) ---------- */
export interface Scope { role: Role; agentId?: string; areaIds: Set<string> | null }
export function scopeFor(db: DB, user?: User): Scope {
  if (!user) return { role: "Office", areaIds: new Set() };
  if (user.role === "Agent") return { role: "Agent", agentId: user.agentId, areaIds: new Set(db.areas.filter((a) => a.agentId === user.agentId).map((a) => a.id)) };
  return { role: user.role, areaIds: null };
}
export const inScope = (s: Scope, areaId: string) => !s.areaIds || s.areaIds.has(areaId);

/* ---------- collection figures ---------- */
export interface Filter { areaId?: string; agentId?: string; areaIds?: Set<string> | null }
const accMatch = (a: AccountView, f?: Filter) =>
  (!f?.areaId || a.customer.areaId === f.areaId) && (!f?.agentId || a.area.agentId === f.agentId) && (!f?.areaIds || f.areaIds.has(a.customer.areaId));
const payMatch = (p: PaymentView, f?: Filter) =>
  (!f?.areaId || p.areaId === f.areaId) && (!f?.areaIds || f.areaIds.has(p.areaId));

/** Sum of instalment amounts falling due in the range (non-cancelled accounts) */
export function expectedIn(db: DB, from: string, to: string, f?: Filter) {
  return sum(accountViews(db).filter((a) => a.status !== "Cancelled" && accMatch(a, f)), (a) => sum(a.rows.filter((r) => r.due >= from && r.due <= to), (r) => r.amount));
}
/** Payments received in the range */
export function paymentsIn(db: DB, from: string, to: string, f?: Filter & { collectorId?: string }) {
  return paymentViews(db).filter((p) => p.status === "Completed" && inRange(p.at, from, to) && payMatch(p, f) && (!f?.collectorId || p.collectorId === f.collectorId));
}
export const collectedIn = (db: DB, from: string, to: string, f?: Filter & { collectorId?: string }) => sum(paymentsIn(db, from, to, f), (p) => p.amount);

/** An account's collection day: the weekday of its first EMI. Only weekly schedules keep that weekday. */
export const groupDay = (a: Pick<EmiAccount, "schedule">) => weekdayOf(a.schedule[0].due);
const keepsWeekday = (a: Pick<EmiAccount, "frequency" | "customDays">) => a.frequency === "Weekly" || (a.frequency === "Custom" && a.customDays % 7 === 0);

export interface CollectionRow {
  account: AccountView;
  /** today's instalment, if one falls due today */
  inst?: InstRow;
  /** unpaid earlier instalments (today's is not included) */
  overdueAmt: number;
  missed: number;
  /** today's balance + overdue */
  toCollect: number;
  /** received on this account today */
  collectedToday: number;
}
/** Today's collection list: today's group = accounts with an EMI due today, plus weekly accounts whose
 *  collection day is today's weekday that still owe missed instalments. Rows paid today stay (ticked). */
export function collectionToday(db: DB, f?: Filter): CollectionRow[] {
  const T = today();
  const wd = weekdayOf(T);
  return accountViews(db).flatMap((a) => {
    if (a.status === "Cancelled" || !accMatch(a, f)) return [];
    const collectedToday = sum(a.payments.filter((p) => p.status === "Completed" && p.at.startsWith(T)), (p) => p.amount);
    const ongoing = a.accStatus === "Active" || a.accStatus === "Overdue";
    if (!ongoing && !collectedToday) return []; // finished earlier – nothing to collect
    const inGroup = keepsWeekday(a) && groupDay(a) === wd && (a.overdueAmt > 0 || collectedToday > 0);
    if (!a.dueToday && !inGroup) return [];
    const toCollect = Math.min(a.outstanding, (a.dueToday?.balance || 0) + a.overdueAmt);
    return [{ account: a, inst: a.dueToday, overdueAmt: a.overdueAmt, missed: a.overdueRows.length, toCollect, collectedToday }];
  });
}
export function overdueAccounts(db: DB, f?: Filter) {
  return accountViews(db).filter((a) => a.accStatus === "Overdue" && accMatch(a, f));
}
export function ageBucket(days: number) {
  if (days <= 7) return "1–7 days";
  if (days <= 30) return "8–30 days";
  if (days <= 60) return "31–60 days";
  return "60+ days";
}
export const AGE_BUCKETS = ["1–7 days", "8–30 days", "31–60 days", "60+ days"];

/* ---------- area & agent stats ---------- */
export interface AreaStats {
  area: Area; agent: Agent | null; customers: number; activeAccounts: number; outstanding: number;
  overdueAccounts: number; overdueAmt: number; expected: number; collected: number; efficiency: number;
}
export function areaStats(db: DB, areaId: string, from: string, to: string): AreaStats {
  const area = byId(db.areas, areaId)!;
  const accs = accountViews(db).filter((a) => a.customer.areaId === areaId);
  const expected = expectedIn(db, from, to, { areaId });
  const collected = collectedIn(db, from, to, { areaId });
  return {
    area, agent: byId(db.agents, area.agentId) || null,
    customers: db.customers.filter((c) => c.areaId === areaId).length,
    activeAccounts: accs.filter((a) => a.accStatus === "Active" || a.accStatus === "Overdue").length,
    outstanding: sum(accs, (a) => a.outstanding),
    overdueAccounts: accs.filter((a) => a.accStatus === "Overdue").length,
    overdueAmt: sum(accs, (a) => a.overdueAmt), expected, collected,
    efficiency: expected ? Math.round((collected / expected) * 100) : 0,
  };
}
export interface AgentStats {
  agent: Agent; user?: User; areas: Area[]; customers: number; activeAccounts: number; outstanding: number;
  target: number; collected: number; collectedInAreas: number; remaining: number; efficiency: number;
  dueCount: number; dueCollected: number; overdueAccounts: number; overdueAmt: number; receipts: number;
}
export function agentStats(db: DB, agentId: string, from: string, to: string): AgentStats {
  const agent = byId(db.agents, agentId)!;
  const areas = agentAreas(db, agentId);
  const ids = new Set(areas.map((a) => a.id));
  const accs = accountViews(db).filter((a) => ids.has(a.customer.areaId));
  const target = expectedIn(db, from, to, { areaIds: ids });
  const mine = paymentsIn(db, from, to, { collectorId: agent.userId });
  const collected = sum(mine, (p) => p.amount);
  const dues = accs.filter((a) => a.status !== "Cancelled").flatMap((a) => a.rows.filter((r) => r.due >= from && r.due <= to));
  return {
    agent, user: byId(db.users, agent.userId), areas,
    customers: db.customers.filter((c) => ids.has(c.areaId)).length,
    activeAccounts: accs.filter((a) => a.accStatus === "Active" || a.accStatus === "Overdue").length,
    outstanding: sum(accs, (a) => a.outstanding), target, collected,
    collectedInAreas: collectedIn(db, from, to, { areaIds: ids }),
    remaining: Math.max(0, target - collected), efficiency: target ? Math.round((collected / target) * 100) : 0,
    dueCount: dues.length, dueCollected: dues.filter((r) => r.balance === 0).length,
    overdueAccounts: accs.filter((a) => a.accStatus === "Overdue").length,
    overdueAmt: sum(accs, (a) => a.overdueAmt), receipts: mine.length,
  };
}

/* ---------- collection approval ---------- */
export type PaymentState = "Awaiting approval" | "Approved" | "Rejected" | "Cancelled" | "Reversed";
/** Where a collection stands: still counted (awaiting approval / approved) or reverted (rejected / cancelled / reversed). */
export function paymentState(p: Payment): PaymentState {
  if (p.status === "Reversed") return p.reversal?.kind || "Reversed";
  return p.approval?.status === "Pending" ? "Awaiting approval" : "Approved";
}
export const isPendingApproval = (p: Payment) => p.status === "Completed" && p.approval?.status === "Pending";
export const hasOpenReport = (p: Payment) => !!p.report && !p.report.outcome;
