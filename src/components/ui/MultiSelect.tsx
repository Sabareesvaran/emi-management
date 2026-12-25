"use client";
/* Dropdown with checkboxes and an optional search box. An empty selection means "all". */
import { Check, ChevronDown, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { cx, match } from "@/lib/utils";

export interface MultiOption {
  value: string;
  label: string;
  /** secondary text, also searched (e.g. area code) */
  hint?: string;
}

export function MultiSelect({
  options, value, onChange, allLabel, noun, searchable = false, searchPlaceholder = "Search…", className,
}: {
  options: MultiOption[];
  value: string[];
  onChange: (v: string[]) => void;
  /** trigger text when nothing is selected, e.g. "All areas" */
  allLabel: string;
  /** plural used in the "3 areas selected" summary */
  noun: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  // close on outside click / Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const toggleOpen = () => {
    if (open) { setOpen(false); return; }
    setQ("");
    setOpen(true);
    if (searchable) requestAnimationFrame(() => searchRef.current?.focus());
  };

  const visible = useMemo(() => options.filter((o) => match(q, o.label, o.hint)), [options, q]);
  const selected = new Set(value);
  const toggle = (v: string) => onChange(selected.has(v) ? value.filter((x) => x !== v) : [...value, v]);
  const allVisibleSelected = visible.length > 0 && visible.every((o) => selected.has(o.value));
  const toggleVisible = () => {
    const vis = new Set(visible.map((o) => o.value));
    onChange(allVisibleSelected ? value.filter((v) => !vis.has(v)) : [...value, ...visible.map((o) => o.value).filter((v) => !selected.has(v))]);
  };

  const summary = value.length === 0 ? allLabel
    : value.length === 1 ? (options.find((o) => o.value === value[0])?.label ?? `1 ${noun}`)
    : `${value.length} ${noun} selected`;

  return (
    <div ref={rootRef} className={cx("relative", className)}>
      {/* looks like one input: the toggle button plus a separate clear button (buttons can't be nested) */}
      <div className={cx("input flex items-center p-0 focus-within:border-primary focus-within:ring-2 focus-within:ring-blue-100", open && "border-primary ring-2 ring-blue-100")}>
        <button type="button" onClick={toggleOpen} aria-haspopup="listbox" aria-expanded={open} aria-controls={listId}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-2 pl-3 pr-2 text-left outline-none">
          <span className={cx("min-w-0 flex-1 truncate", value.length === 0 && "text-slate-500")}>{summary}</span>
          {value.length > 1 && <span className="rounded-full bg-blue-100 px-1.5 text-xs font-semibold text-blue-700">{value.length}</span>}
          <ChevronDown size={16} className={cx("shrink-0 text-slate-400 transition", open && "rotate-180")} />
        </button>
        {value.length > 0 && (
          <button type="button" onClick={() => onChange([])} title={`Clear ${noun}`} aria-label={`Clear ${noun}`}
            className="mr-2 rounded p-0.5 text-slate-400 outline-none hover:bg-slate-100 hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-blue-200">
            <X size={14} />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 z-30 mt-1 w-full min-w-[240px] rounded-lg border border-slate-200 bg-white shadow-lg">
          {searchable && (
            <div className="border-b border-slate-100 p-2">
              <input ref={searchRef} className="input py-1.5" value={q} onChange={(e) => setQ(e.target.value)} placeholder={searchPlaceholder} aria-label={searchPlaceholder} />
            </div>
          )}
          <div className="flex items-center justify-between border-b border-slate-100 px-3 py-1.5 text-xs">
            <button type="button" onClick={toggleVisible} disabled={visible.length === 0} className="font-medium text-primary hover:underline disabled:opacity-40">
              {allVisibleSelected ? "Unselect" : "Select"} {q ? "matching" : "all"}
            </button>
            <button type="button" onClick={() => onChange([])} disabled={value.length === 0} className="text-slate-500 hover:text-slate-800 disabled:opacity-40">Clear</button>
          </div>
          <ul id={listId} role="listbox" aria-multiselectable="true" className="thin-scroll max-h-64 overflow-y-auto py-1">
            {visible.map((o) => {
              const on = selected.has(o.value);
              return (
                <li key={o.value} role="option" aria-selected={on}>
                  <button type="button" onClick={() => toggle(o.value)}
                    className={cx("flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm hover:bg-slate-50", on && "bg-blue-50/50")}>
                    <span className={cx("flex h-4 w-4 shrink-0 items-center justify-center rounded border", on ? "border-primary bg-primary text-white" : "border-slate-300 bg-white")}>
                      {on && <Check size={12} strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-slate-800">{o.label}</span>
                    {o.hint && <span className="shrink-0 text-xs text-slate-400">{o.hint}</span>}
                  </button>
                </li>
              );
            })}
            {visible.length === 0 && <li className="px-3 py-3 text-center text-sm text-slate-400">No matches</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
