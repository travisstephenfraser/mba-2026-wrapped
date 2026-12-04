import { PHRASES, gmailSubjectQuery } from "./stats/jargon.js";

// Google Calendar + Gmail fetchers. Run in the browser with the user's token; nothing here talks to our server.
const CAL = "https://www.googleapis.com/calendar/v3";
const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
const YEAR_START = "2026-01-01";
const SKIP_CAL = /#holiday|#contacts|#weeknum/;
// fromGmail = flights/reservations; birthday = contacts' birthdays (names, not the user's events)
const SKIP_TYPES = new Set(["workingLocation", "outOfOffice", "focusTime", "fromGmail", "birthday"]);
const EMAIL_G = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const MAX_IN_FLIGHT = 5; // Gmail answers 403 rateLimitExceeded when too many reads are in flight (10 bounced ~38%, 2026-12-02)
const MAX_RETRIES = 5;
const MIN_INTERVAL_MS = 25; // <= 40 message reads/s, under Gmail's ~50/s per-user limit
// Gmail reports per-user throttling as 403 with these reasons, not only as 429.
const RATE_REASONS = new Set(["userRateLimitExceeded", "rateLimitExceeded", "quotaExceeded"]);

const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const INCOMPLETE_SHARE = 0.02;

// A sent-mail read missing >= 2% of messages is too partial for email-based cards.
export function isGmailIncomplete(diag) {
  return !!diag?.listed && diag.failed / diag.listed >= INCOMPLETE_SHARE;
}

const REQUEST_TIMEOUT_MS = 30000;

async function getJSON(url, token, { fetchImpl, sleep, diag, random = Math.random, requestTimeoutMs = REQUEST_TIMEOUT_MS }) {
  const backoff = (attempt) => sleep(Math.round(1000 * 2 ** attempt * (0.75 + 0.5 * random()))); // jitter: no lockstep
  for (let attempt = 0; ; attempt++) {
    let r;
    let body;
    // A deadline per attempt: a request a sleeping phone left hanging is abandoned and retried, never waited on forever.
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), requestTimeoutMs);
    try {
      r = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` }, signal: ctl.signal });
      if (r.ok) body = await r.json(); // the body can fail mid-download too (a phone waking up)
    } catch (err) {
      // No response at all: phones kill in-flight requests when the screen locks, and the network takes a
      // moment to return on wake. Retried on the same budget so a nap costs time, never data.
      if (attempt >= MAX_RETRIES) throw err;
      if (diag) {
        diag.retries += 1;
        diag.reasons.network = (diag.reasons.network || 0) + 1;
      }
      await backoff(attempt);
      continue;
    } finally {
      clearTimeout(timer);
    }
    if (r.ok) return body;
    let reason = "";
    let message = "";
    try {
      const body = await r.json();
      reason = body?.error?.errors?.[0]?.reason || body?.error?.status || "";
      message = body?.error?.message || "";
    } catch { /* non-JSON error body */ }
    if (diag) {
      diag.statuses[r.status] = (diag.statuses[r.status] || 0) + 1;
      if (reason) diag.reasons[reason] = (diag.reasons[reason] || 0) + 1;
    }
    const retryable = r.status === 429 || r.status >= 500 || (r.status === 403 && RATE_REASONS.has(reason));
    if (!retryable || attempt >= MAX_RETRIES) {
      const detail = [reason, message].filter(Boolean).join(": ");
      const api = url.startsWith(GMAIL) ? "Gmail" : url.startsWith(CAL) ? "Calendar" : "Google";
      const err = new Error(`${api} ${r.status}${detail ? ` (${detail})` : ""}`);
      err.status = r.status;
      throw err;
    }
    if (diag) diag.retries += 1;
    await backoff(attempt);
  }
}

function localDate(iso, tz) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

export function mapEvent(item) {
  const attendees = (item.attendees || []).map((a) => ({
    email: String(a.email || "").toLowerCase(), self: !!a.self, resource: !!a.resource, responseStatus: a.responseStatus || null,
    name: a.displayName || null,
  }));
  const me = attendees.find((a) => a.self);
  return {
    id: item.id,
    iCalUID: item.iCalUID || item.id,
    start: item.start?.dateTime || item.start?.date,
    end: item.end?.dateTime || item.end?.date,
    allDay: !item.start?.dateTime,
    timeZone: item.start?.timeZone || null,
    summary: item.summary || "",
    location: item.location || "",
    description: item.description || "",
    recurring: !!item.recurringEventId,
    attendees,
    selfResponse: me ? me.responseStatus : (item.organizer?.self ? "accepted" : null),
    organizerSelf: !!item.organizer?.self,
  };
}

export async function fetchCalendarEvents(token, { onProgress = () => {}, fetchImpl = fetch, sleep = defaultSleep,
  requestTimeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const opts = { fetchImpl, sleep, requestTimeoutMs };
  const items = [];
  let listToken = "";
  do { // every page: a calendar on page two would otherwise be silently skipped
    const page = await getJSON(`${CAL}/users/me/calendarList?maxResults=250${listToken ? `&pageToken=${encodeURIComponent(listToken)}` : ""}`, token, opts);
    items.push(...(page.items || []));
    listToken = page.nextPageToken || "";
  } while (listToken);
  const cals = items.filter((c) => c.selected === true && !SKIP_CAL.test(c.id));
  const tz = items.find((c) => c.primary)?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const timeMin = "2025-12-31T00:00:00Z"; // padded; filtered to local 2026 below
  const timeMax = new Date().toISOString();
  const seen = new Map();
  for (const cal of cals) {
    let pageToken = "";
    do {
      const q = new URLSearchParams({ singleEvents: "true", orderBy: "startTime", maxResults: "2500", timeMin, timeMax });
      if (pageToken) q.set("pageToken", pageToken);
      const page = await getJSON(`${CAL}/calendars/${encodeURIComponent(cal.id)}/events?${q}`, token, opts);
      // Events on calendars the user doesn't own (a partner's, a club feed) aren't the user's meetings
      // unless they attended; attending() and cleanTitles() read this flag.
      const ownCalendar = !!cal.primary || cal.accessRole === "owner";
      for (const item of page.items || []) {
        if (item.status === "cancelled" || SKIP_TYPES.has(item.eventType)) continue;
        const e = { ...mapEvent(item), ownCalendar };
        if (!e.start || localDate(e.start, tz) < YEAR_START) continue;
        // Every instance of a recurring event shares one iCalUID, so the key needs the start too;
        // this still merges the same event appearing on two calendars.
        const key = `${e.iCalUID}|${e.start}`;
        if (!seen.has(key) || (e.ownCalendar && !seen.get(key).ownCalendar)) seen.set(key, e);
      }
      onProgress(seen.size);
      pageToken = page.nextPageToken || "";
    } while (pageToken);
  }
  return { events: [...seen.values()], tz };
}

const header = (headers, name) => headers.find((h) => h.name.toLowerCase() === name)?.value || "";
const emails = (s) => (s.match(EMAIL_G) || []).map((x) => x.toLowerCase());

export const SENT_Q = "in:sent after:2026/01/01";
// fields=payload/headers: without a mask Gmail also returns the snippet (body text) of every message.
const META = "format=metadata&metadataHeaders=To&metadataHeaders=Cc&metadataHeaders=Date&metadataHeaders=Subject&fields=payload/headers";

// Every id matching q, newest first (Gmail lists in reverse date order). 500 per call.
async function listAll(kind, q, token, opts) {
  const ids = [];
  let pageToken = "";
  do {
    const p = new URLSearchParams({ q, maxResults: "500", fields: `${kind}/id,nextPageToken` }); // ids only: no snippets
    if (pageToken) p.set("pageToken", pageToken);
    const page = await getJSON(`${GMAIL}/${kind}?${p}`, token, opts);
    for (const m of page[kind] || []) ids.push(m.id);
    pageToken = page.nextPageToken || "";
  } while (pageToken);
  return ids;
}

// Runs tasks MAX_IN_FLIGHT at a time with request starts spaced minIntervalMs apart (Gmail's per-user limit).
async function paced(tasks, { sleep, now, minIntervalMs }) {
  let next = 0;
  let nextAt = 0;
  const pace = async () => {
    const t = now();
    const wait = Math.max(0, nextAt - t);
    nextAt = Math.max(t, nextAt) + minIntervalMs;
    if (wait > 0) await sleep(wait);
  };
  const worker = async () => {
    while (next < tasks.length) {
      const task = tasks[next++];
      await pace();
      await task();
    }
  };
  await Promise.all(Array.from({ length: Math.min(MAX_IN_FLIGHT, tasks.length) }, worker));
}

const readHeaderTask = (id, token, opts, out, diag) => async () => {
  try {
    const m = await getJSON(`${GMAIL}/messages/${id}?${META}`, token, opts);
    const h = m.payload?.headers || [];
    const d = new Date(header(h, "date"));
    // Subject is kept for local matching; m.snippet (body text) is deliberately ignored.
    out.push({ date: isNaN(d) ? null : d.toISOString(), to: emails(header(h, "to")), cc: emails(header(h, "cc")), subject: header(h, "subject") });
    diag.read += 1;
  } catch {
    diag.failed += 1; // counted; the caller decides whether the read is complete enough to use
  }
};

// Full read of every sent message's headers. The reference method: ?debug=1 compares the search path against it.
// `diag` (optional) is filled with what actually happened so a partial read can never pass as complete.
export async function fetchSentHeaders(token, { onProgress = () => {}, fetchImpl = fetch, sleep = defaultSleep, diag = {},
  minIntervalMs = MIN_INTERVAL_MS, now = Date.now, random = Math.random , requestTimeoutMs = REQUEST_TIMEOUT_MS} = {}) {
  Object.assign(diag, { listed: 0, read: 0, failed: 0, retries: 0, statuses: {}, reasons: {} });
  const opts = { fetchImpl, sleep, diag, random, requestTimeoutMs };
  const ids = await listAll("messages", SENT_Q, token, opts);
  diag.listed = ids.length;
  const out = [];
  let done = 0;
  const tasks = ids.map((id) => async () => {
    await readHeaderTask(id, token, opts, out, diag)();
    onProgress(++done, ids.length);
  });
  await paced(tasks, { sleep, now, minIntervalMs });
  return out;
}

// Search path: counts come from Gmail search (exact, a few dozen calls) and only the newest `sampleSize` headers are
// read, for the career persona. ~40 calls + 500 reads instead of reading every sent message.
// `failed` names any part that could not be measured, so its card drops instead of showing an undercount.
export async function fetchGmailSignals(token, { candidates = [], sampleSize = 500, phrases = PHRASES, onProgress = () => {},
  fetchImpl = fetch, sleep = defaultSleep, diag = {}, minIntervalMs = MIN_INTERVAL_MS, now = Date.now, random = Math.random , requestTimeoutMs = REQUEST_TIMEOUT_MS} = {}) {
  Object.assign(diag, { listed: 0, read: 0, failed: 0, retries: 0, statuses: {}, reasons: {}, searches: 0, searchFailed: 0 });
  const opts = { fetchImpl, sleep, diag, random, requestTimeoutMs };
  const ids = await listAll("messages", SENT_Q, token, opts);
  const threads = await listAll("threads", SENT_Q, token, opts);
  const sampleIds = ids.slice(0, sampleSize);
  diag.listed = sampleIds.length;

  const failed = new Set();
  const phraseThreads = {};
  const candidateEmails = {};
  const sample = [];
  let done = 0;
  const total = phrases.length + candidates.length + sampleIds.length;
  const tick = () => onProgress(++done, total);
  const count = (kind, q, part, put) => async () => {
    diag.searches += 1;
    try { put((await listAll(kind, q, token, opts)).length); } catch { diag.searchFailed += 1; failed.add(part); }
    tick();
  };
  const tasks = [
    ...phrases.map((p) => count("threads", `${SENT_Q} ${gmailSubjectQuery(p)}`, "phrases", (n) => { phraseThreads[p.phrase] = n; })),
    ...candidates.map((e) => count("messages", `${SENT_Q} {to:${e} cc:${e}}`, "candidates", (n) => { candidateEmails[e] = n; })),
    ...sampleIds.map((id) => async () => { await readHeaderTask(id, token, opts, sample, diag)(); tick(); }),
  ];
  await paced(tasks, { sleep, now, minIntervalMs });
  if (isGmailIncomplete(diag)) failed.add("sample");
  return {
    sentTotal: ids.length,
    sentThreadTotal: threads.length,
    phraseThreads: failed.has("phrases") ? null : phraseThreads,
    candidateEmails: failed.has("candidates") ? null : candidateEmails,
    sample,
    failed: [...failed],
  };
}
