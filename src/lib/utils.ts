/* Pure helpers: dates (ISO 'YYYY-MM-DD' local), money (₹, Indian grouping), strings, export. */

export const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/* ---------------- Dates ---------------- */
export function iso(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
/** 0 = Sunday … 6 = Saturday */
export const weekdayOf = (s: string) => parse(s).getDay();
export function parse(s: string) {
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}
export const today = () => iso(new Date());
export function addDays(s: string, n: number) {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}
export function addMonths(s: string, n: number) {
  const d = parse(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return iso(d);
}
/** a − b in days */
export const diffDays = (a: string, b: string) => Math.round((parse(a).getTime() - parse(b).getTime()) / 86400000);
export function nowISO() {
  const d = new Date();
  return `${iso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
export const dtISO = (date: string, h: number, m: number, s = 0) => `${date}T${pad(h)}:${pad(m)}:${pad(s)}`;

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function fmtDate(s?: string | null) {
  if (!s) return "—";
  const d = parse(s);
  return `${pad(d.getDate())} ${MON[d.getMonth()]} ${d.getFullYear()}`;
}
export function fmtShort(s: string) {
  const d = parse(s);
  return `${pad(d.getDate())} ${MON[d.getMonth()]}`;
}
export function fmtTime(dt?: string) {
  if (!dt || dt.length < 16) return "";
  let h = +dt.slice(11, 13);
  const m = dt.slice(14, 16);
  const ap = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${pad(h)}:${m} ${ap}`;
}
export const fmtDT = (dt?: string | null) => (dt ? `${fmtDate(dt)}, ${fmtTime(dt)}` : "—");
export const dow = (s: string) => DOW[parse(s).getDay()];
export function relDays(s: string) {
  const n = diffDays(s, today());
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  return n > 0 ? `in ${n} days` : `${Math.abs(n)} days ago`;
}
export function weekStart(s: string) {
  const d = parse(s);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d);
}
export const monthStart = (s: string) => s.slice(0, 8) + "01";
export const inRange = (s: string, from: string, to: string) => {
  const d = s.slice(0, 10);
  return d >= from && d <= to;
};

export type RangePreset = "all" | "today" | "yesterday" | "week" | "month" | "last30" | "custom";
export interface DateRange { from: string; to: string; label: string }
export function getRange(preset: RangePreset, custom?: { from: string; to: string }): DateRange {
  const t = today();
  switch (preset) {
    case "all": return { from: "0000-01-01", to: "9999-12-31", label: "All dates" };
    case "yesterday": return { from: addDays(t, -1), to: addDays(t, -1), label: "Yesterday" };
    case "week": return { from: weekStart(t), to: t, label: "This week" };
    case "month": return { from: monthStart(t), to: t, label: "This month" };
    case "last30": return { from: addDays(t, -29), to: t, label: "Last 30 days" };
    case "custom": {
      const from = custom?.from || t, to = custom?.to || t;
      return { from, to, label: `${fmtDate(from)} – ${fmtDate(to)}` };
    }
    default: return { from: t, to: t, label: "Today" };
  }
}
export function eachDay(from: string, to: string) {
  const out: string[] = [];
  let d = from;
  while (d <= to && out.length < 400) { out.push(d); d = addDays(d, 1); }
  return out;
}

/* ---------------- Numbers ---------------- */
export function money(n: number | undefined | null) {
  const v = Math.round(Number(n) || 0);
  return (v < 0 ? "-" : "") + "₹" + Math.abs(v).toLocaleString("en-IN");
}
export function moneyShort(n: number) {
  const v = Number(n) || 0, a = Math.abs(v);
  const t = (x: number, d: number) => x.toFixed(d).replace(/\.?0+$/, "");
  if (a >= 1e7) return `₹${t(v / 1e7, 2)} Cr`;
  if (a >= 1e5) return `₹${t(v / 1e5, 2)} L`;
  if (a >= 1e3) return `₹${t(v / 1e3, 1)}K`;
  return money(v);
}
export const num = (n: number) => (Number(n) || 0).toLocaleString("en-IN");
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
export const sum = <T,>(arr: T[], fn: (x: T) => number) => arr.reduce((t, x) => t + fn(x), 0);
export function groupBy<T>(arr: T[], fn: (x: T) => string) {
  const m: Record<string, T[]> = {};
  arr.forEach((x) => { const k = fn(x); (m[k] ||= []).push(x); });
  return m;
}

/* ---------------- Strings ---------------- */
export const initials = (name: string) =>
  String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
export function phone(m?: string) {
  const s = String(m || "").replace(/\D/g, "");
  return s.length === 10 ? `+91 ${s.slice(0, 5)} ${s.slice(5)}` : m || "—";
}
export function match(q: string, ...fields: unknown[]) {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return fields.some((f) => String(f ?? "").toLowerCase().includes(s));
}
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/* ---------- KYC numbers ---------- */
// Verhoeff checksum tables – the last digit of every Aadhaar number is a Verhoeff check digit
const VD = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
const VP = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
/** 12 digits, does not start with 0 or 1, valid Verhoeff check digit. */
export function isValidAadhaar(n: string) {
  if (!/^[2-9]\d{11}$/.test(n)) return false;
  let c = 0;
  n.split("").reverse().forEach((d, i) => { c = VD[c][VP[i % 8][+d]]; });
  return c === 0;
}
/** Verhoeff check digit for the first 11 digits of an Aadhaar number. */
export function aadhaarCheckDigit(first11: string) {
  let c = 0;
  (first11 + "0").split("").reverse().forEach((d, i) => { c = VD[c][VP[i % 8][+d]]; });
  return String([0, 4, 3, 2, 1, 5, 6, 7, 8, 9][c]);
}
/** "XXXX XXXX 1234" – the only form Aadhaar is displayed or exported in. */
export const maskAadhaar = (n?: string) => (n ? `XXXX XXXX ${n.slice(-4)}` : "");
/** PAN format: 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F). */
export const isValidPan = (p: string) => /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(p);

export interface AddressParts { doorNo: string; street: string; landmark?: string; town: string; taluk: string; district: string; pincode?: string }
/** One-line postal address, e.g. "14, Adivaram Main Road, Palani, Palani Taluk, Dindigul – 624601".
    The landmark is not part of it; screens show it separately. */
export function formatAddress(a: AddressParts) {
  const parts = [a.doorNo, a.street, a.town, a.taluk && `${a.taluk} Taluk`, a.district].map((x) => x?.trim()).filter(Boolean);
  return parts.join(", ") + (a.pincode?.trim() ? ` – ${a.pincode.trim()}` : "");
}

/* ---------------- Deterministic RNG (seed data) ---------------- */
export function rng(seed: number) {
  let a = seed >>> 0;
  const f = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Object.assign(f, {
    int: (lo: number, hi: number) => lo + Math.floor(f() * (hi - lo + 1)),
    pick: <T,>(arr: T[]) => arr[Math.floor(f() * arr.length)],
  });
}

/* ---------------- Export (see lib/excel.ts) ---------------- */
export interface CsvCol<T> {
  label: string; value: (r: T) => string | number | undefined | null;
  /** Excel number format; guessed from the label when omitted */
  fmt?: "money" | "num";
}
