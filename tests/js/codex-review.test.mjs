// Findings from the independent Codex review (2026-12-04), each planted before its fix.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStats, cleanTitles } from "../../public/js/stats/index.js";
import { fetchSentHeaders, fetchCalendarEvents, fetchGmailSignals, SENT_Q } from "../../public/js/google.js";
import { wackyCandidates } from "../../public/js/stats/wacky.js";
import { busiestWeek } from "../../public/js/stats/calendar.js";
import { ev } from "./fixtures/events.mjs";

const res = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const noSleep = async () => {};
const ME = "me@berkeley.edu";
let day = 1;
const at = (summary, extra = {}) => {
  const d = String(day++).padStart(2, "0");
  return ev({ start: `2026-06-${d}T19:00:00-07:00`, end: `2026-06-${d}T20:00:00-07:00`, summary, ...extra });
};

// F8: the server rejects any title over 150 characters or a body over 64 KB, which silently costs the whole deck
// its Claude copy. The browser must never send what the server will reject.
test("F8: titles sent to the server are capped at 150 characters", () => {
  const long = `Quarterly planning offsite: ${"agenda item, ".repeat(20)}`;
  const titles = cleanTitles([at(long), at("Short one")]);
  assert.ok(titles.every((t) => t.length <= 150), titles.map((t) => t.length).join(","));
  assert.equal(titles.length, 2);
});

test("F8: the whole public payload stays under the server's 64 KB limit, even with 300 long multibyte titles", () => {
  const events = Array.from({ length: 400 }, (_, i) => at(`${"活動".repeat(70)} ${i}`));
  const r = buildStats({ events, sent: [], selfEmail: ME, firstName: "T", tz: "America/Los_Angeles", includeWacky: true });
  const bytes = new TextEncoder().encode(JSON.stringify(r.public)).length;
  assert.ok(bytes < 60 * 1024, `${bytes} bytes`);
});

test("F8: wacky candidates are capped at 150 characters too", () => {
  const long = `Goat yoga 🐐 ${"goats goats ".repeat(15)}`;
  assert.ok(long.length > 150);
  assert.deepEqual(wackyCandidates([at(long), at("Goat yoga 🐐")]), ["Goat yoga 🐐"]);
});

// F5: a response whose body breaks mid-download (a phone waking up) was never retried, and a request that never
// answers had no deadline.
test("F5: a response body that fails to arrive is retried", async () => {
  let n = 0;
  const fetchImpl = async (url) => {
    n += 1;
    if (url.includes("/calendarList")) {
      if (n === 1) return { ok: true, status: 200, json: async () => { throw new TypeError("Load failed"); } };
      return res({ items: [{ id: "me", primary: true, selected: true, timeZone: "America/Los_Angeles" }] });
    }
    return res({ items: [] });
  };
  const r = await fetchCalendarEvents("tok", { fetchImpl, sleep: noSleep });
  assert.equal(r.tz, "America/Los_Angeles");
});

test("F5: a request that never answers is abandoned after a deadline and retried", async () => {
  let n = 0;
  const fetchImpl = (url, { signal } = {}) => {
    n += 1;
    if (n === 1) return new Promise((_, reject) => signal?.addEventListener("abort", () => reject(new DOMException("timeout", "AbortError"))));
    if (url.includes("/calendarList")) return Promise.resolve(res({ items: [{ id: "me", primary: true, selected: true, timeZone: "UTC" }] }));
    return Promise.resolve(res({ items: [] }));
  };
  const r = await fetchCalendarEvents("tok", { fetchImpl, sleep: noSleep, requestTimeoutMs: 20 });
  assert.equal(r.tz, "UTC");
});

// F3: without a field mask Gmail returns snippets (body text, possibly from received replies) to the browser.
test("F3: every Gmail request asks for only the fields it uses, never snippets", async () => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    const u = new URL(url);
    if (u.pathname.endsWith("/messages") && u.searchParams.get("q") === SENT_Q) return res({ messages: [{ id: "m1" }] });
    if (u.pathname.endsWith("/threads")) return res({ threads: [] });
    if (u.pathname.endsWith("/messages")) return res({ messages: [] });
    return res({ payload: { headers: [] } });
  };
  await fetchGmailSignals("tok", { candidates: ["a@berkeley.edu"], sampleSize: 1, fetchImpl, sleep: noSleep, minIntervalMs: 0 });
  await fetchSentHeaders("tok", { fetchImpl, sleep: noSleep, minIntervalMs: 0 });
  for (const url of urls) {
    const fields = new URL(url).searchParams.get("fields") || "";
    assert.ok(fields, `no field mask: ${url}`);
    assert.equal(/snippet/.test(fields), false, url);
  }
});

// F1: the name guard only understood capitalized Latin names, so "李雷 - 王芳 karaoke" could become the card.
test("F1: a wacky title in a script without letter case never makes the card (names can't be told apart there)", () => {
  assert.deepEqual(wackyCandidates([at("李雷 - 王芳 karaoke 🎤"), at("Karaoke 🎤 night!!")]), ["Karaoke 🎤 night!!"]);
});

// F6: the calendar list was never paginated, and an event crossing midnight into Monday counted entirely toward
// the week it started in.
test("F6: every page of the calendar list is read", async () => {
  const seen = [];
  const fetchImpl = async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith("/calendarList")) {
      if (!u.searchParams.get("pageToken")) return res({ items: [{ id: "me", primary: true, selected: true, timeZone: "UTC" }], nextPageToken: "p2" });
      return res({ items: [{ id: "club", selected: true }] });
    }
    seen.push(decodeURIComponent(u.pathname.split("/calendars/")[1].split("/")[0]));
    return res({ items: [] });
  };
  await fetchCalendarEvents("tok", { fetchImpl, sleep: noSleep });
  assert.deepEqual(seen.sort(), ["club", "me"]);
});

test("F6: an event crossing into Monday is split between the two weeks", () => {
  const tz = "America/Los_Angeles";
  const span = (start, end) => ev({ start, end, summary: "Deadline crunch" });
  // Sunday 11 PM to Monday 2 AM (3 h: 1 h in the earlier week, 2 h in the later), plus 1.5 h on Monday.
  const events = [span("2026-03-08T23:00:00-07:00", "2026-03-09T02:00:00-07:00"), span("2026-03-09T10:00:00-07:00", "2026-03-09T11:30:00-07:00")];
  assert.deepEqual(busiestWeek(events, tz), { hours: 3.5, weekOf: "2026-03-09" });
});

test("PR #9 regression: harmless 'word and word' titles still qualify; only capitalized name pairs are skipped", () => {
  assert.deepEqual(wackyCandidates([at("Wine and cheese karaoke!!"), at("Sam & Ana karaoke!!")]), ["Wine and cheese karaoke!!"]);
});

test("F6: the week split terminates for events that end off the minute", () => {
  const tz = "America/Los_Angeles";
  const odd = ev({ start: "2026-03-08T23:59:30-07:00", end: "2026-03-09T00:01:45-07:00", summary: "Odd" });
  const long = ev({ start: "2026-03-08T22:00:00-07:00", end: "2026-03-09T01:30:00-07:00", summary: "Long" });
  for (const e of [odd, long]) assert.ok(busiestWeek([{ ...e, end: e.end }], tz) !== undefined);
});
