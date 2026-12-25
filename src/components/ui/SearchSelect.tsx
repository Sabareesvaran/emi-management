"use client";
/* Single-choice dropdown with a search box – for long lists such as areas.
   Keyboard: ↑/↓ to move, Enter to pick, Esc to close. Options can be grouped under headings. */
import { Check, ChevronDown, Plus, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { cx, match } from "@/lib/utils";

export interface SearchOption {
  value: string;
  label: string;
  /** secondary text shown on the right, also searched (e.g. agent name) */
  hint?: string;
  /** group heading, also searched */
  group?: string;
  /** extra words to match that are not displayed (e.g. area code) */
  keywords?: string;
}

export function SearchSelect({
  options, value, onChange, placeholder = "Select…", searchPlaceholder = "Search…", invalid, className, ariaLabel, onCreate, createLabel = "Add new", hintBelow, compact,
}: {
  options: SearchOption[];
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  invalid?: boolean;
  className?: string;
  /** show each option's hint on a second line under its label (for long hints); the closed box then shows the label only */
  hintBelow?: boolean;
  /** slimmer box, to line up with compact filter selects */
  compact?: boolean;
  ariaLabel?: string;
  /** shows "+ Add new …" at the bottom of the list; gets the search text (to prefill the new item) */
  onCreate?: (query: string) => void;
  createLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const selected = options.find((o) => o.value === value);
  const visible = useMemo(() => options.filter((o) => match(q, o.label, o.hint, o.group, o.keywords)), [options, q]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // keep the highlighted option scrolled into view
  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const openList = () => {
    setQ("");
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
    requestAnimationFrame(() => searchRef.current?.focus());
  };
  const close = () => { setOpen(false); triggerRef.current?.focus(); };
  const pick = (v: string) => { onChange(v); close(); };

  const onSearchKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(visible.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); if (visible[active]) pick(visible[active].value); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "Tab") setOpen(false);
  };

  return (
    <div ref={rootRef} className={cx("relative", className)}>
      <button ref={triggerRef} type="button" aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} aria-label={ariaLabel}
        onClick={() => (open ? close() : openList())}
        onKeyDown={(e) => { if (!open && (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) { e.preventDefault(); openList(); } }}
        className={cx("input flex items-center gap-2 pr-2 text-left", compact && "!py-1.5", invalid && "invalid", open && "border-primary ring-2 ring-blue-100")}>
        <span className={cx("min-w-0 flex-1 truncate", !selected && "text-slate-400")}>{selected ? selected.label : placeholder}</span>
        {selected?.hint && !hintBelow && <span className="hidden shrink-0 truncate text-xs text-slate-400 sm:inline">{selected.hint}</span>}
        <ChevronDown size={16} className={cx("shrink-0 text-slate-400 transition", open && "rotate-180")} />
      </button>

      {open && (
        // preventDefault: inside a <label> (Field), a click here would otherwise re-click the trigger and reopen the list
        <div onClick={(e) => e.preventDefault()} className="absolute left-0 z-30 mt-1 w-full min-w-[260px] rounded-lg border border-slate-200 bg-white shadow-lg">
          <div className="relative border-b border-slate-100 p-2">
            <Search size={14} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input ref={searchRef} className="input py-1.5 pl-8" value={q} placeholder={searchPlaceholder} aria-label={searchPlaceholder}
              role="combobox" aria-expanded aria-controls={listId} aria-activedescendant={visible[active] ? `${listId}-${active}` : undefined}
              onChange={(e) => { setQ(e.target.value); setActive(0); }} onKeyDown={onSearchKey} />
          </div>
          <ul ref={listRef} id={listId} role="listbox" className="thin-scroll max-h-72 overflow-y-auto py-1">
            {visible.map((o, i) => {
              const showGroup = o.group && o.group !== visible[i - 1]?.group;
              const on = o.value === value;
              return (
                <li key={o.value} role="presentation">
                  {showGroup && <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{o.group}</div>}
                  <div id={`${listId}-${i}`} data-idx={i} role="option" aria-selected={on}
                    onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o.value)}
                    className={cx("flex cursor-pointer items-center gap-2 px-3 py-2 text-sm", i === active && "bg-blue-50", on && "font-medium text-primary")}>
                    <span className="w-4 shrink-0">{on && <Check size={14} />}</span>
                    {hintBelow ? (
                      <span className="min-w-0 flex-1"><span className="block truncate">{o.label}</span>{o.hint && <span className="block truncate text-xs font-normal text-slate-500">{o.hint}</span>}</span>
                    ) : (<>
                      <span className="min-w-0 flex-1 truncate">{o.label}</span>
                      {o.hint && <span className="shrink-0 text-xs text-slate-400">{o.hint}</span>}
                    </>)}
                  </div>
                </li>
              );
            })}
            {visible.length === 0 && <li className="px-3 py-4 text-center text-sm text-slate-400">No matches for “{q}”</li>}
          </ul>
          {onCreate && (
            <button type="button" onClick={() => { setOpen(false); onCreate(q.trim()); }}
              className="flex w-full items-center gap-2 border-t border-slate-100 px-3 py-2.5 text-left text-sm font-medium text-primary hover:bg-blue-50">
              <Plus size={15} /> {createLabel}{q.trim() && visible.length === 0 ? ` “${q.trim()}”` : ""}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
