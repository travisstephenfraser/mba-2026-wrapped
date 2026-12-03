import { test } from "node:test";
import assert from "node:assert/strict";
import { etaSeconds, etaText, QUIPS, quipAt } from "../../public/js/progress.js";

test("etaSeconds uses the measured rate once there is enough signal", () => {
  assert.equal(etaSeconds({ done: 1000, total: 3000, elapsedMs: 25000, tailSec: 15 }), 65); // 2000 left at 40/s + 15
});

test("etaSeconds falls back to the paced rate before 50 reads", () => {
  assert.equal(etaSeconds({ done: 10, total: 2010, elapsedMs: 1000, tailSec: 15 }), 65); // 2000 / 40 + 15
});

test("etaText reads naturally", () => {
  assert.equal(etaText(8), "a few seconds left");
  assert.equal(etaText(42), "about 40 seconds left");
  assert.equal(etaText(65), "about a minute left");
  assert.equal(etaText(130), "about 2 minutes left");
});

test("quips rotate, start with the circle-back line, and never repeat back to back", () => {
  assert.match(QUIPS[0], /circle back/i);
  for (let i = 0; i < QUIPS.length * 2; i++) assert.notEqual(quipAt(i), quipAt(i + 1));
});

test("etaSeconds never assumes a faster rate than the pacing allows", () => {
  assert.equal(etaSeconds({ done: 1240, total: 2929, elapsedMs: 300, tailSec: 15 }), 57); // 1689 / 40 + 15
});
