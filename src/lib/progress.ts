/**
 * Global top-of-page progress state.
 *
 * Two sources keep the bar running:
 *  - page navigation: started by `onRouterTransitionStart` (src/instrumentation-client.ts),
 *    finished by <RouteProgress /> when the new URL is rendered;
 *  - data requests: wrap any API call in `trackProgress(promise)` and the bar runs until it settles.
 */

type Listener = () => void;

let navigating = false;
let requests = 0;
const listeners = new Set<Listener>();

const emit = () => listeners.forEach((l) => l());

export const progressStore = {
  subscribe(l: Listener) {
    listeners.add(l);
    return () => { listeners.delete(l); };
  },
  /** true while a navigation or any tracked request is in flight */
  getSnapshot: () => navigating || requests > 0,
  getServerSnapshot: () => false,
};

export function startNavigationProgress() {
  if (navigating) return;
  navigating = true;
  emit();
}

export function doneNavigationProgress() {
  if (!navigating) return;
  navigating = false;
  emit();
}

/** Shows the progress bar until the promise settles. Returns the same promise. */
export function trackProgress<T>(p: Promise<T>): Promise<T> {
  requests++;
  emit();
  return p.finally(() => {
    requests = Math.max(0, requests - 1);
    emit();
  });
}
