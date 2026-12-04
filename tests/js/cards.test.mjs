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
  jargon: { top: [{ phrase: "circle back", count: 37 }], scanned: 900 }, career_genre: { genre: "deck_doctor", share_pct: 42, runner_up: "roadmap_whisperer" },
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
  assert.deepEqual(statFor("career_genre", PUB, {}, COPY), { value: "The Deck Doctor", label: "42% match · runner-up: The Roadmap Whisperer" });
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

test("career card without a runner-up shows just the match", () => {
  const pub = { career_genre: { genre: "world_fixer", share_pct: 100, runner_up: null } };
  assert.deepEqual(statFor("career_genre", pub, {}, {}), { value: "The World Fixer", label: "100% match" });
});

import { visibleHeadline } from "../../public/js/cards.js";

test("a headline that only repeats the value or label above it is not drawn", () => {
  assert.equal(visibleHeadline({ value: "Sam", label: "14 meetings · 22 emails" }, "Sam"), null);
  assert.equal(visibleHeadline({ value: "“sync”", label: "67 times" }, "Sync!"), null);
  assert.equal(visibleHeadline({ value: "The Garage Genius", label: "37% match" }, "Garage Genius"), null);
  assert.equal(visibleHeadline({ value: "47", label: "meetings & coffee chats" }, "Meetings & coffee chats"), null);
  assert.equal(visibleHeadline({ value: "Sam", label: "x" }, "Group project soulmates"), "Group project soulmates");
  assert.equal(visibleHeadline(null, "Anything"), "Anything");
});

test("local copy never repeats the value or label it sits under", () => {
  const pub = { class_hours: 312.5, coffee_chats: 47, busiest_week: { hours: 61.5, week_of: "2026-10-12" },
    latest_night: { end_local: "01:30", date: "2026-03-04" }, b2b_streak: 6, top_classmate: { shared_meetings: 14, emails: 22 },
    jargon: { top: [{ phrase: "sync", count: 37 }], scanned: 900 }, career_genre: { genre: "garage_genius", share_pct: 37, runner_up: null },
    partiful: { events: 14 }, cohort: "Gold" };
  const priv = { top_classmate: "Sam" };
  const copy = localCopy(pub);
  for (const [id, card] of Object.entries(copy)) {
    const stat = statFor(id, pub, priv, copy);
    const h = fillPlaceholders(card.headline, priv);
    assert.equal(visibleHeadline(stat, h), h, `${id}: "${h}" repeats ${JSON.stringify(stat)}`);
  }
});

// Partners in crime, clique, wackiest event (synthetic names only).
import { CARD_ORDER, listJoin } from "../../public/js/cards.js";

test("the new cards sit next to their neighbors in the deck", () => {
  assert.equal(CARD_ORDER.indexOf("clique"), CARD_ORDER.indexOf("top_classmate") + 1);
  assert.equal(CARD_ORDER.indexOf("wacky_event"), CARD_ORDER.indexOf("partiful") + 1);
});

test("listJoin reads naturally", () => {
  assert.equal(listJoin(["Ana"]), "Ana");
  assert.equal(listJoin(["Ana", "Bo"]), "Ana & Bo");
  assert.equal(listJoin(["Ana", "Bo", "Cy"]), "Ana, Bo & Cy");
});

test("partner in crime shows the meeting vibe and named runners-up locally", () => {
  const pub = { top_classmate: { shared_meetings: 9, emails: 14, vibe: "group_project",
    also: [{ shared_meetings: 5, emails: 3, vibe: "social" }, { shared_meetings: 4, emails: 2, vibe: "coffee" }] } };
  const s = statFor("top_classmate", pub, { top_classmate: "Ana", also_partners: ["Bo", "Cy"] }, {});
  assert.equal(s.value, "Ana");
  assert.equal(s.label, "9 meetings · 14 emails");
  assert.deepEqual(s.roster, ["Your group-project foxhole buddy", "Also: Bo, your official plus-one", "Also: Cy, your coffee-chat regular"]);
});

test("clique names its members, counts the unnamed ones, and says what the crew does", () => {
  const pub = { clique: { size: 4, gatherings: 7, vibe: "recruiting" } };
  assert.deepEqual(statFor("clique", pub, { clique: ["Ana", "Bo", "Cy"] }, {}),
    { value: "Ana, Bo, Cy + 1", label: "7 get-togethers · 5 of you", roster: ["Your recruiting support group"] });
  assert.equal(statFor("clique", pub, { clique: [] }, {}).value, "Your crew");
  assert.equal(statFor("clique", { clique: { size: 2, gatherings: 3, vibe: "social" } }, { clique: ["Ana", "Bo"] }, {}).value, "Ana & Bo");
});

test("wacky event shows Claude's pick only if it is one of the candidates", () => {
  const pub = { wacky_event: { candidates: ["Goat yoga 🐐", "Silent disco"] } };
  assert.deepEqual(statFor("wacky_event", pub, {}, { wacky_event: { pick: "Silent disco" } }),
    { value: "“Silent disco”", label: "your wackiest calendar event" });
  assert.equal(statFor("wacky_event", pub, {}, { wacky_event: { pick: "Made up" } }).value, "“Goat yoga 🐐”");
  assert.equal(statFor("wacky_event", pub, {}, {}).value, "“Goat yoga 🐐”");
  const long = { wacky_event: { candidates: ["x".repeat(120)] } };
  assert.ok(statFor("wacky_event", long, {}, {}).value.length <= 62);
});

test("local copy covers the new cards without digits or repeated headlines", () => {
  const pub = { top_classmate: { shared_meetings: 9, emails: 14, vibe: "club", also: [] },
    clique: { size: 3, gatherings: 7, vibe: "social" }, wacky_event: { candidates: ["Goat yoga"] } };
  const priv = { top_classmate: "Ana", clique: ["Ana", "Bo", "Cy"] };
  const c = localCopy(pub);
  for (const id of ["top_classmate", "clique", "wacky_event"]) {
    assert.ok(c[id], id);
    assert.equal(/\d/.test(JSON.stringify(c[id])), false, id);
    const h = fillPlaceholders(c[id].headline, priv);
    assert.equal(visibleHeadline(statFor(id, pub, priv, c), h), h, id);
  }
  assert.equal(c.wacky_event.pick, "Goat yoga");
});
