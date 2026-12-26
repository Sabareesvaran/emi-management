"use client";
/* Data layer: a single Zustand store, persisted to localStorage and loaded with seed data
   until the backend exists. Every mutation below maps 1:1 to a backend endpoint (see README).
   Each mutation writes an audit-trail entry and, where relevant, a notification. */
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { calcEMI } from "./emi";
import { createSeed, DB_VERSION } from "./seed";
import { accountView, agentOfUser, areaDeleteError, byId, customerDeactivateError, customerDeleteError, productCategories, productDeleteError } from "./selectors";
import type {
  Activity, Agent, Area, Customer, DB, EmiPlan, Frequency, InterestMethod, ModuleKey, Notification,
  PaymentMethod, PermAction, Payment, Product, RoleDef, Settings, User,
} from "./types";
import { BUILTIN_ROLES, MODULES, noAccess } from "./permissions";
import { formatAddress, isValidAadhaar, isValidPan, money, nowISO, pad, sum, today } from "./utils";

/** Password of the seeded user accounts (users created in the app get a generated temporary password). */
export const SEED_PASSWORD = "demo123";

/** Random temporary password, e.g. "Kp7rWm3x" – avoids look-alike characters. */
function tempPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const buf = new Uint32Array(8);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => chars[n % chars.length]).join("");
}

interface Session { userId: string | null; remember: boolean; loginAt?: string }

export type Result<T = string> = { ok: true; id: T } | { ok: false; error: string };

export interface CreateAccountInput {
  customerId: string; productId: string; planId: string; price: number; down: number;
  rate: number; method: InterestMethod; frequency: Frequency; n: number; customDays: number; startDate: string;
  /** custom plan: interest entered in rupees (method FIXED_AMOUNT) */
  interestAmount?: number;
  /** first EMI date chosen at creation (default: one period after the sale) */
  firstDue?: string;
}
/** Customer fields entered on the form; `address` is generated from the address parts. */
export type CustomerInput = Partial<Customer> & Pick<Customer, "name" | "mobile" | "areaId" | "doorNo" | "street" | "town" | "taluk" | "district">;
export interface PaymentInput {
  accountId: string; amount: number; method: PaymentMethod; reference: string; remarks: string; token: string;
}

export interface PrecloseInput extends Omit<PaymentInput, "amount"> { discount: number; discountReason: string }

interface Store {
  db: DB;
  session: Session;
  usedTokens: string[]; // idempotency tokens – prevent duplicate submissions
  /* auth */
  login: (username: string, password: string, remember: boolean) => Result;
  logout: () => void;
  changePassword: (current: string, next: string) => Result;
  /* development tools – not shown in production builds */
  switchUser: (userId: string) => void;
  resetToSeed: () => void;
  /* customers / products */
  saveCustomer: (c: CustomerInput, id?: string) => Result;
  setCustomerStatus: (id: string, status: Customer["status"]) => Result;
  saveProduct: (p: Omit<Product, "id" | "createdAt">, id?: string) => Result;
  /* areas – every area always has exactly one agent */
  saveArea: (a: Omit<Area, "id" | "createdAt">, id?: string) => Result;
  setAreaStatus: (id: string, status: Area["status"]) => Result;
  changeAreaAgent: (areaId: string, agentId: string, effectiveDate: string, reason: string) => Result;
  /* plans / accounts */
  savePlan: (p: Omit<EmiPlan, "id" | "createdAt">, id?: string) => Result;
  deletePlan: (id: string) => Result;
  deleteCustomer: (id: string) => Result;
  deleteProduct: (id: string) => Result;
  deleteArea: (id: string) => Result;
  createAccount: (i: CreateAccountInput) => Result;
  cancelAccount: (id: string, reason: string) => Result;
  precloseAccount: (i: PrecloseInput) => Result<Payment>;
  /* payments */
  recordPayment: (i: PaymentInput) => Result<Payment>;
  reversePayment: (id: string, reason: string) => Result;
  approvePayments: (ids: string[]) => Result<number>;
  rejectPayment: (id: string, reason: string) => Result;
  reportPayment: (id: string, reason: string) => Result;
  cancelPayment: (id: string, reason: string) => Result;
  deletePayment: (id: string) => Result;
  dismissReport: (id: string, note: string) => Result;
  /* users / agents */
  saveUser: (u: Omit<User, "id" | "createdAt">, id?: string) => Result;
  setUserStatus: (id: string, status: User["status"]) => Result;
  resetPassword: (id: string) => Result<string>;
  saveAgent: (a: { name: string; mobile: string; address: string; username: string; joinDate: string; status: Agent["status"] }, id?: string) => Result;
  deleteUser: (id: string) => Result;
  togglePerm: (roleId: string, module: ModuleKey, action: PermAction) => void;
  /** set a whole module row at once (e.g. "full access" / "no access") */
  setModulePerms: (roleId: string, module: ModuleKey, actions: PermAction[]) => void;
  saveRole: (r: { name: string; kind: RoleDef["kind"]; description: string; copyFrom?: string }, id?: string) => Result;
  deleteRole: (id: string) => Result;
  /* settings / notifications */
  saveSettings: (s: Settings, section: string) => void;
  markNotification: (id: string, status: Notification["status"]) => void;
  markAllRead: (userId: string) => void;
  sendNotification: (n: Omit<Notification, "id" | "at">) => void;
  /** admin: send several in-app notifications at once (custom message or a ready-made reminder) */
  sendNotifications: (list: Omit<Notification, "id" | "at" | "sentBy">[], what: string) => Result<number>;
  /** note in the activity log that a payment reminder was opened in WhatsApp / SMS on the user's phone */
  noteReminder: (accountId: string, channel: "WhatsApp" | "SMS", recipient: string) => void;
}

/* ---------- helpers ---------- */
function nextId(db: DB, key: string, prefix: string, width = 3) {
  db.counters[key] = (db.counters[key] || 0) + 1;
  return prefix + pad(db.counters[key], width);
}
function log(db: DB, userId: string, a: Omit<Activity, "id" | "at" | "userId">) {
  db.activities.unshift({ ...a, id: nextId(db, "activity", "ACT", 6), at: nowISO(), userId });
}
/** Whether a user's role allows an action on a page (same rule as useCan). */
function allowed(db: DB, u: User | undefined, module: ModuleKey, action: PermAction) {
  return !!u && !!(db.perms[u.roleId || u.role] || db.perms[u.role])?.[module]?.includes(action);
}
/** Active users who can approve collections (except `exceptId`). */
function approvers(db: DB, exceptId?: string) {
  return db.users.filter((u) => u.status === "Active" && !u.deletedAt && u.id !== exceptId && allowed(db, u, "approvals", "edit"));
}
function notify(db: DB, n: Omit<Notification, "id" | "at">) {
  db.notifications.unshift({ ...n, id: nextId(db, "notification", "NT", 5), at: nowISO() });
}
/** Error message if `agentId` is not an active agent, else undefined. */
function agentError(db: DB, agentId: string | undefined) {
  if (!agentId) return "A collection agent is mandatory for every area.";
  const ag = byId(db.agents, agentId);
  if (!ag || ag.status !== "Active") return "Selected agent is not active.";
}
/** Error message if this agent still owns areas and therefore cannot be deactivated. */
function agentDeactivateError(db: DB, agentId: string) {
  const owned = db.areas.filter((a) => a.agentId === agentId);
  if (owned.length) return `Cannot deactivate: this agent is the collection agent for ${owned.map((a) => a.name).join(", ")}. Change the agent of these areas first.`;
}
/** Move an area to another agent: closes the previous assignment with a history record, logs and notifies. */
function moveArea(db: DB, uid: string, area: Area, toId: string, effectiveDate: string, reason: string) {
  const from = byId(db.agents, area.agentId);
  const to = byId(db.agents, toId)!;
  db.assignments.push({ id: nextId(db, "assignment", "AS"), areaId: area.id, fromAgentId: area.agentId, toAgentId: toId, effectiveDate, changedBy: uid, changedAt: nowISO(), reason });
  area.agentId = toId;
  log(db, uid, { action: "Transferred area to another agent", category: "Assignment", record: area.name, link: `/areas/view?id=${encodeURIComponent(area.id)}`, prev: from?.name, next: to.name });
  notify(db, { type: "Assignment Updated", channel: "In-app", recipient: to.name, recipientUserId: to.userId, message: `${area.name} has been assigned to you (effective ${effectiveDate}).`, status: "Unread", link: `/areas/view?id=${encodeURIComponent(area.id)}` });
  if (from) notify(db, { type: "Assignment Updated", channel: "In-app", recipient: from.name, recipientUserId: from.userId, message: `${area.name} has been reassigned to ${to.name} (effective ${effectiveDate}). Your past collections are retained.`, status: "Unread", link: "/dashboard" });
}
/** In-app notification to the agent of an area. */
function notifyAreaAgent(db: DB, area: Area, message: string, type: Notification["type"], link: string) {
  const ag = byId(db.agents, area.agentId);
  if (ag) notify(db, { type, channel: "In-app", recipient: ag.name, recipientUserId: ag.userId, message, status: "Unread", link });
}
const clone = (db: DB): DB => structuredClone(db);

/* ---------- in-place data upgrades ----------
   Changes to defaults that existing saved data should also get, without wiping it (unlike a DB_VERSION bump).
   Append only; each runs once per browser. */
const DATA_PATCHES: ((db: DB) => void)[] = [
  // 1: office users can create / edit / deactivate areas
  (db) => { const a = db.perms.Office.areas; for (const x of ["view", "create", "edit"] as const) if (!a.includes(x)) a.push(x); },
  // 2: (withdrawn) areas briefly had several agents – kept as a no-op so patch numbers stay stable
  () => {},
  // 3: back to one agent per area – undo any agentIds list (keep its first agent) and agent-removed history rows
  (db) => {
    type Old = Area & { agentIds?: string[] };
    db.areas.forEach((a) => { const o = a as Old; if (!a.agentId && o.agentIds?.length) a.agentId = o.agentIds[0]; delete o.agentIds; });
    db.assignments = db.assignments.filter((h) => !!h.toAgentId);
  },
  // 4: office users can create / edit / delete EMI plans
  (db) => { const p = db.perms.Office.plans; for (const x of ["view", "create", "edit", "delete"] as const) if (!p.includes(x)) p.push(x); },
  // 5: office users can delete customers, products and areas
  (db) => { for (const m of ["customers", "products", "areas"] as const) if (!db.perms.Office[m].includes("delete")) db.perms.Office[m].push("delete"); },
  // 6: instalments are rounded to the nearest ₹50 by default
  (db) => { if (!db.settings.emi.roundTo || db.settings.emi.roundTo === 1) db.settings.emi.roundTo = 50; },
  // 7: no late charge on any EMI plan
  (db) => { db.plans.forEach((p) => { p.lateFeeType = "None"; p.lateFee = 0; }); },
  // 8: roles are records (admin can add roles); new "Roles & Permissions" page for the admin
  (db) => {
    if (!db.roles?.length) db.roles = BUILTIN_ROLES.map((r) => ({ ...r }));
    Object.values(db.perms).forEach((row) => { if (!row.roles) row.roles = []; });
    db.perms.Admin.roles = ["view", "create", "edit", "delete"];
  },
  // 9: no SMS / WhatsApp in notifications – remove those entries and settings
  (db) => {
    db.notifications = db.notifications.filter((n) => n.channel === "In-app" || n.channel === "Email");
    const n = db.settings.notifications as Record<string, unknown>;
    for (const k of ["upcomingDaysBefore", "overdueReminder", "paymentConfirmation", "channelSMS", "channelWhatsApp"]) delete n[k];
  },
  // 10: collection approval page (admin by default; other roles can be given access)
  (db) => {
    Object.values(db.perms).forEach((row) => { if (!row.approvals) row.approvals = []; });
    db.perms.Admin.approvals = ["view", "edit", "delete"];
  },
];
function applyPatches(db: DB) {
  for (let i = db.patch || 0; i < DATA_PATCHES.length; i++) DATA_PATCHES[i](db);
  db.patch = DATA_PATCHES.length;
}

export const useStore = create<Store>()(
  persist(
    (set, get) => {
      /** Apply a mutation to a cloned DB. `fn` may return an error string to abort. */
      function mutate<T>(fn: (db: DB, uid: string) => T | { error: string }): Result<T> {
        const db = clone(get().db);
        const uid = get().session.userId || "SYSTEM";
        const out = fn(db, uid);
        if (out && typeof out === "object" && "error" in (out as object)) return { ok: false, error: (out as { error: string }).error };
        set({ db });
        return { ok: true, id: out as T };
      }
      const me = () => byId(get().db.users, get().session.userId);

      return {
        db: createSeed(),
        session: { userId: null, remember: false },
        usedTokens: [],

        /* ---------------- auth ---------------- */
        login(username, password, remember) {
          const db = clone(get().db);
          const u = db.users.find((x) => !x.deletedAt && x.username.toLowerCase() === username.trim().toLowerCase());
          const dev = typeof navigator !== "undefined" && /Mobi/.test(navigator.userAgent) ? "Mobile browser" : "Chrome · Windows 11";
          if (!u || (u.password || SEED_PASSWORD) !== password) {
            if (u) { db.logins.unshift({ id: nextId(db, "login", "LG", 5), userId: u.id, at: nowISO(), event: "Failed login", device: dev, ip: "192.168.1.50" }); set({ db }); }
            return { ok: false, error: "Invalid username or password." };
          }
          if (u.status !== "Active") return { ok: false, error: "This account is deactivated. Contact the administrator." };
          const at = nowISO();
          u.lastLogin = at;
          db.logins.unshift({ id: nextId(db, "login", "LG", 5), userId: u.id, at, event: "Login", device: dev, ip: "192.168.1.50" });
          log(db, u.id, { action: "Logged in", category: "Auth", record: `${u.username} · ${u.name}` });
          if (typeof sessionStorage !== "undefined") sessionStorage.setItem("emi-session-alive", "1");
          set({ db, session: { userId: u.id, remember, loginAt: at } });
          return { ok: true, id: u.id };
        },
        logout() {
          const u = me();
          if (u) {
            const db = clone(get().db);
            db.logins.unshift({ id: nextId(db, "login", "LG", 5), userId: u.id, at: nowISO(), event: "Logout", device: "Chrome · Windows 11", ip: "192.168.1.50" });
            log(db, u.id, { action: "Logged out", category: "Auth", record: `${u.username} · ${u.name}` });
            set({ db });
          }
          set({ session: { userId: null, remember: false } });
        },
        changePassword(current, next) {
          return mutate((db) => {
            const u = byId(db.users, get().session.userId);
            if (!u) return { error: "You are not logged in." };
            if ((u.password || SEED_PASSWORD) !== current) return { error: "Current password is incorrect." };
            if (next === current) return { error: "New password must be different from the current password." };
            u.password = next;
            u.mustChangePassword = false;
            log(db, u.id, { action: "Changed own password", category: "Auth", record: `${u.username} · ${u.name}` });
            return u.id;
          });
        },
        /* development tool: log in as another user without their password */
        switchUser(userId) {
          const u = byId(get().db.users, userId);
          if (!u) return;
          get().logout();
          get().login(u.username, u.password || SEED_PASSWORD, true);
        },
        /* development tool: discard all local changes and reload the seed data */
        resetToSeed() {
          const uid = get().session.userId;
          if (typeof indexedDB !== "undefined") void import("./files").then((f) => f.clearFiles()).catch(() => undefined); // uploaded proof images
          set({ db: createSeed(), usedTokens: [] });
          if (uid) set({ session: { ...get().session, userId: uid } });
        },

        /* ---------------- customers ---------------- */
        saveCustomer(c, id) {
          return mutate((db, uid) => {
            if (!c.areaId || !byId(db.areas, c.areaId)) return { error: "Area is mandatory for every customer." };
            if (db.customers.some((x) => x.mobile === c.mobile && x.id !== id)) return { error: "A customer with this mobile number already exists." };
            const missing = ([["doorNo", "Door no."], ["street", "Street"], ["town", "Village / town"], ["taluk", "Taluk"], ["district", "District"]] as const)
              .filter(([k]) => !c[k]?.trim()).map(([, l]) => l);
            if (missing.length) return { error: `Address is incomplete: ${missing.join(", ")} required.` };
            if (c.pincode && !/^[1-9]\d{5}$/.test(c.pincode)) return { error: "PIN code must be 6 digits." };
            if (!c.aadhaar) return { error: "Aadhaar number is required." };
            if (!isValidAadhaar(c.aadhaar)) return { error: "Aadhaar number is not valid." };
            if (c.pan && !isValidPan(c.pan)) return { error: "PAN must be in the format ABCDE1234F." };
            if ((c.proofs?.length || 0) > 3) return { error: "A customer can have at most 3 proof images." };
            const dupAadhaar = c.aadhaar && db.customers.find((x) => x.aadhaar === c.aadhaar && x.id !== id);
            if (dupAadhaar) return { error: `This Aadhaar number is already registered to ${dupAadhaar.name} (${dupAadhaar.id}).` };
            const dupPan = c.pan && db.customers.find((x) => x.pan === c.pan && x.id !== id);
            if (dupPan) return { error: `This PAN is already registered to ${dupPan.name} (${dupPan.id}).` };
            if (c.status === "Inactive" && id && byId(db.customers, id)?.status !== "Inactive") {
              const err = customerDeactivateError(db, id); if (err) return { error: err };
            }
            c = { ...c, address: formatAddress(c) }; // the one-line address is always generated from the parts
            const area = byId(db.areas, c.areaId)!;
            if (id) {
              const cur = byId(db.customers, id)!;
              const prevArea = byId(db.areas, cur.areaId)!;
              const prevStatus = cur.status;
              Object.assign(cur, c);
              if (c.status && c.status !== prevStatus) log(db, uid, { action: c.status === "Active" ? "Activated customer" : "Deactivated customer", category: "Customer", record: `${id} · ${cur.name}`, prev: prevStatus, next: c.status, link: `/customers/view?id=${encodeURIComponent(id)}` });
              if (prevArea.id !== c.areaId) log(db, uid, { action: "Changed customer area", category: "Customer", record: `${id} · ${cur.name}`, link: `/customers/view?id=${encodeURIComponent(id)}`, prev: prevArea.name, next: area.name });
              else log(db, uid, { action: "Updated customer details", category: "Customer", record: `${id} · ${cur.name}`, link: `/customers/view?id=${encodeURIComponent(id)}` });
              return id;
            }
            const nid = nextId(db, "customer", "C");
            db.customers.push({ altMobile: "", email: "", aadhaar: "", pan: "", landmark: "", pincode: "", status: "Active", ...c, id: nid, createdAt: nowISO(), createdBy: uid } as Customer);
            log(db, uid, { action: "Registered new customer", category: "Customer", record: `${nid} · ${c.name}`, link: `/customers/view?id=${encodeURIComponent(nid)}`, next: area.name });
            // every active administrator is told (not only the first one)
            db.users.filter((u) => u.role === "Admin" && u.status === "Active" && !u.deletedAt && u.id !== uid).forEach((u) =>
              notify(db, { type: "New Customer", channel: "In-app", recipient: u.name, recipientUserId: u.id, message: `${c.name} registered in ${area.name}.`, status: "Unread", link: `/customers/view?id=${encodeURIComponent(nid)}` }));
            notifyAreaAgent(db, area, `New customer ${c.name} added to your area ${area.name}.`, "New Customer", `/customers/view?id=${encodeURIComponent(nid)}`);
            return nid;
          });
        },
        setCustomerStatus(id, status) {
          return mutate((db, uid) => {
            const c = byId(db.customers, id);
            if (!c) return { error: "Customer not found." };
            if (status === "Inactive" && c.status !== "Inactive") { const err = customerDeactivateError(db, id); if (err) return { error: err }; }
            log(db, uid, { action: status === "Active" ? "Activated customer" : "Deactivated customer", category: "Customer", record: `${id} · ${c.name}`, prev: c.status, next: status, link: `/customers/view?id=${encodeURIComponent(id)}` });
            c.status = status;
            return id;
          });
        },

        /* ---------------- products ---------------- */
        saveProduct(p, id) {
          return mutate((db, uid) => {
            if (db.products.some((x) => x.code.toLowerCase() === p.code.toLowerCase() && x.id !== id)) return { error: "Product code must be unique." };
            // category: reuse an existing one (any letter case) or add a new one to the list
            const catName = p.category.trim().replace(/\s+/g, " ").replace(/(^|\s)(\p{Ll})/gu, (_m, sp: string, ch: string) => sp + ch.toUpperCase()); // "mobile phones" → "Mobile Phones"
            if (!catName) return { error: "Category is required." };
            if (catName.length > 40) return { error: "Category name is too long (40 characters max)." };
            const known = productCategories(db).find((c) => c.toLowerCase() === catName.toLowerCase());
            p = { ...p, category: known || catName };
            if (!known) {
              db.productCategories = [...(db.productCategories || []), catName];
              log(db, uid, { action: "Added product category", category: "Product", record: catName });
            }
            if (id) {
              const cur = byId(db.products, id)!;
              const changes: string[] = [];
              if (cur.sellingPrice !== p.sellingPrice) changes.push(`Price ${money(cur.sellingPrice)} → ${money(p.sellingPrice)}`);
              if (cur.stock !== p.stock) changes.push(`Stock ${cur.stock} → ${p.stock}`);
              Object.assign(cur, p);
              log(db, uid, { action: "Updated product", category: "Product", record: `${p.code} · ${p.name}`, link: `/products?view=${id}`, next: changes.join("; ") || "Details updated" });
              return id;
            }
            const nid = nextId(db, "product", "P");
            db.products.push({ ...p, id: nid, createdAt: nowISO() });
            log(db, uid, { action: "Created product", category: "Product", record: `${p.code} · ${p.name}`, link: `/products?view=${nid}`, next: money(p.sellingPrice) });
            return nid;
          });
        },

        /* ---------------- areas ---------------- */
        saveArea(a, id) {
          return mutate((db, uid) => {
            if (db.areas.some((x) => x.code.toLowerCase() === a.code.toLowerCase() && x.id !== id)) return { error: "Area code must be unique." };
            if (id) {
              const cur = byId(db.areas, id)!;
              if (a.status === "Inactive" && cur.status === "Active") {
                const n = db.customers.filter((c) => c.areaId === id).length;
                if (n) return { error: `Cannot make the area inactive: ${n} customer(s) still belong to it. Move them to another area first.` };
              }
              if (a.agentId !== cur.agentId) {
                const err = agentError(db, a.agentId);
                if (err) return { error: err };
                moveArea(db, uid, cur, a.agentId, today(), "Changed from area form");
              }
              Object.assign(cur, a);
              log(db, uid, { action: "Updated area", category: "Area", record: `${a.code} · ${a.name}`, link: `/areas/view?id=${encodeURIComponent(id)}` });
              return id;
            }
            const err = agentError(db, a.agentId);
            if (err) return { error: err };
            const nid = nextId(db, "area", "AR");
            db.areas.push({ ...a, id: nid, createdAt: nowISO() });
            log(db, uid, { action: "Created area", category: "Area", record: `${a.code} · ${a.name}`, link: `/areas/view?id=${encodeURIComponent(nid)}` });
            db.assignments.push({ id: nextId(db, "assignment", "AS"), areaId: nid, fromAgentId: null, toAgentId: a.agentId, effectiveDate: today(), changedBy: uid, changedAt: nowISO(), reason: "Assigned at area creation" });
            const ag = byId(db.agents, a.agentId)!;
            log(db, uid, { action: "Assigned agent to area", category: "Assignment", record: a.name, link: `/areas/view?id=${encodeURIComponent(nid)}`, next: ag.name });
            notify(db, { type: "Assignment Updated", channel: "In-app", recipient: ag.name, recipientUserId: ag.userId, message: `New area ${a.name} has been assigned to you.`, status: "Unread", link: `/areas/view?id=${encodeURIComponent(nid)}` });
            return nid;
          });
        },
        deleteArea(id) {
          return mutate((db, uid) => {
            const a = byId(db.areas, id);
            if (!a) return { error: "Area not found." };
            const err = areaDeleteError(db, id);
            if (err) return { error: err };
            db.areas = db.areas.filter((x) => x.id !== id);
            db.assignments = db.assignments.filter((h) => h.areaId !== id);
            log(db, uid, { action: "Deleted area", category: "Area", record: `${a.code} · ${a.name}`, prev: byId(db.agents, a.agentId)?.name });
            return id;
          });
        },
        setAreaStatus(id, status) {
          return mutate((db, uid) => {
            const a = byId(db.areas, id)!;
            if (status === "Inactive" && db.customers.some((c) => c.areaId === id && c.status === "Active")) {
              const n = db.customers.filter((c) => c.areaId === id).length;
              if (n) return { error: `Cannot deactivate: ${n} customer(s) still belong to this area. Move them to another area first.` };
            }
            log(db, uid, { action: status === "Active" ? "Activated area" : "Deactivated area", category: "Area", record: `${a.code} · ${a.name}`, link: `/areas/view?id=${encodeURIComponent(id)}`, prev: a.status, next: status });
            a.status = status;
            return id;
          });
        },
        changeAreaAgent(areaId, agentId, effectiveDate, reason) {
          return mutate((db, uid) => {
            const area = byId(db.areas, areaId);
            if (!area) return { error: "Area not found." };
            const err = agentError(db, agentId);
            if (err) return { error: err };
            if (area.agentId === agentId) return { error: "Area is already assigned to this agent." };
            moveArea(db, uid, area, agentId, effectiveDate, reason || "Area transfer");
            return areaId;
          });
        },

        /* ---------------- plans ---------------- */
        savePlan(p, id) {
          return mutate((db, uid) => {
            if (db.plans.some((x) => x.name.toLowerCase() === p.name.toLowerCase() && x.id !== id)) return { error: "A plan with this name already exists." };
            if (id) {
              const cur = byId(db.plans, id)!;
              const prev = `${cur.rate}% · ${cur.n} inst · ${cur.status}`;
              Object.assign(cur, p);
              log(db, uid, { action: "Updated EMI plan", category: "Plan", record: `${id} · ${p.name}`, prev, next: `${p.rate}% · ${p.n} inst · ${p.status}` });
              return id;
            }
            const nid = nextId(db, "plan", "PL", 2);
            db.plans.push({ ...p, id: nid, createdAt: nowISO() });
            log(db, uid, { action: "Created EMI plan", category: "Plan", record: `${nid} · ${p.name}`, next: `${p.rate}% · ${p.frequency} · ${p.n} inst` });
            return nid;
          });
        },
        deleteCustomer(id) {
          const c = byId(get().db.customers, id);
          const r = mutate<string>((db, uid) => {
            if (!c) return { error: "Customer not found." };
            const err = customerDeleteError(db, id);
            if (err) return { error: err };
            db.customers = db.customers.filter((x) => x.id !== id);
            log(db, uid, { action: "Deleted customer", category: "Customer", record: `${c.id} · ${c.name}`, prev: c.mobile });
            return id;
          });
          // uploaded proof images live in IndexedDB
          if (r.ok && c?.proofs?.length && typeof indexedDB !== "undefined") void import("./files").then((f) => f.deleteFiles(c.proofs!.map((p) => p.fileId))).catch(() => undefined);
          return r;
        },
        deleteProduct(id) {
          return mutate((db, uid) => {
            const p = byId(db.products, id);
            if (!p) return { error: "Product not found." };
            const err = productDeleteError(db, id);
            if (err) return { error: err };
            db.products = db.products.filter((x) => x.id !== id);
            log(db, uid, { action: "Deleted product", category: "Product", record: `${p.id} · ${p.name}`, prev: `${p.stock} in stock` });
            return id;
          });
        },
        deletePlan(id) {
          return mutate((db, uid) => {
            const p = byId(db.plans, id);
            if (!p) return { error: "Plan not found." };
            const used = db.accounts.filter((a) => a.planId === id).length;
            if (used) return { error: `${p.name} is used by ${used} EMI account${used === 1 ? "" : "s"} and cannot be deleted. Make it inactive instead.` };
            db.plans = db.plans.filter((x) => x.id !== id);
            log(db, uid, { action: "Deleted EMI plan", category: "Plan", record: `${id} · ${p.name}`, prev: `${p.rate}% · ${p.n} inst · ${p.status}` });
            return id;
          });
        },

        /* ---------------- EMI accounts ---------------- */
        createAccount(i) {
          return mutate((db, uid) => {
            const cust = byId(db.customers, i.customerId);
            const prod = byId(db.products, i.productId);
            const plan = byId(db.plans, i.planId);
            if (!cust || !prod || !plan) return { error: "Customer, product and plan are required." };
            if (cust.status !== "Active") return { error: `${cust.name} is inactive. Activate the customer before creating an EMI account.` };
            if (prod.stock <= 0) return { error: "Product is out of stock." };
            if (i.down >= i.price) return { error: "Down payment must be less than the selling price." };
            if (i.firstDue && i.firstDue < i.startDate) return { error: "The first EMI date cannot be before the sale date." };
            const emi = calcEMI({ price: i.price, down: i.down, rate: i.rate, method: i.method, frequency: i.frequency, n: i.n, customDays: i.customDays, startDate: i.startDate, roundTo: db.settings.emi.roundTo, interestAmount: i.interestAmount, firstDue: i.firstDue });
            if (i.method === "FIXED_AMOUNT" && !plan.isCustom) return { error: "A fixed interest amount can only be used with the custom plan." };
            db.counters.account = (db.counters.account || 0) + 1;
            const nid = `EMI-${today().slice(0, 4)}-${pad(db.counters.account, 4)}`;
            db.accounts.push({
              id: nid, customerId: cust.id, productId: prod.id, planId: plan.id, price: emi.price, down: emi.down, principal: emi.principal,
              rate: emi.rate, method: emi.method, frequency: emi.frequency, customDays: emi.customDays, n: emi.n, inst: emi.inst,
              interest: emi.interest, total: emi.total, startDate: i.startDate, schedule: emi.schedule, status: "Active", createdAt: nowISO(), createdBy: uid,
            });
            prod.stock -= 1;
            const area = byId(db.areas, cust.areaId)!;
            log(db, uid, { action: "Created EMI account", category: "EMI", record: `${nid} · ${cust.name}`, link: `/accounts/view?id=${encodeURIComponent(nid)}`, next: `${prod.code} · ${money(emi.total)} · ${emi.n} × ${money(emi.inst)}` });
            notifyAreaAgent(db, area, `New EMI account ${nid} for ${cust.name} (${area.name}).`, "New EMI Account", `/accounts/view?id=${encodeURIComponent(nid)}`);
            return nid;
          });
        },
        cancelAccount(id, reason) {
          return mutate((db, uid) => {
            if (byId(db.users, uid)?.role === "Agent") return { error: "Collection agents cannot close EMI accounts." };
            const a = byId(db.accounts, id);
            if (!a) return { error: "EMI account not found." };
            if (a.status === "Cancelled") return { error: "Account already cancelled." };
            if (!reason.trim()) return { error: "Enter the reason for closing the EMI." };
            const view = accountView(get().db, id);
            if (!view || view.outstanding <= 0) return { error: "This EMI is already fully paid." };
            a.status = "Cancelled"; a.cancelReason = reason.trim();
            a.closure = { type: "Cancelled", at: nowISO(), by: uid, reason: reason.trim(), discount: 0, writtenOff: view.outstanding };
            log(db, uid, { action: "Cancelled EMI account", category: "EMI", record: id, link: `/accounts/view?id=${encodeURIComponent(id)}`, prev: `Outstanding ${money(view.outstanding)}`, next: `Cancelled – ${reason.trim()}` });
            return id;
          });
        },

        precloseAccount(i) {
          const user = me();
          if (!user) return { ok: false, error: "Not logged in." };
          if (user.role === "Agent") return { ok: false, error: "Collection agents cannot pre-close EMI accounts." };
          const view = accountView(get().db, i.accountId);
          if (!view) return { ok: false, error: "EMI account not found." };
          if (view.status === "Cancelled") return { ok: false, error: "This EMI is cancelled." };
          if (view.outstanding <= 0) return { ok: false, error: "This EMI is already fully paid." };
          const discount = Math.round(i.discount || 0);
          if (discount < 0) return { ok: false, error: "Discount cannot be negative." };
          if (discount >= view.outstanding) return { ok: false, error: `Discount must be less than the balance of ${money(view.outstanding)}.` };
          if (discount > 0 && !i.discountReason.trim()) return { ok: false, error: "Enter the reason for the discount." };
          const settle = view.outstanding - discount;
          const note = `Pre-closure settlement${discount ? ` (discount ${money(discount)} – ${i.discountReason.trim()})` : ""}`;
          const r = get().recordPayment({ ...i, amount: settle, remarks: i.remarks.trim() ? `${note}. ${i.remarks.trim()}` : note });
          if (!r.ok) return r;
          mutate((db, uid) => {
            const a = byId(db.accounts, i.accountId)!;
            a.closure = { type: "Preclosed", at: r.id.at, by: uid, reason: i.discountReason.trim(), discount, paymentId: r.id.id };
            log(db, uid, { action: "Pre-closed EMI account", category: "EMI", record: a.id, link: `/accounts/view?id=${encodeURIComponent(a.id)}`, prev: `Outstanding ${money(view.outstanding)}`, next: `Settled ${money(settle)}${discount ? ` · discount ${money(discount)}` : ""}` });
            return a.id;
          });
          return r;
        },

        /* ---------------- payments ---------------- */
        recordPayment(i) {
          if (get().usedTokens.includes(i.token)) return { ok: false, error: "This payment was already submitted (duplicate submission blocked)." };
          const user = me();
          if (!user) return { ok: false, error: "Not logged in." };
          const r = mutate<Payment>((db, uid) => {
            const view = accountView(get().db, i.accountId);
            if (!view) return { error: "EMI account not found." };
            if (view.status === "Cancelled") return { error: "Payments cannot be recorded on a cancelled account." };
            if (view.outstanding <= 0) return { error: "This account is already fully paid." };
            if (!(i.amount > 0)) return { error: "Enter a valid amount." };
            if (i.amount > view.outstanding) return { error: `Amount exceeds outstanding balance of ${money(view.outstanding)}.` };
            if (user.role === "Agent") {
              const ag = agentOfUser(db, uid);
              if (!ag || view.area.agentId !== ag.id) return { error: "You can only collect payments for customers in your assigned areas." };
            }
            const nid = nextId(db, "payment", "PAY-", 6);
            const at = nowISO();
            const p: Payment = {
              id: nid, receiptNo: `${db.settings.receipt.prefix}-${at.slice(0, 4)}-${pad(db.counters.payment, 6)}`, accountId: i.accountId,
              amount: Math.round(i.amount), method: i.method, reference: i.reference.trim(), remarks: i.remarks.trim(), collectorId: uid,
              mode: user.role === "Agent" ? "Field" : "Office", areaId: view.customer.areaId, at, status: "Completed",
              approval: { status: "Pending" },
            };
            db.payments.push(p);
            log(db, uid, { action: `Collected payment (${p.mode})`, category: "Payment", record: `${p.receiptNo} · ${p.accountId}`, link: `/receipts/view?id=${encodeURIComponent(p.id)}`, prev: `Outstanding ${money(view.outstanding)}`, next: `${money(p.amount)} · ${p.method} · Balance ${money(view.outstanding - p.amount)}` });
            return p;
          });
          if (r.ok) set({ usedTokens: [...get().usedTokens.slice(-200), i.token] });
          return r;
        },
        reversePayment(id, reason) {
          return mutate((db, uid) => {
            const u = byId(db.users, uid);
            if (u?.role !== "Admin") return { error: "Only administrators can reverse payments." };
            const p = byId(db.payments, id)!;
            if (p.status === "Reversed") return { error: "Payment already reversed." };
            p.status = "Reversed";
            p.reversal = { by: uid, at: nowISO(), reason, kind: "Reversed" };
            // reversing the settlement payment re-opens a pre-closed EMI
            const acc = byId(db.accounts, p.accountId);
            if (acc?.closure?.paymentId === id) delete acc.closure;
            log(db, uid, { action: "Reversed payment", category: "Payment", record: `${p.receiptNo} · ${p.accountId}`, link: `/receipts/view?id=${encodeURIComponent(p.id)}`, prev: `Completed · ${money(p.amount)}`, next: `Reversed – ${reason}` });
            return id;
          });
        },

        /* ---------------- collection approval ---------------- */
        approvePayments(ids) {
          return mutate((db, uid) => {
            const u = byId(db.users, uid);
            if (!allowed(db, u, "approvals", "edit")) return { error: "You do not have permission to approve collections." };
            const list = db.payments.filter((p) => ids.includes(p.id) && p.status === "Completed" && p.approval?.status === "Pending");
            if (!list.length) return { error: "Nothing to approve – these collections were already handled." };
            const at = nowISO();
            list.forEach((p) => { p.approval = { status: "Approved", by: uid, at }; });
            const names = [...new Set(list.map((p) => byId(db.users, p.collectorId)?.name || p.collectorId))].join(", ");
            log(db, uid, { action: "Approved collections", category: "Payment", record: list.length === 1 ? `${list[0].receiptNo} · ${list[0].accountId}` : `${list.length} receipts · ${names}`, link: "/approvals", next: money(sum(list, (p) => p.amount)) });
            return list.length;
          });
        },
        rejectPayment(id, reason) {
          return mutate((db, uid) => {
            const u = byId(db.users, uid);
            if (!allowed(db, u, "approvals", "edit")) return { error: "You do not have permission to reject collections." };
            if (!reason.trim()) return { error: "Enter the reason for rejecting." };
            const p = byId(db.payments, id);
            if (!p) return { error: "Collection not found." };
            if (p.status !== "Completed" || p.approval?.status !== "Pending") return { error: "Only collections awaiting approval can be rejected." };
            const at = nowISO();
            p.status = "Reversed";
            p.reversal = { by: uid, at, reason: reason.trim(), kind: "Rejected" };
            p.approval = { status: "Rejected", by: uid, at, reason: reason.trim() };
            const acc = byId(db.accounts, p.accountId);
            if (acc?.closure?.paymentId === id) delete acc.closure;
            log(db, uid, { action: "Rejected collection", category: "Payment", record: `${p.receiptNo} · ${p.accountId}`, link: `/receipts/view?id=${encodeURIComponent(p.id)}`, prev: `Awaiting approval · ${money(p.amount)}`, next: `Rejected – ${reason.trim()}` });
            if (p.collectorId !== uid) notify(db, { type: "Collection Rejected", channel: "In-app", recipient: byId(db.users, p.collectorId)?.name || "", recipientUserId: p.collectorId, sentBy: uid, message: `Your collection ${p.receiptNo} of ${money(p.amount)} was rejected: ${reason.trim()}. The amount has been reverted on the EMI.`, status: "Unread", link: `/receipts/view?id=${encodeURIComponent(p.id)}` });
            return id;
          });
        },
        reportPayment(id, reason) {
          return mutate((db, uid) => {
            const u = byId(db.users, uid);
            const p = byId(db.payments, id);
            if (!p) return { error: "Collection not found." };
            const may = p.collectorId === uid || u?.role === "Office" || u?.role === "Admin" || allowed(db, u, "approvals", "view");
            if (!may) return { error: "You can report only your own collections." };
            if (p.status !== "Completed") return { error: "This collection is already reverted." };
            if (p.report && !p.report.outcome) return { error: "This collection is already reported." };
            if (!reason.trim()) return { error: "Describe what is wrong with this collection." };
            p.report = { by: uid, at: nowISO(), reason: reason.trim() };
            log(db, uid, { action: "Reported wrong collection", category: "Payment", record: `${p.receiptNo} · ${p.accountId}`, link: `/receipts/view?id=${encodeURIComponent(p.id)}`, next: reason.trim() });
            approvers(db, uid).forEach((a) => notify(db, { type: "Collection Reported", channel: "In-app", recipient: a.name, recipientUserId: a.id, sentBy: uid, message: `${u?.name} reported ${p.receiptNo} (${money(p.amount)}) as a wrong collection: ${reason.trim()}`, status: "Unread", link: "/approvals?tab=reported" }));
            return id;
          });
        },
        cancelPayment(id, reason) {
          return mutate((db, uid) => {
            const u = byId(db.users, uid);
            if (!allowed(db, u, "approvals", "edit")) return { error: "You do not have permission to cancel collections." };
            if (!reason.trim()) return { error: "Enter the reason for cancelling." };
            const p = byId(db.payments, id);
            if (!p) return { error: "Collection not found." };
            if (p.status !== "Completed") return { error: "This collection is already reverted." };
            const at = nowISO();
            p.status = "Reversed";
            p.reversal = { by: uid, at, reason: reason.trim(), kind: "Cancelled" };
            if (p.report && !p.report.outcome) Object.assign(p.report, { outcome: "Cancelled", outcomeBy: uid, outcomeAt: at, note: reason.trim() });
            const acc = byId(db.accounts, p.accountId);
            if (acc?.closure?.paymentId === id) delete acc.closure;
            log(db, uid, { action: "Cancelled collection", category: "Payment", record: `${p.receiptNo} · ${p.accountId}`, link: `/receipts/view?id=${encodeURIComponent(p.id)}`, prev: money(p.amount), next: `Cancelled – ${reason.trim()}` });
            const tell = new Set([p.collectorId, p.report?.by].filter((x): x is string => !!x && x !== uid));
            tell.forEach((t) => notify(db, { type: "Collection Cancelled", channel: "In-app", recipient: byId(db.users, t)?.name || "", recipientUserId: t, sentBy: uid, message: `Collection ${p.receiptNo} of ${money(p.amount)} was cancelled: ${reason.trim()}. The amount has been reverted on the EMI.`, status: "Unread", link: `/receipts/view?id=${encodeURIComponent(p.id)}` }));
            return id;
          });
        },
        deletePayment(id) {
          return mutate((db, uid) => {
            const u = byId(db.users, uid);
            if (!allowed(db, u, "approvals", "delete")) return { error: "You do not have permission to delete collections." };
            const p = byId(db.payments, id);
            if (!p) return { error: "Collection not found." };
            db.payments = db.payments.filter((x) => x.id !== id);
            const acc = byId(db.accounts, p.accountId);
            if (acc?.closure?.paymentId === id) delete acc.closure;
            log(db, uid, { action: "Deleted collection", category: "Payment", record: `${p.receiptNo} · ${p.accountId}`, link: `/accounts/view?id=${encodeURIComponent(p.accountId)}`, prev: `${money(p.amount)} · ${p.method} · collected by ${byId(db.users, p.collectorId)?.name || p.collectorId}`, next: p.report?.reason ? `Deleted – reported: ${p.report.reason}` : "Deleted" });
            const tell = new Set([p.collectorId, p.report?.by].filter((x): x is string => !!x && x !== uid));
            tell.forEach((t) => notify(db, { type: "Collection Cancelled", channel: "In-app", recipient: byId(db.users, t)?.name || "", recipientUserId: t, sentBy: uid, message: `Collection ${p.receiptNo} of ${money(p.amount)} was deleted by ${u?.name}. The amount has been reverted on the EMI.`, status: "Unread", link: `/accounts/view?id=${encodeURIComponent(p.accountId)}` }));
            return id;
          });
        },
        dismissReport(id, note) {
          return mutate((db, uid) => {
            const u = byId(db.users, uid);
            if (!allowed(db, u, "approvals", "edit")) return { error: "You do not have permission to handle reports." };
            const p = byId(db.payments, id);
            if (!p?.report || p.report.outcome) return { error: "There is no open report on this collection." };
            Object.assign(p.report, { outcome: "Dismissed", outcomeBy: uid, outcomeAt: nowISO(), note: note.trim() });
            log(db, uid, { action: "Dismissed collection report", category: "Payment", record: `${p.receiptNo} · ${p.accountId}`, link: `/receipts/view?id=${encodeURIComponent(p.id)}`, prev: p.report.reason, next: note.trim() || "Collection is correct" });
            if (p.report.by !== uid) notify(db, { type: "Report Dismissed", channel: "In-app", recipient: byId(db.users, p.report.by)?.name || "", recipientUserId: p.report.by, sentBy: uid, message: `Your report on ${p.receiptNo} was reviewed: the collection stays as it is.${note.trim() ? ` Note: ${note.trim()}` : ""}`, status: "Unread", link: `/receipts/view?id=${encodeURIComponent(p.id)}` });
            return id;
          });
        },

        /* ---------------- users & roles ---------------- */
        saveUser(u, id) {
          return mutate((db, uid) => {
            if (db.users.some((x) => !x.deletedAt && x.username.toLowerCase() === u.username.toLowerCase() && x.id !== id)) return { error: "Username already taken." };
            // the role decides the kind of user
            const role = db.roles.find((r) => r.id === (u.roleId || u.role));
            if (!role) return { error: "Select a role." };
            u = { ...u, roleId: role.id, role: role.kind };
            const roleName = (rid?: string) => db.roles.find((r) => r.id === rid)?.name || rid || "";
            if (id) {
              const cur = byId(db.users, id)!;
              if (cur.agentId && role.kind !== "Agent") return { error: "This user has a collection agent profile – give them a role that works like a collection agent." };
              if (id === uid && cur.role === "Admin" && role.kind !== "Admin") return { error: "You cannot remove your own administrator access." };
              const prevRole = cur.roleId || cur.role;
              Object.assign(cur, u);
              if (role.kind === "Agent" && !cur.agentId) {
                const aid = nextId(db, "agent", "AG");
                db.agents.push({ id: aid, userId: id, name: u.name, mobile: u.mobile, address: "", joinDate: today(), status: u.status });
                cur.agentId = aid;
              }
              const ag = db.agents.find((a) => a.userId === id);
              if (ag) Object.assign(ag, { name: u.name, mobile: u.mobile });
              log(db, uid, { action: "Updated user", category: "User", record: `${u.username} · ${u.name}`, prev: prevRole !== role.id ? roleName(prevRole) : undefined, next: prevRole !== role.id ? role.name : undefined });
              return id;
            }
            const nid = nextId(db, "user", "U");
            const user: User = { ...u, id: nid, createdAt: nowISO(), password: tempPassword(), mustChangePassword: true };
            if (u.role === "Agent" && !u.agentId) {
              const aid = nextId(db, "agent", "AG");
              db.agents.push({ id: aid, userId: nid, name: u.name, mobile: u.mobile, address: "", joinDate: today(), status: u.status });
              user.agentId = aid;
            }
            db.users.push(user);
            log(db, uid, { action: "Created user", category: "User", record: `${u.username} · ${u.name}`, next: role.name });
            return nid;
          });
        },
        setUserStatus(id, status) {
          return mutate((db, uid) => {
            if (id === uid) return { error: "You cannot deactivate your own account." };
            const u = byId(db.users, id)!;
            const ag = db.agents.find((a) => a.userId === id);
            if (ag && status === "Inactive") { const err = agentDeactivateError(db, ag.id); if (err) return { error: err }; }
            log(db, uid, { action: status === "Active" ? "Activated user" : "Deactivated user", category: "User", record: `${u.username} · ${u.name}`, prev: u.status, next: status });
            u.status = status;
            if (ag) ag.status = status;
            return id;
          });
        },
        resetPassword(id) {
          return mutate((db, uid) => {
            const u = byId(db.users, id)!;
            const temp = tempPassword();
            u.password = temp; u.mustChangePassword = true;
            log(db, uid, { action: "Reset user password", category: "User", record: `${u.username} · ${u.name}` });
            return temp;
          });
        },
        saveAgent(a, id) {
          return mutate((db, uid) => {
            if (id) {
              const cur = byId(db.agents, id)!;
              if (a.status === "Inactive" && cur.status === "Active") { const err = agentDeactivateError(db, id); if (err) return { error: err }; }
              Object.assign(cur, { name: a.name, mobile: a.mobile, address: a.address, joinDate: a.joinDate, status: a.status });
              const u = byId(db.users, cur.userId);
              if (u) Object.assign(u, { name: a.name, mobile: a.mobile, username: a.username, status: a.status });
              log(db, uid, { action: "Updated collection agent", category: "User", record: `${id} · ${a.name}` });
              return id;
            }
            if (db.users.some((x) => !x.deletedAt && x.username.toLowerCase() === a.username.toLowerCase())) return { error: "Username already taken." };
            const userId = nextId(db, "user", "U");
            const aid = nextId(db, "agent", "AG");
            db.users.push({ id: userId, name: a.name, username: a.username, role: "Agent", agentId: aid, mobile: a.mobile, email: "", status: a.status, createdAt: nowISO(), password: tempPassword(), mustChangePassword: true });
            db.agents.push({ id: aid, userId, name: a.name, mobile: a.mobile, address: a.address, joinDate: a.joinDate, status: a.status });
            log(db, uid, { action: "Created collection agent", category: "User", record: `${aid} · ${a.name}`, next: `Login: ${a.username}` });
            return aid;
          });
        },
        deleteUser(id) {
          return mutate((db, uid) => {
            const u = byId(db.users, id);
            if (!u || u.deletedAt) return { error: "User not found." };
            if (id === uid) return { error: "You cannot delete your own account." };
            if (u.role === "Admin" && !db.users.some((x) => x.id !== id && !x.deletedAt && x.status === "Active" && x.role === "Admin")) return { error: "This is the last active administrator – it cannot be deleted." };
            const ag = db.agents.find((a) => a.userId === id);
            if (ag) { const err = agentDeactivateError(db, ag.id); if (err) return { error: err.replace("Cannot deactivate", "Cannot delete") }; ag.status = "Inactive"; }
            // kept as a hidden record so receipts and history still show who it was; the username is free again
            u.deletedAt = nowISO(); u.status = "Inactive"; u.password = undefined;
            const files = (u.proofs || []).map((p) => p.fileId);
            u.proofs = undefined; u.photo = undefined;
            if (files.length && typeof indexedDB !== "undefined") void import("./files").then((f) => f.deleteFiles(files)).catch(() => undefined);
            log(db, uid, { action: "Deleted user", category: "User", record: `${u.username} · ${u.name}` });
            return id;
          });
        },
        saveRole(r, id) {
          return mutate((db, uid) => {
            const name = r.name.trim();
            if (!name) return { error: "Role name is required." };
            if (db.roles.some((x) => x.name.toLowerCase() === name.toLowerCase() && x.id !== id)) return { error: `A role named "${name}" already exists.` };
            if (id) {
              const cur = db.roles.find((x) => x.id === id);
              if (!cur) return { error: "Role not found." };
              const inUse = db.users.some((u) => !u.deletedAt && (u.roleId || u.role) === id);
              if (cur.kind !== r.kind && (cur.builtIn || inUse)) return { error: cur.builtIn ? "A built-in role's type cannot be changed." : "Users have this role – its type cannot be changed. Move them to another role first." };
              const prev = cur.name;
              Object.assign(cur, { name, kind: r.kind, description: r.description.trim() });
              log(db, uid, { action: "Updated role", category: "Settings", record: name, prev: prev !== name ? prev : undefined, next: prev !== name ? name : undefined });
              return id;
            }
            const nid = nextId(db, "role", "R");
            db.roles.push({ id: nid, name, kind: r.kind, description: r.description.trim(), createdAt: nowISO() });
            // start from another role's permissions (default: the built-in role of the same type)
            const src = db.perms[r.copyFrom || r.kind] || noAccess();
            db.perms[nid] = Object.fromEntries(MODULES.map((m) => [m.key, [...(src[m.key] || [])]])) as typeof src;
            log(db, uid, { action: "Created role", category: "Settings", record: name, next: `Works like: ${r.kind}` });
            return nid;
          });
        },
        deleteRole(id) {
          return mutate((db, uid) => {
            const r = db.roles.find((x) => x.id === id);
            if (!r) return { error: "Role not found." };
            if (r.builtIn) return { error: "Built-in roles cannot be deleted." };
            const n = db.users.filter((u) => !u.deletedAt && (u.roleId || u.role) === id).length;
            if (n) return { error: `${n} user${n === 1 ? " has" : "s have"} this role. Move ${n === 1 ? "them" : "them"} to another role first.` };
            db.roles = db.roles.filter((x) => x.id !== id);
            delete db.perms[id];
            log(db, uid, { action: "Deleted role", category: "Settings", record: r.name });
            return id;
          });
        },
        setModulePerms(roleId, module, actions) {
          if (roleId === "Admin") return;
          mutate((db, uid) => {
            if (!db.perms[roleId]) return { error: "Role not found." };
            db.perms[roleId][module] = actions.length && !actions.includes("view") ? ["view", ...actions] : [...actions];
            log(db, uid, { action: "Changed role permission", category: "Settings", record: `${db.roles.find((r) => r.id === roleId)?.name || roleId} · ${module}`, next: actions.join(", ") || "No access" });
            return module;
          });
        },
        togglePerm(role, module, action) {
          if (role === "Admin") return;
          mutate((db, uid) => {
            if (!db.perms[role]) return { error: "Role not found." };
            const list = db.perms[role][module] || [];
            const on = list.includes(action);
            db.perms[role][module] = on ? list.filter((x) => x !== action) : [...list, action];
            // "view" is required for any other action
            if (!on && action !== "view" && !db.perms[role][module].includes("view")) db.perms[role][module].push("view");
            if (on && action === "view") db.perms[role][module] = [];
            log(db, uid, { action: "Changed role permission", category: "Settings", record: `${db.roles.find((r) => r.id === role)?.name || role} · ${module}`, prev: on ? action : "—", next: on ? "—" : action });
            return module;
          });
        },

        /* ---------------- settings & notifications ---------------- */
        saveSettings(s, section) {
          mutate((db, uid) => {
            db.settings = s;
            log(db, uid, { action: "Updated settings", category: "Settings", record: section });
            return section;
          });
        },
        markNotification(id, status) {
          const db = clone(get().db);
          const n = byId(db.notifications, id);
          if (n) { n.status = status; set({ db }); }
        },
        markAllRead(userId) {
          const db = clone(get().db);
          db.notifications.forEach((n) => { if (n.recipientUserId === userId && n.status === "Unread") n.status = "Read"; });
          set({ db });
        },
        noteReminder(accountId, channel, recipient) {
          mutate((db, uid) => {
            log(db, uid, { action: "Sent payment reminder from phone", category: "Payment", record: `${accountId} · ${recipient}`, next: channel, link: `/accounts/view?id=${encodeURIComponent(accountId)}` });
            return accountId;
          });
        },
        sendNotifications(list, what) {
          return mutate((db, uid) => {
            if (!list.length) return { error: "No recipients." };
            list.forEach((n) => notify(db, { ...n, sentBy: uid }));
            log(db, uid, { action: "Sent notification", category: "Settings", record: what, next: `${list.length} recipient${list.length === 1 ? "" : "s"}`, link: "/notifications" });
            return list.length;
          });
        },
        sendNotification(n) {
          mutate((db, uid) => {
            notify(db, n);
            log(db, uid, { action: "Sent notification", category: "Settings", record: `${n.type} → ${n.recipient}`, next: n.channel });
            return "";
          });
        },
      };
    },
    {
      name: "emi-management",
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ db: s.db, session: s.session, usedTokens: s.usedTokens }),
      merge: (persisted, current) => {
        const p = persisted as Partial<Store> | undefined;
        if (!p?.db || p.db.version !== DB_VERSION) return current;
        applyPatches(p.db);
        let session = p.session || current.session;
        // "Remember me" off → session ends when the browser tab session ends
        if (typeof sessionStorage !== "undefined" && !session.remember && !sessionStorage.getItem("emi-session-alive")) session = { userId: null, remember: false };
        return { ...current, db: p.db, session, usedTokens: p.usedTokens || [] };
      },
    }
  )
);

/* ---------- convenience hooks ---------- */
export const useDB = () => useStore((s) => s.db);
export function useMe() {
  const db = useStore((s) => s.db);
  const uid = useStore((s) => s.session.userId);
  return byId(db.users, uid);
}
export function useCan() {
  const db = useStore((s) => s.db);
  const me = useMe();
  // permissions come from the user's role (custom roles have their own row; built-in users fall back to their kind)
  return (module: ModuleKey, action: PermAction = "view") => !!me && !!(db.perms[me.roleId || me.role] || db.perms[me.role])?.[module]?.includes(action);
}
