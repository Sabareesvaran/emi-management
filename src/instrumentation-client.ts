import { startNavigationProgress } from "@/lib/progress";

// Runs for every App Router navigation: <Link> clicks, router.push/replace and browser back/forward.
export function onRouterTransitionStart(url: string) {
  const to = new URL(url, window.location.href);
  // same page (or only the #hash changes) – nothing will load, so don't show the bar
  if (to.pathname === window.location.pathname && to.search === window.location.search) return;
  startNavigationProgress();
}
