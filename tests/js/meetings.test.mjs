// "Meetings & coffee chats" counts real meetings with other people (Travis's November calendar, 2026-12-02).
import { test } from "node:test";
import assert from "node:assert/strict";
import { coffeeChats } from "../../public/js/stats/calendar.js";
import { ev, who } from "./fixtures/events.mjs";

const LA = "America/Los_Angeles";
const at = (summary, mins, extra = {}) => {
  const s = Date.parse("2026-11-10T13:00:00-08:00");
  const e = ev({ start: new Date(s).toISOString(), end: new Date(s + mins * 60000).toISOString(), summary, ...extra });
  return e;
};
const group = (n) => Array.from({ length: n }, (_, i) => who(`p${i}@berkeley.edu`));

test("group meetings, long 1:1s and recurring team meetings count", () => {
  for (const e of [at("NPD Sync", 45, { attendees: group(3) }), at("Acme.ai Proj3 Check-in", 30, { attendees: group(4) }),
    at("AI PPT Team Meeting", 45, { attendees: group(5) }), at("Team 5 - Team Coaching w/ Coach", 30, { attendees: group(6) }),
    at("Travis Fraser and The eHub at Berkeley", 60, { attendees: group(1) }),
    at("HSA and ISR Onboarding: Part 1 in C325", 90, { attendees: group(17), recurring: true })]) {
    assert.equal(coffeeChats([e], LA).count, 1, e.summary);
  }
});

test("someone else organized it: counts even when only you are on the attendee list", () => {
  const sierra = at("Startup Conversation", 25); sierra.organizerSelf = false;
  const r2 = at("Travis Fraser <> Startup", 30); r2.organizerSelf = false;
  assert.equal(coffeeChats([sierra, r2], LA).count, 2);
});

test("booking-tool copies and HSA bookings with no attendees count by title", () => {
  const evs = [at("30 Minute Meeting with Jordan Reyes", 30, { organizerSelf: true }), at("Mentor eHub Chat (Customer Discovery)", 15),
    at("Travis' Schedule (Sam Okafor)", 20), at("Travis’ Schedule (Riley .)", 20)];
  evs.forEach((e) => { e.attendees = e.attendees.filter((a) => a.self); });
  assert.equal(coffeeChats(evs, LA).count, 4);
});

test("events, talks, parties, classes and personal blocks are not meetings", () => {
  const evs = [at("Fireside Chat w/ CEO", 60), at("Leading at the Edge: Alex Schultz", 60), at("HSA Info Session", 75, { attendees: group(1) }),
    at("Gym", 60), at("Focus block", 120), at("Big Game Tailgate", 180, { attendees: group(3) }), at("Haas All-School Town Hall", 60, { attendees: group(40) })];
  const party = at("Rooftop", 120); party.description = "https://partiful.com/e/x";
  assert.equal(coffeeChats([...evs, party], LA).count, 0);
});

test("class sessions never count as meetings, even with attendees", () => {
  const weeks = Array.from({ length: 5 }, (_, i) => {
    const s = Date.parse("2026-09-15T11:00:00-07:00") + i * 7 * 86400000;
    return ev({ start: new Date(s).toISOString(), end: new Date(s + 90 * 60000).toISOString(), summary: "MBA290N Managing NPD", recurring: true, attendees: group(30).slice(0, 8) });
  });
  assert.equal(coffeeChats(weeks, LA).count, 0);
});
