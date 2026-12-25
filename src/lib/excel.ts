/* Excel (.xlsx) report export: company name and report title on top, a plain bordered table
   and a bold totals row. ExcelJS is loaded only when exporting. */
import { useStore } from "./store";
import type { CsvCol } from "./utils";

export interface ExcelOptions {
  /** Report title shown under the company name, e.g. "EMI instalments due today" */
  title: string;
  /** Extra line under the title, e.g. the date range or filters applied */
  subtitle?: string;
}

const MONEY = /amount|price|outstanding|paid|collected|balance|interest|down payment|total|target|value|cost|emi\b|instalment amount|due\b|expected|pending|fee/i;
const NOT_MONEY = /no\b|no\.|count|emis\b|days|instalments\b|receipts\b|customers\b|accounts\b|areas\b|stock|qty|quantity|%|rate|id\b|mobile|tenure|instalment$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

const isMoneyCol = (label: string) => MONEY.test(label) && !NOT_MONEY.test(label);

function toCell(v: unknown): string | number | Date | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v === "number") return v;
  const s = String(v);
  if (DATE.test(s)) return new Date(`${s}T00:00:00Z`);
  if (DATETIME.test(s)) return new Date(`${s.length === 16 ? s + ":00" : s}Z`); // stored as local wall time → keep it as is
  return s;
}

export async function downloadExcel<T>(filename: string, cols: CsvCol<T>[], rows: T[], footer: (string | number)[] | undefined, opts: ExcelOptions) {
  const ExcelJS = (await import("exceljs")).default;
  const state = useStore.getState();
  const company = state.db.settings.company;

  const wb = new ExcelJS.Workbook();
  wb.creator = company.name;
  wb.created = new Date();
  const ws = wb.addWorksheet(opts.title.slice(0, 31).replace(/[\\/?*[\]:]/g, "-"), {
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  const n = Math.max(cols.length, 1);
  const lastCol = ws.getColumn(n).letter;
  const thin = { style: "thin" as const, color: { argb: "FF9CA3AF" } };
  const box = { top: thin, left: thin, bottom: thin, right: thin };

  // ---- heading: company name, report title ----
  ws.mergeCells(`A1:${lastCol}1`);
  ws.getCell("A1").value = company.name;
  ws.getCell("A1").font = { size: 14, bold: true };
  ws.mergeCells(`A2:${lastCol}2`);
  ws.getCell("A2").value = opts.subtitle ? `${opts.title} – ${opts.subtitle}` : opts.title;
  ws.getCell("A2").font = { size: 11, bold: true };

  // ---- simple bordered table (row 4 = header) ----
  const HEAD = 4;
  const money = cols.map((c) => (c.fmt ? c.fmt === "money" : isMoneyCol(c.label)));
  const data = rows.map((r) => cols.map((c) => toCell(c.value(r))));
  const numeric = cols.map((_, ci) => data.some((row) => typeof row[ci] === "number"));
  const header = ws.getRow(HEAD);
  cols.forEach((c, ci) => {
    const cell = header.getCell(ci + 1);
    cell.value = c.label;
    cell.font = { bold: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
    cell.border = box;
    cell.alignment = { vertical: "middle", horizontal: numeric[ci] ? "right" : "left", wrapText: true };
  });
  data.forEach((row, ri) => {
    const r = ws.getRow(HEAD + 1 + ri);
    row.forEach((v, ci) => {
      const cell = r.getCell(ci + 1);
      cell.value = v;
      cell.border = box;
      if (typeof v === "number") { cell.numFmt = money[ci] ? '"₹"#,##0' : Number.isInteger(v) ? "#,##0" : "#,##0.0#"; cell.alignment = { horizontal: "right" }; }
      else if (v instanceof Date) cell.numFmt = DATETIME.test(String(cols[ci].value(rows[ri]))) ? "dd-mm-yyyy hh:mm" : "dd-mm-yyyy";
      else cell.alignment = { vertical: "top" };
    });
  });
  if (!data.length) ws.getCell(`A${HEAD + 1}`).value = "No records";

  // ---- totals row: bold, larger font ----
  if (footer && data.length) {
    const tr = ws.getRow(HEAD + 1 + data.length);
    for (let ci = 0; ci < n; ci++) {
      const v = footer[ci];
      const cell = tr.getCell(ci + 1);
      cell.value = v === "" || v === undefined ? null : v;
      cell.font = { bold: true, size: 12 };
      cell.border = box;
      if (typeof v === "number") { cell.numFmt = money[ci] ? '"₹"#,##0' : "#,##0"; cell.alignment = { horizontal: "right" }; }
    }
  }

  // ---- column widths from content ----
  cols.forEach((c, ci) => {
    const longest = Math.max(c.label.length, ...data.slice(0, 500).map((row) => {
      const v = row[ci];
      if (v instanceof Date) return 16;
      if (typeof v === "number") return v.toLocaleString("en-IN").length + (money[ci] ? 2 : 0);
      return v ? String(v).length : 0;
    }), footer ? String(footer[ci] ?? "").length : 0);
    ws.getColumn(ci + 1).width = Math.min(Math.max(longest + 3, 8), 48);
  });

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename.replace(/\.csv$/i, ".xlsx");
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
