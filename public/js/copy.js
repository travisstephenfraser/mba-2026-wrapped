// Fetches card copy from /api/copy. A finished scan is never lost to it: any failure, a non-200, bad JSON,
// or no answer within timeoutMs (45 s) renders local copy instead (numbers come from the stats either way).
import { localCopy } from "./cards.js";

// A copy call that needs its one retry can take ~30 s server-side (28.6 s observed, 2026-12-04), so the client
// waits 45 s before falling back; 30 s turned slow-network retries into template copy.
export const COPY_TIMEOUT_MS = 45000;

export async function getCopy(publicStats, { fetchImpl = fetch, timeoutMs = COPY_TIMEOUT_MS } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetchImpl("/api/copy", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(publicStats), signal: ctl.signal,
    });
    if (!r.ok) throw new Error(`copy ${r.status}`);
    const body = await r.json();
    if (!body?.copy || typeof body.copy !== "object") throw new Error("no copy");
    return body.copy;
  } catch {
    return localCopy(publicStats);
  } finally {
    clearTimeout(timer);
  }
}
