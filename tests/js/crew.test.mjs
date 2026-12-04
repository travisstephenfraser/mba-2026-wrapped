import { test } from "node:test";
import assert from "node:assert/strict";
import { meetingKind, vibeOf, partnerVibe, clique, VIBES } from "../../public/js/stats/crew.js";
import { DegenerateStatError } from "../../public/js/stats/people.js";
import { ev, who } from "./fixtures/events.mjs";

const ME = "me@berkeley.edu";
let day = 1;
// Each call is a new day, so one-off events never collide on start time.
const meet = (summary, emails, extra = {}) => {
  const d = String(day++).padStart(2, "0");
  return ev({ start: `2026-04-${d}T10:00:00-07:00`, end: `2026-04-${d}T11:00:00-07:00`, summary, attendees: emails.map(who), ...extra });
};

test("meetingKind sorts titles into vibes, most specific first", () => {
  assert.equal(meetingKind("Case prep: market sizing"), "recruiting");
  assert.equal(meetingKind("Mock interview round"), "recruiting");
  assert.equal(meetingKind("Midterm study sesh"), "study");
  assert.equal(meetingKind("Strategy group project sync"), "group_project");
  assert.equal(meetingKind("Final deck review"), "group_project");
  assert.equal(meetingKind("Consulting Club board meeting"), "club");
  assert.equal(meetingKind("Pregame + karaoke"), "social");
  assert.equal(meetingKind("Coffee w/"), "coffee");
  assert.equal(meetingKind("Catch up"), "coffee");
  assert.equal(meetingKind("Thing"), null);
});

test("vibeOf picks the most common kind and calls all-unlabeled meetings a mystery", () => {
  assert.equal(vibeOf(["Team project sync", "Deck review", "Coffee"]), "group_project");
  assert.equal(vibeOf(["Thing", "Stuff"]), "mystery");
  assert.equal(vibeOf([]), "mystery");
});

test("every vibe has a partner line and a crew line, with no digits", () => {
  for (const [id, v] of Object.entries(VIBES)) {
    assert.ok(v.partner && v.crew, id);
    assert.equal(/\d/.test(v.partner + v.crew), false, id);
  }
});

test("partnerVibe reads only the small meetings you actually shared with that person", () => {
  const events = [
    meet("Strategy project sync", ["ana@berkeley.edu"]),
    meet("Group project work session", ["ana@berkeley.edu"]),
    meet("Coffee", ["ana@berkeley.edu"]),
    meet("Karaoke", ["bo@berkeley.edu"]),
    meet("Party", ["ana@berkeley.edu"], { selfResponse: "declined" }),
    meet("Party", ["ana@berkeley.edu"], { selfResponse: "declined" }),
  ];
  assert.equal(partnerVibe(events, "ana@berkeley.edu"), "group_project");
  assert.equal(partnerVibe(events, "bo@berkeley.edu"), "social");
});

test("partnerVibe counts a weekly recurring series once", () => {
  const weekly = [1, 2, 3, 4, 5].map(() => meet("Club board meeting", ["ana@berkeley.edu"], { recurring: true }));
  const events = [...weekly, meet("Case prep", ["ana@berkeley.edu"]), meet("Mock interview", ["ana@berkeley.edu"])];
  assert.equal(partnerVibe(events, "ana@berkeley.edu"), "recruiting");
});

const crew = ["ana@berkeley.edu", "bo@berkeley.edu", "cy@berkeley.edu"];

test("clique finds the group that keeps showing up together", () => {
  const events = [
    meet("Project sync", crew), meet("Deck review", crew), meet("Group project crunch", crew),
    meet("Project sync 2", [...crew.slice(0, 2), "dee@berkeley.edu"]),
    meet("Coffee", ["eve@berkeley.edu"]), // a 1:1 isn't a group
  ];
  const c = clique(events, ME);
  assert.deepEqual(c.members.map((m) => m.email).sort(), crew);
  assert.equal(c.gatherings, 3);
  assert.equal(c.vibe, "group_project");
});

test("clique grows past a pair only while the group still meets often enough", () => {
  const events = [
    meet("Trivia", crew.slice(0, 2)), meet("Trivia", crew.slice(0, 2)), meet("Dinner", [...crew.slice(0, 2), "dee@berkeley.edu"]),
    meet("Hike", crew),
  ];
  const c = clique(events, ME);
  assert.deepEqual(c.members.map((m) => m.email).sort(), crew.slice(0, 2));
  assert.equal(c.gatherings, 4);
});

test("clique throws below three gatherings, and ignores lists, outsiders, big events and declines", () => {
  const big = Array.from({ length: 9 }, (_, i) => `p${i}@berkeley.edu`);
  const events = [
    meet("Sync", crew), meet("Sync again", crew),
    meet("All hands", big), meet("All hands", big), meet("All hands", big),
    meet("Client call", ["a@mckinsey.com", "b@mckinsey.com"]), meet("Client call", ["a@mckinsey.com", "b@mckinsey.com"]),
    meet("Client call", ["a@mckinsey.com", "b@mckinsey.com"]),
    meet("Announcements", ["mba-announce@haas.berkeley.edu", "ana@berkeley.edu"]),
    meet("Skipped", crew, { selfResponse: "declined" }),
  ];
  assert.throws(() => clique(events, ME), DegenerateStatError);
});

// A real series: every instance shares one iCalUID, one week apart.
const weekly = (summary, attendees, weeks, uid) => Array.from({ length: weeks }, (_, i) => ({
  ...ev({ start: `2026-05-${String(4 + 7 * i).padStart(2, "0")}T09:00:00-07:00`, end: `2026-05-${String(4 + 7 * i).padStart(2, "0")}T10:00:00-07:00`,
    summary, recurring: true, attendees }), iCalUID: uid }));

test("clique counts every meeting of a weekly series, so a standing core team is found, and keeps display names", () => {
  const named = crew.map((email, i) => ({ ...who(email), name: ["Ana Lee", "Bo", "cy"][i] }));
  const c = clique(weekly("Core team", named, 4, "core-series"), ME);
  assert.equal(c.gatherings, 4);
  assert.deepEqual(c.members.map((m) => m.name), ["Ana", "Bo", "Cy"]);
});

test("clique counts the same meeting copied onto two calendars once", () => {
  const series = weekly("Core team", crew.map(who), 3, "core-series");
  assert.equal(clique([...series, ...series.map((e) => ({ ...e, id: `${e.id}-copy` }))], ME).gatherings, 3);
});

test("clique keeps two different groups' same-titled series apart", () => {
  const a = weekly("Team sync", ["ana@berkeley.edu", "bo@berkeley.edu"].map(who), 3, "series-a");
  const b = weekly("Team sync", ["zed@berkeley.edu", "yan@berkeley.edu"].map(who), 3, "series-b");
  const c = clique([...a, ...b], ME); // merged by title, they'd be one gathering and no clique at all
  assert.equal(c.gatherings, 3);
  assert.deepEqual(c.members.map((m) => m.email), ["ana@berkeley.edu", "bo@berkeley.edu"]);
});

test("clique is deterministic when pairs tie", () => {
  const events = [
    ...[1, 2, 3].map(() => meet("Study group", ["zed@berkeley.edu", "yan@berkeley.edu"])),
    ...[1, 2, 3].map(() => meet("Study group", ["ana@berkeley.edu", "bo@berkeley.edu"])),
  ];
  assert.deepEqual(clique(events, ME).members.map((m) => m.email), ["ana@berkeley.edu", "bo@berkeley.edu"]);
  assert.deepEqual(clique([...events].reverse(), ME).members.map((m) => m.email), ["ana@berkeley.edu", "bo@berkeley.edu"]);
});
