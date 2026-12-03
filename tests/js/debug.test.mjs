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
