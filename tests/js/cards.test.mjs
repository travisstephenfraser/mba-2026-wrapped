import { test } from "node:test";
import assert from "node:assert/strict";
import { fillPlaceholders, cardModels } from "../../public/js/cards.js";

test("fillPlaceholders swaps known placeholders locally", () => {
  assert.equal(fillPlaceholders("Hi {first_name}", { first_name: "Ana" }), "Hi Ana");
});

test("fillPlaceholders never leaves braces when a value is missing", () => {
  assert.equal(fillPlaceholders("Top: {top_classmate}", { first_name: "Ana" }).includes("{"), false);
});

test("cardModels keeps spec order and skips cards without copy", () => {
  const copy = { share: {}, coffee_chats: {}, cover: {}, busiest_week: {} };
  assert.deepEqual(cardModels(copy).map((c) => c.id), ["cover", "coffee_chats", "busiest_week", "share"]);
});

import { statFor, localCopy } from "../../public/js/cards.js";

const PUB = {
  class_hours: 312.5, coffee_chats: 47, busiest_week: { hours: 61.5, week_of: "2026-10-12" },
  latest_night: { end_local: "01:30", date: "2026-03-04" }, b2b_streak: 6, top_classmate: { shared_meetings: 14, emails: 22 },
  jargon: { top: [{ phrase: "circle back", count: 37 }], scanned: 900 }, career_genre: { genre: "consulting", share_pct: 42 },
  partiful: { events: 14 }, totals: { events: 1104, meeting_hours: 890, sent_emails: 1204 }, cohort: "Gold", titles: [],
};
const COPY = { cohort: { match: "Axe" }, dlp: { principle: "Students Always" } };

test("statFor renders each card's number from the stats, never from copy", () => {
  assert.deepEqual(statFor("class_hours", PUB, {}, COPY), { value: "312.5", label: "hours in class" });
  assert.deepEqual(statFor("coffee_chats", PUB, {}, COPY), { value: "47", label: "meetings & coffee chats" });
  assert.deepEqual(statFor("busiest_week", PUB, {}, COPY), { value: "61.5", label: "hours, week of Oct 12" });
  assert.deepEqual(statFor("latest_night", PUB, {}, COPY), { value: "1:30 AM", label: "on Mar 4" });
  assert.deepEqual(statFor("b2b_streak", PUB, {}, COPY), { value: "6", label: "meetings back to back" });
  assert.deepEqual(statFor("top_classmate", PUB, { top_classmate: "Ana" }, COPY), { value: "Ana", label: "14 meetings · 22 emails" });
  assert.deepEqual(statFor("jargon", PUB, {}, COPY), { value: "“circle back”", label: "37 times" });
  assert.deepEqual(statFor("career_genre", PUB, {}, COPY), { value: "Consulting", label: "42% of your outside world" });
  assert.deepEqual(statFor("partiful", PUB, {}, COPY), { value: "14", label: "Partiful events on your calendar" });
  assert.deepEqual(statFor("cohort", PUB, {}, COPY), { value: "Axe", label: "cohort energy" });
  assert.deepEqual(statFor("dlp", PUB, {}, COPY), { value: "Students Always", label: "your Defining Leadership Principle" });
  assert.equal(statFor("cover", PUB, {}, COPY), null);
});

test("localCopy covers every present stat card and contains no digits", () => {
  const c = localCopy(PUB);
  for (const id of ["cover", "class_hours", "coffee_chats", "jargon", "partiful", "cohort", "dlp", "share"]) assert.ok(c[id], id);
  assert.equal(/\d/.test(JSON.stringify(c).replace(/2026|b2b_streak/g, "")), false);
  assert.equal(localCopy({ totals: {}, cohort: null, titles: [] }).class_hours, undefined);
});

test("missing names fill with friendly defaults", () => {
  assert.equal(fillPlaceholders("Shout out to {top_classmate}", { top_classmate: null }), "Shout out to your partner in crime");
});
