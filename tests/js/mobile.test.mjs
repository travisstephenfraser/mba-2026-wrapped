// Phones freeze a page's JavaScript and network when the screen locks or the user switches apps.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchSentHeaders, fetchCalendarEvents } from "../../public/js/google.js";
import { pauseAwareClock } from "../../public/js/progress.js";
import { keepAwake } from "../../public/js/awake.js";

const res = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const noSleep = async () => {};
const fakeDoc = () => Object.assign(new EventTarget(), { visibilityState: "visible" });
const setVisible = (doc, v) => { doc.visibilityState = v ? "visible" : "hidden"; doc.dispatchEvent(new Event("visibilitychange")); };

test("MOB1: a read that fails at the network level (iOS resume) is retried, not counted missing", async () => {
  let reads = 0;
  const fetchImpl = async (url) => {
    if (url.includes("/messages?")) return res({ messages: [{ id: "a" }, { id: "b" }] });
    reads += 1;
    if (reads <= 2) throw new TypeError("Load failed"); // what Safari throws for a request killed by suspension
    return res({ payload: { headers: [{ name: "To", value: "x@berkeley.edu" }, { name: "Date", value: "Mon, 2 Mar 2026 10:00:00 -0800" }] } });
  };
  const diag = {};
  const sent = await fetchSentHeaders("tok", { fetchImpl, sleep: noSleep, diag, minIntervalMs: 0 });
  assert.equal(sent.length, 2);
  assert.equal(diag.failed, 0);
  assert.equal(diag.retries, 2);
  assert.equal(diag.reasons.network, 2);
});

test("MOB1: a calendar request that fails at the network level is retried instead of ending the wrap", async () => {
  let n = 0;
  const fetchImpl = async (url) => {
    n += 1;
    if (n === 1) throw new TypeError("Load failed");
    if (url.includes("/calendarList")) return res({ items: [{ id: "me", primary: true, selected: true, timeZone: "America/Los_Angeles" }] });
    return res({ items: [] });
  };
  const r = await fetchCalendarEvents("tok", { fetchImpl, sleep: noSleep });
  assert.equal(r.tz, "America/Los_Angeles");
});

test("MOB1: a network failure that never recovers still fails after the retry budget", async () => {
  const fetchImpl = async () => { throw new TypeError("Load failed"); };
  await assert.rejects(fetchCalendarEvents("tok", { fetchImpl, sleep: noSleep }), /Load failed/);
});

test("MOB2: time spent with the page hidden doesn't count toward the read rate", () => {
  let t = 0;
  const doc = fakeDoc();
  const clock = pauseAwareClock({ now: () => t, doc });
  t = 10_000;
  setVisible(doc, false);
  t = 310_000; // five minutes asleep
  setVisible(doc, true);
  t = 320_000;
  assert.equal(clock.elapsed(), 20_000);
  clock.reset();
  t = 325_000;
  assert.equal(clock.elapsed(), 5_000);
});

test("MOB2: elapsed excludes an ongoing hidden stretch too", () => {
  let t = 0;
  const doc = fakeDoc();
  const clock = pauseAwareClock({ now: () => t, doc });
  t = 4_000;
  setVisible(doc, false);
  t = 90_000;
  assert.equal(clock.elapsed(), 4_000);
});

test("MOB3: keepAwake holds a screen wake lock, re-takes it on return, and lets go when done", async () => {
  const doc = fakeDoc();
  let requests = 0;
  let released = 0;
  const nav = { wakeLock: { request: async (type) => {
    assert.equal(type, "screen");
    requests += 1;
    const lock = new EventTarget();
    lock.released = false;
    lock.release = async () => { lock.released = true; released += 1; };
    nav.current = lock;
    return lock;
  } } };
  const stop = keepAwake({ nav, doc });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(requests, 1);
  setVisible(doc, false);
  nav.current.released = true; // the browser drops the lock itself when the page hides
  setVisible(doc, true);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(requests, 2);
  await stop();
  assert.equal(released, 1);
  setVisible(doc, true);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(requests, 2, "no new lock after stop");
});

test("MOB3: keepAwake is a no-op without the Wake Lock API or when the request is refused", async () => {
  const doc = fakeDoc();
  await keepAwake({ nav: {}, doc })();
  const refuse = { wakeLock: { request: async () => { throw new DOMException("denied", "NotAllowedError"); } } };
  const stop = keepAwake({ nav: refuse, doc });
  await new Promise((r) => setTimeout(r, 0));
  await stop();
});
