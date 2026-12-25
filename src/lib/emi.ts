/* EMI calculation engine. Interest method is configurable per plan – no single
   fixed formula is assumed. Every result carries a human-readable breakdown. */
import type { Frequency, Instalment, InterestMethod } from "./types";
import { addDays, addMonths, money, today } from "./utils";

export const METHOD_LABEL: Record<InterestMethod, string> = {
  FLAT_TOTAL: "Flat – % on financed amount (whole tenure)",
  FLAT_ANNUAL: "Flat – % per annum",
  FLAT_PER_EMI: "Flat – % per EMI (each instalment)",
  REDUCING: "Reducing balance (amortised)",
  NONE: "No interest (0%)",
  FIXED_AMOUNT: "Fixed interest amount (entered)",
};
/** methods a plan can be configured with (FIXED_AMOUNT is entered per account on the custom plan) */
export const PLAN_METHODS: InterestMethod[] = ["FLAT_TOTAL", "FLAT_ANNUAL", "FLAT_PER_EMI", "REDUCING", "NONE"];
export const METHOD_SHORT: Record<InterestMethod, string> = {
  FLAT_TOTAL: "Flat (tenure)",
  FLAT_ANNUAL: "Flat p.a.",
  FLAT_PER_EMI: "Flat per EMI",
  REDUCING: "Reducing",
  NONE: "Zero interest",
  FIXED_AMOUNT: "Fixed amount",
};

/** Highest interest % allowed for a method (a per-EMI rate applies to every instalment, so it is capped lower). */
export const maxRate = (m: InterestMethod) => (m === "FLAT_PER_EMI" ? 10 : 60);

export const periodsPerYear = (f: Frequency, customDays = 15) =>
  f === "Weekly" ? 52 : f === "Monthly" ? 12 : 365 / (customDays || 15);

export function tenureLabel(f: Frequency, n: number, customDays = 15) {
  if (f === "Weekly") return `${n} weeks`;
  if (f === "Monthly") return `${n} months`;
  return `${n} × ${customDays} days (~${Math.round((n * customDays) / 30)} months)`;
}
export const frequencyLabel = (f: Frequency, customDays = 15) => (f === "Custom" ? `Every ${customDays} days` : f);

export function dueDate(start: string, f: Frequency, k: number, customDays = 15) {
  if (f === "Weekly") return addDays(start, 7 * k);
  if (f === "Monthly") return addMonths(start, k);
  return addDays(start, (customDays || 15) * k);
}

export interface EmiInput {
  price: number;
  down: number;
  rate: number;
  method: InterestMethod;
  frequency: Frequency;
  n: number;
  customDays?: number;
  startDate?: string;
  /** round the instalment to the nearest ₹roundTo (e.g. 50: 1,220 → 1,200 · 1,240 → 1,250 · 1,280 → 1,300). Default ₹1. */
  roundTo?: number;
  /** FIXED_AMOUNT only: the interest in rupees */
  interestAmount?: number;
  /** date of the first instalment; later ones follow every period. Default: one period after startDate. */
  firstDue?: string;
}
export interface EmiResult {
  price: number;
  down: number;
  principal: number;
  rate: number;
  method: InterestMethod;
  frequency: Frequency;
  customDays: number;
  n: number;
  interest: number;
  total: number;
  inst: number;
  schedule: Instalment[];
  lines: [string, string][];
  firstDue: string;
  lastDue: string;
  tenure: string;
}

export function calcEMI(o: EmiInput): EmiResult {
  const price = Math.round(o.price || 0);
  const down = Math.round(o.down || 0);
  const P = Math.max(0, price - down);
  const n = Math.max(1, Math.floor(o.n || 1));
  const r = Number(o.rate) || 0;
  const cd = o.customDays || 15;
  const ppy = periodsPerYear(o.frequency, cd);
  const years = n / ppy;
  const start = o.startDate || today();
  // instalment k falls k periods after the start, or (k − 1) periods after a chosen first EMI date
  const due = (k: number) => (o.firstDue ? dueDate(o.firstDue, o.frequency, k - 1, cd) : dueDate(start, o.frequency, k, cd));
  const R = Math.max(1, Math.round(o.roundTo || 1));
  const roundInst = (x: number) => Math.round(x / R) * R;
  const schedule: Instalment[] = [];
  let lines: [string, string][] = [];
  let inst = 0;
  let interest = 0;

  if (o.method === "REDUCING" && r > 0) {
    const i = r / 100 / ppy;
    const emi = (P * i * Math.pow(1 + i, n)) / (Math.pow(1 + i, n) - 1);
    inst = Math.max(R, roundInst(emi));
    let bal = P;
    for (let k = 1; k <= n; k++) {
      const ip = Math.round(bal * i);
      const pp = k === n ? bal : Math.min(bal, inst - ip);
      bal -= pp;
      schedule.push({ no: k, due: due(k), amount: pp + ip, principal: pp, interest: ip });
    }
    interest = schedule.reduce((t, s) => t + s.interest, 0);
    lines = [
      ["Method", METHOD_LABEL.REDUCING],
      ["Periodic rate (i)", `${r}% ÷ ${Math.round(ppy * 100) / 100} periods = ${(i * 100).toFixed(4)}%`],
      ["Formula", "EMI = P × i × (1+i)ⁿ ÷ ((1+i)ⁿ − 1)"],
      ["EMI", `${money(P)} at ${(i * 100).toFixed(4)}% for ${n} periods = ${money(inst)}`],
      ["Total interest", `Sum of interest components = ${money(interest)}`],
    ];
  } else {
    if (o.method === "FLAT_TOTAL") {
      interest = Math.round((P * r) / 100);
      lines = [["Method", METHOD_LABEL.FLAT_TOTAL], ["Interest", `${money(P)} × ${r}% = ${money(interest)}`]];
    } else if (o.method === "FLAT_ANNUAL") {
      interest = Math.round(((P * r) / 100) * years);
      lines = [
        ["Method", METHOD_LABEL.FLAT_ANNUAL],
        ["Tenure in years", `${n} ÷ ${Math.round(ppy * 100) / 100} = ${years.toFixed(2)} yrs`],
        ["Interest", `${money(P)} × ${r}% × ${years.toFixed(2)} = ${money(interest)}`],
      ];
    } else if (o.method === "FLAT_PER_EMI") {
      const perInst = (P * r) / 100;
      interest = Math.round(perInst * n);
      lines = [
        ["Method", METHOD_LABEL.FLAT_PER_EMI],
        ["Interest per EMI", `${money(P)} × ${r}% = ${money(Math.round(perInst))}`],
        ["Interest", `${money(P)} × ${r}% × ${n} instalments = ${money(interest)}`],
      ];
    } else if (o.method === "FIXED_AMOUNT") {
      interest = Math.max(0, Math.round(o.interestAmount || 0));
      lines = [["Method", METHOD_LABEL.FIXED_AMOUNT], ["Interest", `Entered amount = ${money(interest)}${P ? ` (${(Math.round((interest / P) * 10000) / 100)}% of ${money(P)})` : ""}`]];
    } else {
      lines = [["Method", METHOD_LABEL.NONE], ["Interest", "No interest charged"]];
    }
    const exact = P + interest;
    inst = R > 1 ? roundInst(exact / n) : Math.round(exact / n);
    if (inst * n < P) inst = Math.ceil(P / n / R) * R; // never below the financed amount
    // rounded: all instalments equal and the interest absorbs the difference;
    // with no interest the customer is never charged extra – the final instalment settles the exact amount instead
    const equal = R > 1 && interest > 0 && o.method !== "FIXED_AMOUNT"; // an entered interest amount is kept exactly
    const total = equal ? inst * n : exact;
    const rawInst = exact / n;
    if (equal) interest = total - P;
    const pInst = Math.round(P / n);
    for (let k = 1; k <= n; k++) {
      const amt = k === n ? total - inst * (n - 1) : inst;
      const pp = k === n ? P - pInst * (n - 1) : pInst;
      schedule.push({ no: k, due: due(k), amount: amt, principal: pp, interest: amt - pp });
    }
    if (equal && Math.round(rawInst) !== inst) {
      lines.push(["Instalment", `(${money(P)} + ${money(exact - P)}) ÷ ${n} = ${money(Math.round(rawInst))}`]);
      lines.push(["Rounded", `To the nearest ${money(R)}: ${money(inst)} per instalment, total ${money(total)} (interest ${money(interest)})`]);
    } else lines.push(["Instalment", `(${money(P)} + ${money(interest)}) ÷ ${n} = ${money(inst)}`]);
  }
  const total = schedule.reduce((t, s) => t + s.amount, 0);
  if (schedule[schedule.length - 1].amount !== inst) {
    lines.push(["Rounding", `Final instalment adjusted to ${money(schedule[schedule.length - 1].amount)}`]);
  }
  // for an entered amount, the rate shown is the effective % of the financed amount
  const rate = o.method === "FIXED_AMOUNT" ? (P ? Math.round((interest / P) * 10000) / 100 : 0) : r;
  return {
    price, down, principal: P, rate, method: o.method, frequency: o.frequency, customDays: cd,
    n, interest, total, inst, schedule, lines,
    firstDue: schedule[0].due, lastDue: schedule[schedule.length - 1].due,
    tenure: tenureLabel(o.frequency, n, cd),
  };
}
