import { test } from "node:test";
import assert from "node:assert/strict";
import { shareTiles } from "../../public/js/share.js";

const pub = {
  class_hours: 312.5, coffee_chats: 47, busiest_week: { hours: 61.5, week_of: "2026-10-12" },
  latest_night: { end_local: "01:30", date: "2026-03-04" }, b2b_streak: 6,
  top_classmate: { shared_meetings: 14, emails: 22 }, career_genre: { genre: "deck_doctor", share_pct: 42, runner_up: null },
  partiful: { events: 59 }, totals: { events: 1104, meeting_hours: 890, sent_emails: 1204 }, cohort: "Gold", titles: [],
};
const priv = { first_name: "Travis", top_classmate: "Sam", company_1: "Mckinsey", company_2: "Bain" };
const copy = { share: { promotion: "Chief Coffee-Chat Officer" }, cohort: { match: "Axe" }, dlp: { principle: "Students Always" } };
const texts = (tiles) => tiles.flatMap((t) => [t.big, t.label]);

test("names stay off the share image by default", () => {
  const all = texts(shareTiles(pub, priv, copy, { includeNames: false }));
  for (const name of ["Sam", "Mckinsey", "Bain"]) assert.equal(all.some((t) => String(t).includes(name)), false, name);
});

test("includeNames puts the top classmate on a tile", () => {
  const all = texts(shareTiles(pub, priv, copy, { includeNames: true }));
  assert.ok(all.includes("Sam"));
});

test("at most 7 tiles, promotion first", () => {
  const tiles = shareTiles(pub, priv, copy, { includeNames: false });
  assert.ok(tiles.length <= 7);
  assert.equal(tiles[0].big, "Chief Coffee-Chat Officer");
});

test("absent stats produce no tiles and never a zero", () => {
  const tiles = shareTiles({ totals: { events: 3, meeting_hours: 2, sent_emails: null }, cohort: null, titles: [] }, { first_name: "A" }, { share: { promotion: "Chief Napper" } }, {});
  assert.equal(tiles.some((t) => /hours in class|coffee/i.test(t.label)), false);
  assert.equal(tiles.some((t) => t.big === "0"), false);
});

test("tiles use brand colors that stand out from the blue background", () => {
  for (const t of shareTiles(pub, priv, copy, {})) assert.ok(["#FDB515", "#F2F2F2"].includes(t.bg), t.bg);
});

test("the meetings tile is labeled meetings & coffee chats", () => {
  assert.ok(shareTiles(pub, priv, copy, {}).some((t) => t.label === "MEETINGS & COFFEE CHATS"));
});

test("CR-R1: the promotion tile fills {first_name} but never other placeholders", () => {
  const tiles = shareTiles(pub, priv, { ...copy, share: { promotion: "{first_name}, Chief of {top_classmate}" } }, { includeNames: false });
  assert.equal(tiles[0].big.includes("{"), false);
  assert.ok(tiles[0].big.startsWith("Travis"));
  assert.equal(tiles[0].big.includes("Sam"), false);
});

test("the career tile names the persona", () => {
  const tiles = shareTiles({ career_genre: { genre: "garage_genius", share_pct: 51, runner_up: null } }, {}, null);
  assert.deepEqual([tiles[0].big, tiles[0].label], ["The Garage Genius", "CAREER PERSONA"]);
});

test("the clique tile appears only when names are opted in", () => {
  const pub = { clique: { size: 2, gatherings: 5, vibe: "social" } };
  const priv = { first_name: "Travis", clique: ["Ana", "Bo"] };
  assert.equal(shareTiles(pub, priv, {}).some((t) => t.label === "YOUR CLIQUE"), false);
  assert.ok(shareTiles(pub, priv, {}, { includeNames: true }).some((t) => t.big === "Ana & Bo" && t.label === "YOUR CLIQUE"));
});

test("F4: a promotion that isn't job-title shaped never reaches the share image", () => {
  const tiles = (promotion) => shareTiles({}, {}, { share: { promotion } }).map((t) => t.big);
  assert.deepEqual(tiles("Chief Calendar Officer"), ["Chief Calendar Officer"]);
  assert.deepEqual(tiles("Lunch buddy of Priya forever and always"), []);
});
