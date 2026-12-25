"use client";
/* Records every page visit in the navigation trail (src/lib/nav.ts) and restores the scroll
   position when the user comes back to a page they left. Mounted once in AppShell. */
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { rememberScroll, visit } from "@/lib/nav";

export function NavTracker() {
  const pathname = usePathname();
  const sp = useSearchParams();
  const qs = sp.toString();
  const url = pathname + (qs ? `?${qs}` : "");

  useEffect(() => {
    const y = visit(url);
    if (!y) return;
    // the page renders from local data at once; a second try covers lists that lay out a moment later
    const go = () => window.scrollTo(0, y);
    const raf = requestAnimationFrame(go);
    const t = setTimeout(go, 120);
    return () => { cancelAnimationFrame(raf); clearTimeout(t); };
  }, [url]);

  useEffect(() => {
    // the scroll position is taken just before the user clicks or presses Enter to go somewhere else
    const remember = (e: Event) => { if (e.type !== "keydown" || (e as KeyboardEvent).key === "Enter") rememberScroll(url, window.scrollY); };
    document.addEventListener("pointerdown", remember, true);
    document.addEventListener("keydown", remember, true);
    window.addEventListener("pagehide", remember);
    return () => {
      document.removeEventListener("pointerdown", remember, true);
      document.removeEventListener("keydown", remember, true);
      window.removeEventListener("pagehide", remember);
    };
  }, [url]);
  return null;
}
