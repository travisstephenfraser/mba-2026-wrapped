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
