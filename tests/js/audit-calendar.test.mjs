// Regression tests for the independent measurement audit (2026-12-02), calendar side.
import { test } from "node:test";
import assert from "node:assert/strict";
import { classHours, coffeeChats, busiestWeek, latestNight, b2bStreak, meetingHours, partifulEvents } from "../../public/js/stats/calendar.js";
import { ev, who } from "./fixtures/events.mjs";

const LA = "America/Los_Angeles";
function weekly(summary, { weeks = 15, start = "2026-09-15T11:00:00-07:00", mins = 60, location = "", ...extra } = {}) {
  return Array.from({ length: weeks }, (_, i) => {
    const s = new Date(Date.parse(start) + i * 7 * 86400000);
    return ev({ start: s.toISOString(), end: new Date(s.getTime() + mins * 60000).toISOString(), summary, location, recurring: true, ...extra });
  });
}

test("F2: weekly team/board/committee/fellows/study-group/workstream series are not class", () => {
  for (const t of ["Leadership Team", "Finance Board", "Marketing Committee weekly", "Venture Fellows", "Innovation Lab team",
    "Strategy workstream", "Operations team weekly", "Accounting study group", "Pricing project team"]) {
    assert.equal(classHours(weekly(t), LA), 0, t);
  }
  assert.equal(classHours(weekly("HSA weekly", { location: "Chou N370" }), LA), 0);
});

test("F2: real classes with 'social', 'interviews', 'data', 'decisions', 'problem solving' in the title count", () => {
  for (const t of ["Social Sector Solutions", "Corporate Social Responsibility", "Customer Interviews for Product Discovery",
    "Data & Decisions", "Problem Finding, Problem Solving"]) {
    assert.equal(classHours(weekly(t, { weeks: 5, mins: 90 }), LA), 7.5, t);
  }
});

test("F2: EWMBA blocks up to 6 hours count", () => {
  assert.equal(classHours(weekly("EWMBA 201 Microeconomics", { weeks: 4, mins: 300, start: "2026-09-19T09:00:00-07:00" }), LA), 20);
});

test("F2: the same class from two feeds (different titles, same slot) counts once", () => {
  const a = weekly("MBA290N Managing NPD", { weeks: 6, mins: 90, location: "N370" });
  const b = weekly("MBA 290N - Managing the New Product Development Process", { weeks: 6, mins: 90 });
  assert.equal(classHours([...a, ...b], LA), 9);
});

test("F6: identical duplicates and overlaps don't inflate coffee, streak, busiest week, or meeting hours", () => {
  const mk = () => ev({ start: "2026-03-03T10:00:00-08:00", end: "2026-03-03T10:30:00-08:00", summary: "Coffee chat", attendees: [who("a@bain.com")] });
  const dupes = [mk(), mk(), mk()];
  assert.equal(coffeeChats(dupes, LA).count, 1);
  assert.equal(b2bStreak(dupes, LA), 1);
  const overlap = [ev({ start: "2026-04-06T09:00:00-07:00", end: "2026-04-06T11:00:00-07:00", summary: "A" }),
    ev({ start: "2026-04-06T10:00:00-07:00", end: "2026-04-06T12:00:00-07:00", summary: "B" })];
  assert.equal(busiestWeek(overlap, LA).hours, 3);
  assert.equal(meetingHours(overlap, LA), 3);
  assert.equal(b2bStreak(overlap, LA), 1);
});

test("F6: invites the user never answered (and didn't organize) are excluded", () => {
  const unanswered = Array.from({ length: 5 }, (_, i) => ev({ start: `2026-04-07T${String(9 + i).padStart(2, "0")}:00:00-07:00`,
    end: `2026-04-07T${String(10 + i).padStart(2, "0")}:00:00-07:00`, summary: `Mass invite ${i}`, selfResponse: "needsAction" }));
  assert.equal(b2bStreak(unanswered, LA), 0);
  assert.equal(busiestWeek(unanswered, LA), null);
});

test("F10: latest night uses the event's own time zone and ignores flights and sub-10-minute reminders", () => {
  const tokyo = ev({ start: "2026-05-12T15:00:00+09:00", end: "2026-05-12T17:30:00+09:00", summary: "Company visit" });
  tokyo.timeZone = "Asia/Tokyo";
  tokyo.organizerSelf = true; // the user's own trek event
  const home = ev({ start: "2026-05-20T21:00:00-07:00", end: "2026-05-20T22:30:00-07:00", summary: "Study" });
  assert.equal(latestNight([tokyo, home], LA).endLocal, "22:30");
  const due = ev({ start: "2026-05-21T23:59:00-07:00", end: "2026-05-22T00:00:00-07:00", summary: "Assignment due" });
  assert.equal(latestNight([home, due], LA).endLocal, "22:30");
});

test("F11: meetings ignore fireside/group chats and ChatGPT; weekly 1:1s count each week", () => {
  const one = (t, extra = {}) => ev({ start: "2026-03-04T10:00:00-08:00", end: "2026-03-04T10:30:00-08:00", summary: t, ...extra });
  const decoys = [one("Fireside Chat w/ CEO"), one("ChatGPT workshop"), one("Group chat planning")];
  assert.equal(coffeeChats(decoys, LA).count, 0);
  assert.equal(coffeeChats(weekly("Coach 1:1", { weeks: 6, mins: 30, attendees: [who("coach@berkeley.edu")] }), LA).count, 6);
  assert.equal(coffeeChats([one("Coffee chat"), one("Quick chat with Sam")], LA).count, 2);
});

test("F11: Partiful ignores planning syncs and unanswered invites", () => {
  const p = (t, extra = {}) => ev({ start: "2026-04-01T20:00:00-07:00", end: "2026-04-01T23:00:00-07:00", summary: t, ...extra });
  const link = p("Spring Fling"); link.description = "https://partiful.com/e/abc";
  const unanswered = p("Rooftop"); unanswered.description = "https://partiful.com/e/def"; unanswered.selfResponse = "needsAction";
  assert.deepEqual(partifulEvents([link, p("Partiful planning sync"), unanswered]), { events: 1 });
});

test("CR4: events on calendars the user doesn't own (shared/subscribed), with no response, aren't the user's meetings", () => {
  const theirs = ev({ start: "2026-03-03T10:00:00-08:00", end: "2026-03-03T10:30:00-08:00", summary: "Coffee chat with alumni", attendees: [who("a@x.com")], selfResponse: null });
  theirs.ownCalendar = false;
  assert.equal(coffeeChats([theirs], LA).count, 0);
  assert.equal(busiestWeek([theirs], LA), null);
  const mine = { ...theirs, selfResponse: "accepted" };
  assert.equal(coffeeChats([mine], LA).count, 1);
});

test("CR4: a subscribed class feed (not owned, no response) still counts toward class hours", () => {
  const feed = weekly("COMPSCI 260A", { weeks: 4, mins: 90, selfResponse: null }).map((e) => ({ ...e, ownCalendar: false }));
  assert.equal(classHours(feed, LA), 6);
});

test("CR5: latest night uses the user's zone for invites organized by someone else", () => {
  const nyInvite = ev({ start: "2026-04-14T19:00:00-07:00", end: "2026-04-14T20:00:00-07:00", summary: "Recruiter call" });
  nyInvite.timeZone = "America/New_York";
  nyInvite.organizerSelf = false;
  assert.equal(latestNight([nyInvite], LA).endLocal, "20:00");
  const mineAbroad = { ...nyInvite, organizerSelf: true, timeZone: "Asia/Tokyo" };
  assert.equal(latestNight([mineAbroad], LA).endLocal, "12:00");
});
