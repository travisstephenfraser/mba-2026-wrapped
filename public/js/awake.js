// Keeps the screen on while the scan runs. A locked phone freezes the page, and the scan with it.
// Browsers drop the lock whenever the page is hidden, so it is re-taken on return. Best effort: no API, no lock.
export function keepAwake({ nav = globalThis.navigator, doc = globalThis.document } = {}) {
  if (!nav?.wakeLock?.request) return async () => {};
  let lock = null;
  let stopped = false;
  const take = async () => {
    if (stopped || doc?.visibilityState === "hidden" || (lock && !lock.released)) return;
    try {
      lock = await nav.wakeLock.request("screen");
      if (stopped) await lock.release();
    } catch { lock = null; } // refused (low battery mode, permissions): the scan still runs
  };
  const onVisible = () => { if (doc.visibilityState === "visible") take(); };
  doc?.addEventListener?.("visibilitychange", onVisible);
  take();
  return async () => {
    stopped = true;
    doc?.removeEventListener?.("visibilitychange", onVisible);
    if (lock && !lock.released) await lock.release().catch(() => {});
  };
}
