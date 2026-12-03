import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchCalendarEvents, fetchSentHeaders, mapEvent } from "../../public/js/google.js";

const res = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const noSleep = async () => {};

function calendarFake() {
  const requested = [];
  const item = (id, extra = {}) => ({
    id, iCalUID: `shared-${id}`, status: "confirmed", summary: "MBA 205",
    start: { dateTime: "2026-02-02T09:00:00-08:00" }, end: { dateTime: "2026-02-02T10:30:00-08:00" }, ...extra,
  });
  const fetchImpl = async (url) => {
    requested.push(url);
    if (url.includes("/users/me/calendarList")) {
      return res({ items: [
        { id: "me@berkeley.edu", primary: true, selected: true, timeZone: "America/Los_Angeles" },
        { id: "bcourses-feed", selected: true },
        { id: "en.usa#holiday@group.v.calendar.google.com", selected: true },
        { id: "hidden-cal", selected: false },
      ] });
    }
    if (url.includes("bcourses-feed")) return res({ items: [item("a"), item("x", { status: "cancelled" })] });
    return res({ items: [item("a"), item("b", { iCalUID: "solo", eventType: "workingLocation" }), item("old", { iCalUID: "old", start: { dateTime: "2025-12-31T20:00:00-08:00" }, end: { dateTime: "2025-12-31T21:00:00-08:00" } })] });
  };
  return { fetchImpl, requested };
}

test("fetchCalendarEvents dedupes by iCalUID and skips holiday and hidden calendars", async () => {
  const { fetchImpl, requested } = calendarFake();
  const { events, tz } = await fetchCalendarEvents("tok", { fetchImpl });
  assert.equal(tz, "America/Los_Angeles");
  assert.deepEqual(events.map((e) => e.iCalUID), ["shared-a"]);
  assert.equal(requested.some((u) => u.includes("holiday")), false);
  assert.equal(requested.some((u) => u.includes("hidden-cal")), false);
});

test("mapEvent carries description, organizerSelf, self response, and all-day flag", () => {
  const e = mapEvent({
    id: "1", iCalUID: "u1", summary: "Pregame", description: "https://partiful.com/e/x", location: "Derby",
    start: { date: "2026-11-21" }, end: { date: "2026-11-22" }, recurringEventId: "r",
    organizer: { self: true }, attendees: [{ email: "ME@berkeley.edu", self: true, responseStatus: "accepted" }, { email: "room@resource.calendar.google.com", resource: true }],
  });
  assert.equal(e.allDay, true);
  assert.equal(e.recurring, true);
  assert.equal(e.organizerSelf, true);
  assert.equal(e.selfResponse, "accepted");
  assert.equal(e.description, "https://partiful.com/e/x");
  assert.equal(e.attendees[1].resource, true);
});

test("fetchSentHeaders retries 429 with backoff and reports increasing progress", async () => {
  let gets = 0;
  const fetchImpl = async (url) => {
    if (url.includes("/messages?")) return res({ messages: [{ id: "m1" }, { id: "m2" }] });
    gets += 1;
    if (gets <= 2) return res({}, 429);
    return res({ payload: { headers: [
      { name: "To", value: "Ana Lee <ana.lee@berkeley.edu>, bo@x.com" }, { name: "Cc", value: "" },
      { name: "Date", value: "Mon, 2 Mar 2026 10:00:00 -0800" } ] } });
  };
  const progress = [];
  const sent = await fetchSentHeaders("tok", { fetchImpl, sleep: noSleep, onProgress: (n) => progress.push(n) });
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0].to, ["ana.lee@berkeley.edu", "bo@x.com"]);
  assert.deepEqual(progress, [...progress].sort((a, b) => a - b));
  assert.equal(progress.at(-1), 2);
});

test("fetchSentHeaders pages ids and caps concurrency at 5", async () => {
  let lists = 0, inFlight = 0, maxInFlight = 0, gets = 0;
  const fetchImpl = async (url) => {
    if (url.includes("/messages?")) {
      lists += 1;
      const page = Number(new URL(url).searchParams.get("pageToken") || 0);
      const ids = Array.from({ length: page < 2 ? 500 : 200 }, (_, i) => ({ id: `${page}-${i}` }));
      return res({ messages: ids, nextPageToken: page < 2 ? String(page + 1) : undefined });
    }
    gets += 1; inFlight += 1; maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, 0));
    inFlight -= 1;
    return res({ payload: { headers: [{ name: "To", value: "a@b.com" }, { name: "Date", value: "Mon, 2 Mar 2026 10:00:00 -0800" }] } });
  };
  const sent = await fetchSentHeaders("tok", { fetchImpl, sleep: noSleep });
  assert.equal(lists, 3);
  assert.equal(gets, 1200);
  assert.equal(sent.length, 1200);
  assert.ok(maxInFlight <= 5, `max in flight ${maxInFlight}`);
});

test("fetchSentHeaders gives up after 5 retries and skips that message", async () => {
  const fetchImpl = async (url) => (url.includes("/messages?") ? res({ messages: [{ id: "m1" }] }) : res({}, 503));
  const sent = await fetchSentHeaders("tok", { fetchImpl, sleep: noSleep });
  assert.deepEqual(sent, []);
});

test("Google errors name the API and Google's reason", async () => {
  const fetchImpl = async () => ({
    ok: false, status: 403,
    json: async () => ({ error: { code: 403, message: "Gmail API has not been used in project 728 before or it is disabled.",
      errors: [{ reason: "accessNotConfigured" }], status: "PERMISSION_DENIED" } }),
  });
  await assert.rejects(fetchSentHeaders("tok", { fetchImpl, sleep: noSleep }),
    (e) => e.status === 403 && /Gmail/.test(e.message) && /accessNotConfigured/.test(e.message) && /has not been used/.test(e.message));
});

test("Calendar errors are labeled Calendar", async () => {
  const fetchImpl = async () => ({ ok: false, status: 403, json: async () => ({ error: { message: "nope", errors: [{ reason: "forbidden" }] } }) });
  await assert.rejects(fetchCalendarEvents("tok", { fetchImpl, sleep: noSleep }), (e) => /Calendar/.test(e.message) && /forbidden/.test(e.message));
});

test("recurring instances share an iCalUID but are all kept; true duplicates across calendars are merged", async () => {
  const inst = (start, end) => ({ id: `s_${start}`, iCalUID: "series@google.com", recurringEventId: "s", status: "confirmed",
    summary: "Fundamentals of Agentic AI", start: { dateTime: start }, end: { dateTime: end } });
  const a = inst("2026-09-15T16:00:00-07:00", "2026-09-15T18:00:00-07:00");
  const b = inst("2026-09-22T16:00:00-07:00", "2026-09-22T18:00:00-07:00");
  const fetchImpl = async (url) => {
    if (url.includes("/users/me/calendarList")) {
      return res({ items: [{ id: "me", primary: true, selected: true, timeZone: "America/Los_Angeles" }, { id: "club-cal", selected: true }] });
    }
    return res({ items: url.includes("club-cal") ? [a] : [a, b] });
  };
  const { events } = await fetchCalendarEvents("tok", { fetchImpl });
  assert.equal(events.length, 2);
});

test("fetchSentHeaders asks for Subject, keeps it locally, and never keeps the body snippet", async () => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    if (url.includes("/messages?")) return res({ messages: [{ id: "m1" }] });
    return res({ snippet: "BODY TEXT", payload: { headers: [{ name: "To", value: "a@b.com" }, { name: "Subject", value: "Quick question" }, { name: "Date", value: "Mon, 2 Mar 2026 10:00:00 -0800" }] } });
  };
  const [msg] = await fetchSentHeaders("tok", { fetchImpl, sleep: noSleep });
  assert.ok(urls.some((u) => u.includes("metadataHeaders=Subject")));
  assert.equal(msg.subject, "Quick question");
  assert.equal(JSON.stringify(msg).includes("BODY TEXT"), false);
});

test("fetchSentHeaders reports listed, read, failed, retries and status counts", async () => {
  let n = 0;
  const fetchImpl = async (url) => {
    if (url.includes("/messages?")) return res({ messages: [{ id: "ok1" }, { id: "flaky" }, { id: "dead" }] });
    if (url.includes("/dead")) return res({}, 429);
    if (url.includes("/flaky") && n++ < 2) return res({}, 429);
    return res({ payload: { headers: [{ name: "To", value: "a@b.com" }, { name: "Date", value: "Mon, 2 Mar 2026 10:00:00 -0800" }] } });
  };
  const diag = {};
  const sent = await fetchSentHeaders("tok", { fetchImpl, sleep: noSleep, diag });
  assert.equal(sent.length, 2);
  assert.equal(diag.listed, 3);
  assert.equal(diag.read, 2);
  assert.equal(diag.failed, 1);
  assert.equal(diag.statuses["429"], 2 + 6);
  assert.equal(diag.retries, 2 + 5);
});

const err403 = (reason) => ({ ok: false, status: 403, json: async () => ({ error: { code: 403, errors: [{ reason }], message: reason } }) });
const okMsg = () => res({ payload: { headers: [{ name: "To", value: "a@b.com" }, { name: "Date", value: "Mon, 2 Mar 2026 10:00:00 -0800" }] } });

test("Gmail's 403 userRateLimitExceeded is retried like a 429 and its reason is recorded", async () => {
  let n = 0;
  const fetchImpl = async (url) => (url.includes("/messages?") ? res({ messages: [{ id: "m1" }] }) : (n++ < 2 ? err403("userRateLimitExceeded") : okMsg()));
  const diag = {};
  const sent = await fetchSentHeaders("tok", { fetchImpl, sleep: noSleep, diag, minIntervalMs: 0 });
  assert.equal(sent.length, 1);
  assert.equal(diag.failed, 0);
  assert.equal(diag.retries, 2);
  assert.equal(diag.reasons.userRateLimitExceeded, 2);
});

test("a permission 403 is not retried and is counted as failed with its reason", async () => {
  const fetchImpl = async (url) => (url.includes("/messages?") ? res({ messages: [{ id: "m1" }] }) : err403("insufficientPermissions"));
  const diag = {};
  await fetchSentHeaders("tok", { fetchImpl, sleep: noSleep, diag, minIntervalMs: 0 });
  assert.equal(diag.failed, 1);
  assert.equal(diag.retries, 0);
  assert.equal(diag.reasons.insufficientPermissions, 1);
});

test("requests are paced: message reads wait minIntervalMs between starts", async () => {
  const waits = [];
  const fetchImpl = async (url) => (url.includes("/messages?") ? res({ messages: [{ id: "a" }, { id: "b" }, { id: "c" }] }) : okMsg());
  await fetchSentHeaders("tok", { fetchImpl, sleep: async (ms) => { waits.push(ms); }, minIntervalMs: 25, now: (() => { let t = 0; return () => t; })() });
  assert.deepEqual(waits.filter((w) => w > 0), [25, 50]);
});

test("fetchSentHeaders reports progress as (done, total)", async () => {
  const calls = [];
  const fetchImpl = async (url) => (url.includes("/messages?") ? res({ messages: [{ id: "a" }, { id: "b" }] }) : okMsg());
  await fetchSentHeaders("tok", { fetchImpl, sleep: noSleep, minIntervalMs: 0, onProgress: (d, t) => calls.push([d, t]) });
  assert.deepEqual(calls.at(-1), [2, 2]);
  assert.ok(calls.every(([, t]) => t === 2));
});

test("F10: Gmail-created events (flights, reservations) are skipped; event time zone and attendee names are kept", async () => {
  const fetchImpl = async (url) => {
    if (url.includes("/users/me/calendarList")) return res({ items: [{ id: "me", primary: true, selected: true, timeZone: "America/Los_Angeles" }] });
    return res({ items: [
      { id: "f", iCalUID: "f", status: "confirmed", eventType: "fromGmail", summary: "Flight UA 837", start: { dateTime: "2026-05-11T22:00:00-07:00" }, end: { dateTime: "2026-05-12T01:15:00-07:00" } },
      { id: "t", iCalUID: "t", status: "confirmed", summary: "Company visit", start: { dateTime: "2026-05-12T15:00:00+09:00", timeZone: "Asia/Tokyo" }, end: { dateTime: "2026-05-12T17:30:00+09:00", timeZone: "Asia/Tokyo" },
        attendees: [{ email: "me@berkeley.edu", self: true, responseStatus: "accepted" }, { email: "jdoe@berkeley.edu", displayName: "Jordan Doe", responseStatus: "accepted" }] },
    ] });
  };
  const { events } = await fetchCalendarEvents("tok", { fetchImpl });
  assert.deepEqual(events.map((e) => e.summary), ["Company visit"]);
  assert.equal(events[0].timeZone, "Asia/Tokyo");
  assert.equal(events[0].attendees[1].name, "Jordan Doe");
});

test("F12: retry backoff has jitter so parallel readers don't retry in lockstep", async () => {
  const waits = [];
  let n = 0;
  const fetchImpl = async (url) => (url.includes("/messages?") ? res({ messages: [{ id: "m" }] }) : (n++ < 1 ? res({}, 429) : okMsg()));
  await fetchSentHeaders("tok", { fetchImpl, sleep: async (ms) => { waits.push(ms); }, minIntervalMs: 0, random: () => 1 });
  assert.deepEqual(waits, [1250]); // 1000 * 2^0 * (0.75 + 0.5 * 1)
});

test("CR4/R2: events carry calendar ownership; birthday events are skipped", async () => {
  const fetchImpl = async (url) => {
    if (url.includes("/users/me/calendarList")) return res({ items: [
      { id: "me", primary: true, selected: true, accessRole: "owner", timeZone: "America/Los_Angeles" },
      { id: "friend", selected: true, accessRole: "reader" } ] });
    const base = { status: "confirmed", start: { dateTime: "2026-03-03T10:00:00-08:00" }, end: { dateTime: "2026-03-03T11:00:00-08:00" } };
    if (url.includes("/friend/")) return res({ items: [{ ...base, id: "f1", iCalUID: "f1", summary: "Their thing" }] });
    return res({ items: [{ ...base, id: "m1", iCalUID: "m1", summary: "Mine" }, { ...base, id: "b", iCalUID: "b", eventType: "birthday", summary: "Sarah Chen's birthday" }] });
  };
  const { events } = await fetchCalendarEvents("tok", { fetchImpl });
  const by = Object.fromEntries(events.map((e) => [e.summary, e]));
  assert.equal(by["Mine"].ownCalendar, true);
  assert.equal(by["Their thing"].ownCalendar, false);
  assert.equal(by["Sarah Chen's birthday"], undefined);
});
