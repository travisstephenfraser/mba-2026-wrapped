import { test } from "node:test";
import assert from "node:assert/strict";
import { calibrationReport } from "../../public/js/debug.js";
import { classmateScores } from "../../public/js/stats/people.js";
import { ev, who } from "./fixtures/events.mjs";

const LA = "America/Los_Angeles";
const ME = "me@berkeley.edu";

test("calibrationReport groups class hours and coffee chats by local month with the events behind them", () => {
  const events = [
    ...["2026-02-09", "2026-02-16", "2026-02-23"].map((d) => ev({ start: `${d}T09:00:00-08:00`, end: `${d}T10:30:00-08:00`, summary: "MBA 205", recurring: true })),
    ev({ start: "2026-03-02T09:00:00-08:00", end: "2026-03-02T10:00:00-08:00", summary: "MBA 205", recurring: true }),
    ev({ start: "2026-03-03T10:00:00-08:00", end: "2026-03-03T10:30:00-08:00", summary: "Coffee", attendees: [who("a@bain.com")] }),
    ev({ start: "2026-03-31T23:30:00-07:00", end: "2026-04-01T00:00:00-07:00", summary: "Late coffee", attendees: [who("b@bain.com")] }),
  ];
  const r = calibrationReport({ events, sent: [], selfEmail: ME, tz: LA, dropped: [] });
  assert.equal(r.classByMonth["2026-02"].hours, 4.5);
  assert.equal(r.classByMonth["2026-03"].hours, 1.0);
  assert.equal(r.coffeeByMonth["2026-03"].count, 2);
  assert.deepEqual(r.coffeeByMonth["2026-03"].events.map((e) => e.summary), ["Coffee", "Late coffee"]);
  assert.equal(r.classByMonth["2026-02"].events[0].date, "2026-02-09");
});

test("calibrationReport lists the busiest week's events and passes dropped reasons through", () => {
  const events = [ev({ start: "2026-04-06T09:00:00-07:00", end: "2026-04-06T11:00:00-07:00", summary: "Case prep" })];
  const r = calibrationReport({ events, sent: [], selfEmail: ME, tz: LA, dropped: [{ card: "class_hours", reason: "empty" }] });
  assert.equal(r.busiestWeek.weekOf, "2026-04-06");
  assert.deepEqual(r.busiestWeek.events.map((e) => e.summary), ["Case prep"]);
  assert.deepEqual(r.dropped, [{ card: "class_hours", reason: "empty" }]);
});

test("classmateScores ranks candidates and topClassmate agrees with it", () => {
  const events = [ev({ start: "2026-03-02T10:00:00-08:00", end: "2026-03-02T11:00:00-08:00", attendees: [who("ana@berkeley.edu")] })];
  const sent = [{ date: "2026-03-01T00:00:00Z", to: ["bo@berkeley.edu", "ana@berkeley.edu"], cc: [] }, { date: "2026-03-01T00:00:00Z", to: ["ana@berkeley.edu"], cc: [] }];
  const s = classmateScores(events, sent, ME);
  assert.deepEqual(s.map((x) => x.email), ["ana@berkeley.edu", "bo@berkeley.edu"]);
  assert.equal(s[0].sharedMeetings + s[0].emails, 3);
});

import { classDiagnosis } from "../../public/js/stats/calendar.js";

function weekly(summary, weeks, extra = {}) {
  return Array.from({ length: weeks }, (_, i) => {
    const s = new Date(Date.parse("2026-09-15T11:00:00-07:00") + i * 7 * 86400000);
    return ev({ start: s.toISOString(), end: new Date(s.getTime() + 90 * 60000).toISOString(), summary, recurring: true, ...extra });
  });
}

test("classDiagnosis explains every repeated title: counted or why not", () => {
  const events = [
    ...weekly("Fundamentals of Agentic AI", 5, { location: "N570" }),
    ...weekly("HSA Office Hours - S420K", 6),
    ...weekly("Negotiations", 3, { location: "C220" }),
    ...weekly("Pickup basketball", 6),
  ];
  const d = Object.fromEntries(classDiagnosis(events, LA).map((g) => [g.title, g]));
  assert.deepEqual([d["Fundamentals of Agentic AI"].counted, d["Fundamentals of Agentic AI"].sessions, d["Fundamentals of Agentic AI"].hours], [true, 5, 7.5]);
  assert.match(d["HSA Office Hours - S420K"].reason, /not a class/);
  assert.match(d["Negotiations"].reason, /3 weeks/);
  assert.match(d["Pickup basketball"].reason, /doesn.t sound like a class/);
});

test("calibrationReport groups coffee chats and partiful events by title", () => {
  const coffee = (d, t, who_) => ev({ start: `2026-03-${d}T10:00:00-08:00`, end: `2026-03-${d}T10:30:00-08:00`, summary: t, attendees: [who(who_)] });
  const p = ev({ start: "2026-04-01T20:00:00-07:00", end: "2026-04-01T23:00:00-07:00", summary: "Spring Fling" });
  p.description = "https://partiful.com/e/abc";
  const r = calibrationReport({ events: [coffee("02", "Coffee chat", "a@bain.com"), coffee("09", "Coffee chat", "b@bcg.com"), coffee("10", "Intro call", "c@x.com"), p],
    sent: [], selfEmail: ME, tz: LA, dropped: [] });
  assert.deepEqual(r.coffeeByTitle, [{ title: "Coffee chat", count: 2 }, { title: "Intro call", count: 1 }]);
  assert.deepEqual(r.partifulByTitle, [{ title: "Spring Fling", count: 1 }]);
  assert.ok(Array.isArray(r.classDiagnosis));
});

test("calibrationReport lists top external domains with bucket and how it was classified", () => {
  const m = (email) => ev({ start: "2026-03-02T10:00:00-08:00", end: "2026-03-02T11:00:00-08:00", attendees: [who(email)] });
  const r = calibrationReport({ events: [m("a@acme.ai"), m("b@acme.ai"), m("c@mckinsey.com"), m("d@bakery.com")], sent: [], selfEmail: ME, tz: LA, dropped: [] });
  assert.deepEqual(r.domains[0], { domain: "acme.ai", count: 2, bucket: "tech", via: "pattern" });
  assert.ok(r.domains.some((d) => d.domain === "bakery.com" && d.via === "unknown"));
});

test("calibrationReport shows the clique, each candidate's vibe, and the scored wacky shortlist", async () => {
  const { ev, who } = await import("./fixtures/events.mjs");
  const crew = ["ana@berkeley.edu", "bo@berkeley.edu"];
  const day = (d, summary, attendees = []) => ev({ start: `2026-04-${d}T10:00:00-07:00`, end: `2026-04-${d}T11:00:00-07:00`, summary, attendees: attendees.map(who) });
  const events = [day("01", "Case prep", crew), day("02", "Mock interview", crew), day("03", "Case drill", crew), day("04", "Goat yoga")];
  const r = calibrationReport({ events, sent: [], selfEmail: ME, tz: LA, dropped: [] });
  assert.deepEqual(r.clique, { members: crew, gatherings: 3, vibe: "recruiting" });
  assert.equal(r.candidates[0].vibe, "recruiting");
  assert.deepEqual(r.wacky.map((w) => w.title), ["Goat yoga"]);
  assert.ok(r.wacky[0].score >= 3);
  assert.ok(calibrationReport({ events: [], sent: [], selfEmail: ME, tz: LA, dropped: [] }).clique.error);
});
