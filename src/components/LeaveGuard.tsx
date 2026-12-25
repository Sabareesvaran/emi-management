"use client";
/* Unsaved-changes guard.
   A page with entered-but-unsaved details calls useLeaveGuard(dirty). While any page is dirty:
   - clicking a link that leaves the page (menu, breadcrumb, header, any button link) asks first;
   - reloading or closing the tab shows the browser's "leave site?" prompt.
   Saving and the form's own Cancel/Back buttons are not affected. */
import { useEffect, useId } from "react";
import { useRouter } from "next/navigation";
import { create } from "zustand";
import { useConfirm } from "@/components/ui";

const useGuards = create<{ dirty: Record<string, string> }>(() => ({ dirty: {} }));

/** Mark the current page as having unsaved changes. `message` explains what would be lost. */
export function useLeaveGuard(dirty: boolean, message = "The details you entered have not been saved and will be lost.") {
  const id = useId();
  useEffect(() => {
    if (!dirty) return;
    useGuards.setState((s) => ({ dirty: { ...s.dirty, [id]: message } }));
    return () => useGuards.setState((s) => { const d = { ...s.dirty }; delete d[id]; return { dirty: d }; });
  }, [dirty, id, message]);
}

/** Mounted once in the app shell (inside the confirm provider). */
export function LeaveGuardHost() {
  const confirm = useConfirm();
  const router = useRouter();
  const dirty = useGuards((s) => s.dirty);
  const active = Object.keys(dirty).length > 0;

  useEffect(() => {
    if (!active) return;
    const onClick = async (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return; // same page
      e.preventDefault();
      e.stopPropagation();
      const msg = Object.values(useGuards.getState().dirty)[0];
      const ok = await confirm({ title: "Leave this page?", message: msg, confirmText: "Leave page", tone: "danger" });
      if (!ok) return;
      useGuards.setState({ dirty: {} });
      router.push(url.pathname + url.search + url.hash);
    };
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    document.addEventListener("click", onClick, true); // capture: before Next's <Link> handles it
    window.addEventListener("beforeunload", onUnload);
    return () => { document.removeEventListener("click", onClick, true); window.removeEventListener("beforeunload", onUnload); };
  }, [active, confirm, router]);

  return null;
}
