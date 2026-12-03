import { test } from "node:test";
import assert from "node:assert/strict";
import { classHours, coffeeChats, busiestWeek, latestNight, b2bStreak, meetingHours } from "../../public/js/stats/calendar.js";
import { ev, who } from "./fixtures/events.mjs";

const LA = "America/Los_Angeles";
// A weekly series: `weeks` sessions, 7 days apart, starting on a 2026 Fall Monday/Tuesday.
function weekly(summary, { weeks = 6, start = "2026-09-15T11:00:00-07:00", mins = 90, location = "", recurring = true, ...extra } = {}) {
  return Array.from({ length: weeks }, (_, i) => {
    const s = new Date(Date.parse(start) + i * 7 * 86400000);
    return ev({ start: s.toISOString(), end: new Date(s.getTime() + mins * 60000).toISOString(), summary, location, recurring, ...extra });
  });
}
const mba = (day) => ev({ start: `2026-02-${day}T09:00:00-08:00`, end: `2026-02-${day}T10:30:00-08:00`, summary: "MBA 205 Leading People", recurring: true });

test("classHours counts a weekly class with a Haas room code and no course code", () => {
  assert.equal(classHours(weekly("Managing the New Product Development Process", { location: "N370" }), LA), 9.0);
});

test("classHours counts course codes without a space and non-Haas courses", () => {
  assert.equal(classHours(weekly("MBA290N-1 - Managing NPD", { weeks: 4, mins: 60 }), LA), 4.0);
  assert.equal(classHours(weekly("COMPSCI 260A", { weeks: 4, mins: 90, location: "Jacobs Hall 310" }), LA), 6.0);
});

test("classHours counts a weekly subject-titled class with no location", () => {
  assert.equal(classHours(weekly("Entrepreneurship", { weeks: 5, mins: 210 }), LA), 17.5);
  assert.equal(classHours(weekly("Fundamentals of Agentic AI", { weeks: 4, mins: 120, location: "N570" }), LA), 8.0);
});

test("classHours counts repeated non-recurring events with a weekly cadence", () => {
  assert.equal(classHours(weekly("Leading People", { weeks: 5, mins: 60, location: "Chou N270", recurring: false }), LA), 5.0);
});

test("classHours ignores office hours, club meetings, gym, and non-class weekly events", () => {
  const notClass = [
    ...weekly("HSA Office Hours - S420K", { mins: 180 }),
    ...weekly("Consulting Club Weekly Meeting", { location: "Chou N500" }),
    ...weekly("Gym"),
    ...weekly("Case prep", { location: "C250" }),
    ...weekly(" Campus Visitation: HSA Info Session", { mins: 75, location: "Cheit Hall, Berkeley Room C250" }),
    ...weekly("Admissions Panel", { location: "Chou N270" }),
    ...weekly("Recruiting Reception", { location: "Spieker Forum" }),
  ];
  assert.equal(classHours(notClass, LA), 0);
});

test("classHours needs at least 4 weeks of cadence", () => {
  assert.equal(classHours(weekly("Negotiations", { weeks: 3, location: "Cheit C220" }), LA), 0);
  assert.equal(classHours([mba("02"), mba("04")], LA), 0);
});

test("classHours is 0 when no class-like events exist", () => {
  assert.equal(classHours([ev({ start: "2026-02-02T09:00:00-08:00", end: "2026-02-02T10:00:00-08:00", recurring: true })], LA), 0);
});

test("declined sessions are excluded", () => {
  const sessions = weekly("Strategy", { weeks: 5, mins: 60, location: "N470" });
  sessions[4] = { ...sessions[4], selfResponse: "declined" };
  assert.equal(classHours(sessions, LA), 4.0);
});

test("all-day and multi-day events are excluded from busiestWeek", () => {
  const normal = ev({ start: "2026-04-06T09:00:00-07:00", end: "2026-04-06T11:00:00-07:00" });
  const trek = ev({ start: "2026-04-13", end: "2026-04-14", summary: "Trek: NYC", allDay: true });
  const multi = ev({ start: "2026-04-13T08:00:00-07:00", end: "2026-04-16T08:00:00-07:00", summary: "Conference" });
  assert.deepEqual(busiestWeek([normal, trek, multi], LA), { hours: 2, weekOf: "2026-04-06" });
});

test("coffeeChats counts short 1:1s and coffee-titled events only", () => {
  const oneOnOne = ev({ start: "2026-03-02T10:00:00-08:00", end: "2026-03-02T10:30:00-08:00", attendees: [who("a@mckinsey.com")] });
  const titled = ev({ start: "2026-03-03T10:00:00-08:00", end: "2026-03-03T10:30:00-08:00", summary: "Coffee w/ Sam", attendees: [who("b@x.com"), who("c@y.com")] });
  const long = ev({ start: "2026-03-04T10:00:00-08:00", end: "2026-03-04T11:00:00-08:00", attendees: [who("d@bain.com")] });
  const r = coffeeChats([oneOnOne, titled, long], LA);
  assert.equal(r.count, 2);
  assert.deepEqual(r.events.map((e) => e.id), [oneOnOne.id, titled.id]);
});

test("latestNight ranks 01:30 after 23:00", () => {
  const late = ev({ start: "2026-03-04T00:30:00-08:00", end: "2026-03-04T01:30:00-08:00" });
  const eleven = ev({ start: "2026-03-05T22:00:00-08:00", end: "2026-03-05T23:00:00-08:00" });
  assert.deepEqual(latestNight([eleven, late], LA), { endLocal: "01:30", date: "2026-03-04" });
});

test("latestNight uses the calendar time zone, not UTC or the browser", () => {
  const e = ev({ start: "2026-03-04T08:30:00Z", end: "2026-03-04T09:30:00Z" });
  assert.equal(latestNight([e], "America/New_York").endLocal, "04:30");
  assert.equal(latestNight([e], LA).endLocal, "01:30");
});

test("busiestWeek reports the Monday of a Sunday-heavy week", () => {
  const sun = ev({ start: "2026-05-17T09:00:00-07:00", end: "2026-05-17T12:00:00-07:00" });
  assert.equal(busiestWeek([sun], LA).weekOf, "2026-05-11");
});

test("busiestWeek is null with no countable events", () => {
  assert.equal(busiestWeek([], LA), null);
});

test("b2bStreak finds the longest chain with gaps of 10 minutes or less", () => {
  const t = (s, e) => ev({ start: `2026-03-10T${s}:00-07:00`, end: `2026-03-10T${e}:00-07:00` });
  assert.equal(b2bStreak([t("09:00", "09:50"), t("09:55", "10:45"), t("10:45", "11:30"), t("13:00", "14:00")], LA), 3);
});

test("meetingHours sums countable events", () => {
  assert.equal(meetingHours([mba("02"), mba("04")], LA), 3.0);
});

import { partifulEvents } from "../../public/js/stats/calendar.js";

test("partifulEvents counts description links and Partiful titles", () => {
  const link = ev({ start: "2026-11-21T11:00:00-08:00", end: "2026-11-21T15:00:00-08:00", summary: "Tailgate" });
  link.description = "RSVP Here: https://partiful.com/e/EXAMPLEcccc2222dddd?c=x";
  const titled = ev({ start: "2026-02-14T20:00:00-08:00", end: "2026-02-15T00:00:00-08:00", summary: "Savvy Party (Check Partiful)" });
  const hosted = ev({ start: "2026-11-21T07:00:00-08:00", end: "2026-11-21T09:00:00-08:00", summary: "Pregame" });
  hosted.description = "Full details at: https://partiful.com/e/EXAMPLEaaaa1111bbbb";
  hosted.organizerSelf = true;
  const plain = ev({ start: "2026-03-01T10:00:00-08:00", end: "2026-03-01T11:00:00-08:00", summary: "Case prep" });
  plain.description = "partiful is not a link here";
  assert.deepEqual(partifulEvents([link, titled, hosted, plain]), { events: 3 });
});

test("partifulEvents excludes declined but keeps all-day and long parties", () => {
  const declined = ev({ start: "2026-05-01T20:00:00-07:00", end: "2026-05-01T23:00:00-07:00", summary: "Partiful rager", selfResponse: "declined" });
  const allDay = ev({ start: "2026-05-02", end: "2026-05-03", summary: "Day party", allDay: true });
  allDay.description = "https://partiful.com/e/abc";
  const long = ev({ start: "2026-05-03T12:00:00-07:00", end: "2026-05-03T18:00:00-07:00", summary: "BBQ", location: "Partiful link in bio" });
  assert.deepEqual(partifulEvents([declined, allDay, long]), { events: 2 });
});
