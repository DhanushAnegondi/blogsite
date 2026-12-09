/** Run once the page is idle; Safari has no requestIdleCallback, so it waits `fallbackMs` instead. Returns the cancel. */
export function whenIdle(run: () => void, timeoutMs = 2000, fallbackMs = timeoutMs): () => void {
  if (window.requestIdleCallback) {
    const id = window.requestIdleCallback(run, { timeout: timeoutMs });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, fallbackMs);
  return () => window.clearTimeout(id);
}
