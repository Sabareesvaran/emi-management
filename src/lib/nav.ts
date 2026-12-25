"use client";
/* In-app navigation memory, kept for the browser tab (sessionStorage):
   - the trail: the pages the user walked through, so "Back" returns to the page they came from
     (a customer, an EMI account, the dashboard …) instead of a fixed parent list;
   - view state: search text, filters, tabs and table page of each page, so returning to it
     shows it exactly as it was left. */
import { usePathname } from "next/navigation";
import { useCallback, useState, useSyncExternalStore, type SetStateAction } from "react";

export type TrailEntry = { url: string; title?: string; y?: number };

const TRAIL_KEY = "nav-trail";
const MAX = 30;
const EMPTY: TrailEntry[] = [];
let trail: TrailEntry[] | null = null;
const titles = new Map<string, string>(); // page titles reported by PageHeader, by URL
const listeners = new Set<() => void>();

const load = (): TrailEntry[] => {
  if (trail) return trail;
  try { trail = JSON.parse(sessionStorage.getItem(TRAIL_KEY) || "[]"); } catch { trail = []; }
  if (!Array.isArray(trail)) trail = [];
  return trail!;
};
const save = (t: TrailEntry[]) => {
  trail = t;
  try { sessionStorage.setItem(TRAIL_KEY, JSON.stringify(t)); } catch { /* storage full or blocked */ }
  listeners.forEach((l) => l());
};
/** The page a URL shows: its path, plus the record id for detail pages (/customers/view?id=…). */
const pathOf = (url: string) => {
  const [p, q] = url.split("?");
  const id = new URLSearchParams(q || "").get("id");
  return id ? `${p}?id=${id}` : p;
};
/** A menu page (/customers, /dashboard …) starts a new trail. */
const isRoot = (url: string) => !url.includes("?") && pathOf(url).split("/").filter(Boolean).length <= 1;
/** Create / edit / duplicate forms are left out of the trail once left: Back never reopens a finished form. */
const isForm = (url: string) => /\/(new|edit)(\/|$|\?)/.test(url) || /[?&]copy=/.test(url);

/** Record a page visit. Returns the scroll position to restore when the visit goes back to a page in the trail. */
export function visit(url: string): number | undefined {
  let t = load().slice();
  const at = t.findIndex((e) => e.url === url);
  if (at >= 0) {
    // going back (by Back, the browser, or a link) to a page already in the trail: drop what came after it
    const y = t[at].y;
    t = t.slice(0, at + 1);
    save(t);
    return y;
  }
  if (isRoot(url)) t = [];
  else {
    const top = t[t.length - 1];
    // a finished form, or the same page with other ?options, is replaced rather than stacked
    if (top && (isForm(top.url) || pathOf(top.url) === pathOf(url))) t.pop();
  }
  t.push({ url, title: titles.get(url) });
  save(t.slice(-MAX));
  return undefined;
}

/** Remember how far the current page is scrolled (called just before the user clicks away). */
export function rememberScroll(url: string, y: number) {
  const t = load();
  const top = t[t.length - 1];
  if (top && top.url === url && top.y !== y) save([...t.slice(0, -1), { ...top, y }]);
}

/** PageHeader reports the page's title so the next page can say "Back to <title>". */
export function setPageTitle(url: string, title: string) {
  titles.set(url, title);
  const t = load();
  const i = t.findIndex((e) => e.url === url);
  if (i >= 0 && t[i].title !== title) save(t.map((e, k) => (k === i ? { ...e, title } : e)));
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
/** The page the user came from (null on a menu page or when the tab was opened here). */
export function usePrevPage(): TrailEntry | null {
  const pathname = usePathname();
  const t = useSyncExternalStore(subscribe, load, () => EMPTY);
  const top = t[t.length - 1];
  if (!top || pathOf(top.url) !== pathname || t.length < 2) return null;
  return t[t.length - 2];
}
/** Imperative form of usePrevPage, for buttons that go back after an action. */
export function prevPageUrl(): string | undefined {
  const t = load();
  return t.length >= 2 ? t[t.length - 2].url : undefined;
}

/**
 * useState that survives leaving the page and coming back (for this browser tab).
 * Keyed by the page path and `name`. `fromUrl`, when set, wins over the remembered value
 * (e.g. a dashboard link that opens the list already filtered).
 */
export function useViewState<T>(name: string, init: T, fromUrl?: T | null): [T, (v: SetStateAction<T>) => void] {
  const pathname = usePathname();
  const key = `view:${pathname}:${name}`;
  const [value, setValue] = useState<T>(() => {
    if (fromUrl !== undefined && fromUrl !== null && fromUrl !== "") {
      try { sessionStorage.setItem(key, JSON.stringify(fromUrl)); } catch { /* ignore */ }
      return fromUrl;
    }
    try { const s = sessionStorage.getItem(key); return s !== null ? (JSON.parse(s) as T) : init; } catch { return init; }
  });
  const set = useCallback((v: SetStateAction<T>) => {
    setValue((prev) => {
      const next = typeof v === "function" ? (v as (p: T) => T)(prev) : v;
      try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [key]);
  return [value, set];
}

/** Links saved in older records (/customers/C001, /areas/AR01/edit) in today's form (/customers/view?id=C001). */
export function fixLink(link: string): string {
  const m = /^\/(customers|accounts|areas|agents|plans|receipts|roles)\/([^/?#]+)(\/edit)?$/.exec(link);
  if (!m || m[2] === "new" || m[2] === "view" || m[2] === "edit") return link;
  return `/${m[1]}/${m[3] ? "edit" : "view"}?id=${m[2]}`;
}
