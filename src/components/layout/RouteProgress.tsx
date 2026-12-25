"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { doneNavigationProgress, progressStore } from "@/lib/progress";

const SHOW_DELAY = 80; // ms – instant (prefetched) pages finish before the bar appears, so no flicker
const SAFETY_TIMEOUT = 20000; // ms – never leave the bar stuck if a navigation is abandoned

/** Finishes the navigation part of the progress once the new URL has rendered. */
function NavigationDone() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => { doneNavigationProgress(); }, [pathname, search]);
  return null;
}

export function RouteProgress() {
  const busy = useSyncExternalStore(progressStore.subscribe, progressStore.getSnapshot, progressStore.getServerSnapshot);
  const [value, setValue] = useState(0); // 0–100
  const [visible, setVisible] = useState(false);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const clear = () => { timers.current.forEach((t) => { clearTimeout(t); clearInterval(t); }); timers.current = []; };
    clear();
    if (busy) {
      timers.current.push(window.setTimeout(() => {
        setVisible(true);
        setValue(12);
        // trickle: fast at first, then slower and slower towards 92 %
        timers.current.push(window.setInterval(() => {
          setValue((v) => (v >= 92 ? v : v + Math.max(0.4, (92 - v) * 0.09)));
        }, 180));
      }, SHOW_DELAY));
      timers.current.push(window.setTimeout(doneNavigationProgress, SAFETY_TIMEOUT));
    } else {
      // complete: run to 100 %, then fade out and reset
      timers.current.push(window.setTimeout(() => setValue((v) => (v > 0 ? 100 : 0)), 0));
      timers.current.push(window.setTimeout(() => setVisible(false), 260));
      timers.current.push(window.setTimeout(() => setValue(0), 600));
    }
    return clear;
  }, [busy]);

  return (
    <>
      <Suspense fallback={null}><NavigationDone /></Suspense>
      <div
        aria-hidden
        className="route-progress pointer-events-none fixed inset-x-0 top-0 z-[200] h-[3px] transition-opacity duration-300"
        style={{ opacity: visible ? 1 : 0 }}
      >
        <div className="route-progress-bar h-full" style={{ width: `${value}%` }}>
          <span className="route-progress-glow" />
        </div>
      </div>
      {busy && visible && <span className="sr-only" role="status">Loading…</span>}
    </>
  );
}
