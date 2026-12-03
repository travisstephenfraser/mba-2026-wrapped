// Fetches card copy from /api/copy. A finished scan is never lost to it: any failure, a non-200, bad JSON,
// or no answer within timeoutMs renders local copy instead (numbers come from the stats either way).
import { localCopy } from "./cards.js";

export async function getCopy(publicStats, { fetchImpl = fetch, timeoutMs = 30000 } = {}) {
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
