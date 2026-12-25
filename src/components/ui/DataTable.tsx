"use client";
/* Generic sortable, paginated table. Scrolls horizontally on small screens. */
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useViewState } from "@/lib/nav";
import { cx } from "@/lib/utils";
import { Empty } from "./index";

export interface Column<T> {
  key: string;
  label: ReactNode;
  render?: (r: T) => ReactNode;
  /** value used for sorting (defaults to r[key]) */
  sort?: (r: T) => string | number;
  align?: "left" | "right" | "center";
  className?: string;
  hideOnMobile?: boolean;
  /** keep this column pinned to the right edge while the rest scrolls horizontally */
  stickyRight?: boolean;
}

export function DataTable<T>({
  columns, rows, rowKey, pageSize = 10, empty, onRowClick, footer, initialSort, dense, highlight,
}: {
  columns: Column<T>[]; rows: T[]; rowKey: (r: T) => string; pageSize?: number; empty?: ReactNode;
  onRowClick?: (r: T) => void; footer?: ReactNode; initialSort?: { key: string; dir: "asc" | "desc" }; dense?: boolean;
  highlight?: (r: T) => string | false | undefined;
}) {
  // sort and page are remembered for the page, so coming back shows the same rows
  const tableKey = `table:${columns.map((c) => c.key).join(",")}`;
  const [sort, setSort] = useViewState(`${tableKey}:sort`, initialSort);
  const [page, setPage] = useViewState(`${tableKey}:page`, 0);
  // reset to the first page whenever the filtered row count changes
  const [seenLen, setSeenLen] = useState(rows.length);
  if (seenLen !== rows.length) { setSeenLen(rows.length); setPage(0); }

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    const get = col?.sort || ((r: T) => (r as Record<string, unknown>)[sort.key] as string | number);
    return [...rows].sort((a, b) => {
      const x = get(a), y = get(b);
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""), "en", { numeric: true });
      return sort.dir === "asc" ? c : -c;
    });
  }, [rows, sort, columns]);

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const p = Math.min(page, pages - 1);
  const view = sorted.slice(p * pageSize, p * pageSize + pageSize);
  const pad = dense ? "px-3 py-2" : "px-4 py-3";

  /* Right-pinned columns: each one's `right` offset is the total width of the pinned columns after it. */
  const tableRef = useRef<HTMLTableElement>(null);
  const thRefs = useRef<Record<string, HTMLTableCellElement | null>>({});
  const [offsets, setOffsets] = useState<Record<string, number>>({});
  const stickyKeys = columns.filter((c) => c.stickyRight).map((c) => c.key);
  const firstSticky = stickyKeys[0];
  const stickySig = stickyKeys.join("|");
  useLayoutEffect(() => {
    if (!stickySig || !tableRef.current) return;
    const keys = stickySig.split("|");
    const measure = () => {
      const next: Record<string, number> = {};
      let acc = 0;
      for (let i = keys.length - 1; i >= 0; i--) {
        next[keys[i]] = acc;
        acc += thRefs.current[keys[i]]?.offsetWidth || 0;
      }
      setOffsets((prev) => (keys.every((k) => prev[k] === next[k]) ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(tableRef.current);
    return () => ro.disconnect();
  }, [stickySig]);
  const stickyStyle = (c: Column<T>): CSSProperties | undefined => (c.stickyRight ? { right: offsets[c.key] ?? 0 } : undefined);
  // soft shadow on the left edge of the pinned block, so scrolled content visibly slides underneath
  const stickyCls = (c: Column<T>) => c.stickyRight && cx("sticky z-[1]", c.key === firstSticky && "shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.18)]");

  return (
    <div>
      <div className="thin-scroll overflow-x-auto">
        <table ref={tableRef} className="w-full min-w-max text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              {columns.map((c) => (
                <th key={c.key} ref={c.stickyRight ? (el) => { thRefs.current[c.key] = el; } : undefined} style={stickyStyle(c)}
                  className={cx(pad, "select-none whitespace-nowrap", c.align === "right" && "text-right", c.align === "center" && "text-center", c.hideOnMobile && "hidden md:table-cell", stickyCls(c), c.stickyRight && "bg-slate-50")}>
                  {c.key.startsWith("_") ? c.label : (
                    <button type="button" className="inline-flex items-center gap-1 uppercase hover:text-slate-800"
                      onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === "asc" ? "desc" : "asc" } : { key: c.key, dir: "asc" }))}>
                      {c.label}
                      {sort?.key === c.key && (sort.dir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.map((r) => {
              const hl = highlight?.(r);
              return (
                <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined}
                  className={cx("group border-b border-slate-100 last:border-0", onRowClick && "cursor-pointer hover:bg-blue-50/40", hl || "hover:bg-slate-50/60")}>
                  {columns.map((c) => (
                    <td key={c.key} style={stickyStyle(c)}
                      className={cx(pad, "whitespace-nowrap text-slate-700", c.align === "right" && "text-right tabular-nums", c.align === "center" && "text-center", c.hideOnMobile && "hidden md:table-cell", stickyCls(c), c.stickyRight && "bg-white", c.className)}>
                      {/* pinned cells need an opaque background; this layer re-applies the row's tint / hover colour on top of it */}
                      {c.stickyRight && <span aria-hidden className={cx("pointer-events-none absolute inset-0 -z-10", hl, onRowClick && "group-hover:bg-blue-50/40", !hl && "group-hover:bg-slate-50/60")} />}
                      {c.render ? c.render(r) : String((r as Record<string, unknown>)[c.key] ?? "")}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          {footer && view.length > 0 && <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold">{footer}</tfoot>}
        </table>
        {rows.length === 0 && (empty || <Empty />)}
      </div>
      {sorted.length > pageSize && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
          <span>Showing {p * pageSize + 1}–{Math.min(sorted.length, (p + 1) * pageSize)} of {sorted.length}</span>
          <div className="flex items-center gap-1">
            <button type="button" disabled={p === 0} onClick={() => setPage(p - 1)} className="rounded-md border border-slate-200 p-1.5 hover:bg-slate-50 disabled:opacity-40" aria-label="Previous page"><ChevronLeft size={14} /></button>
            <span className="px-2">Page {p + 1} of {pages}</span>
            <button type="button" disabled={p >= pages - 1} onClick={() => setPage(p + 1)} className="rounded-md border border-slate-200 p-1.5 hover:bg-slate-50 disabled:opacity-40" aria-label="Next page"><ChevronRight size={14} /></button>
          </div>
        </div>
      )}
    </div>
  );
}
