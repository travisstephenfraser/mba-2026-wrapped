import { test } from "node:test";
import assert from "node:assert/strict";
import { jargonCounts } from "../../public/js/stats/jargon.js";

test("jargonCounts counts texts per phrase (email subjects + calendar titles), best first", () => {
  const top = jargonCounts(["Quick question", "Circling back on the deck", "Re: circle back", "Following up", "Touch base w/ Sam", "Catch up"]);
  assert.deepEqual(top[0], { phrase: "circle back", count: 2 });
  const byPhrase = Object.fromEntries(top.map((t) => [t.phrase, t.count]));
  for (const p of ["quick question", "following up", "touch base", "catch up"]) assert.equal(byPhrase[p], 1, p);
});

test("one text counts once per phrase even if repeated", () => {
  assert.deepEqual(jargonCounts(["circle back, circle back"]), [{ phrase: "circle back", count: 1 }]);
});

test("a phrase in nearly every text is a template and is dropped", () => {
  const texts = Array.from({ length: 30 }, (_, i) => `[Weekly sync] item ${i}${i % 5 === 0 ? " quick question" : ""}`);
  const phrases = jargonCounts(texts).map((t) => t.phrase);
  assert.equal(phrases.includes("sync"), false);
  assert.ok(phrases.includes("quick question"));
});

test("no jargon means an empty list", () => {
  assert.deepEqual(jargonCounts(["Hi", "MBA 205"]), []);
  assert.deepEqual(jargonCounts([]), []);
});
