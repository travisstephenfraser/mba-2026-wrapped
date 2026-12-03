import { test } from "node:test";
import assert from "node:assert/strict";
import { topClassmate, topCompanies, DegenerateStatError } from "../../public/js/stats/people.js";
import { archetype } from "../../public/js/stats/archetype.js";
import { ev, who } from "./fixtures/events.mjs";

const ME = "me@berkeley.edu";
const meet = (...emails) => ev({ start: "2026-03-02T10:00:00-08:00", end: "2026-03-02T11:00:00-08:00", attendees: emails.map(who) });
const sent = (...to) => ({ date: "2026-03-02T10:00:00Z", to, cc: [] });

test("topClassmate weighs small meetings plus emails", () => {
  const events = [1, 2, 3, 4].map(() => meet("ana@berkeley.edu")).concat([meet("bo@berkeley.edu")]);
  const mail = [sent("ana@berkeley.edu"), sent("ana@berkeley.edu"), sent("ana@berkeley.edu")];
  const r = topClassmate(events, mail, ME);
  assert.equal(r.email, "ana@berkeley.edu");
  assert.equal(r.sharedMeetings, 4);
  assert.equal(r.emails, 3);
});

test("topClassmate skips list addresses even with the highest count", () => {
  const mail = Array.from({ length: 9 }, () => sent("mba-announce@haas.berkeley.edu")).concat([1, 2, 3].map(() => sent("ana@berkeley.edu")));
  assert.equal(topClassmate([], mail, ME).email, "ana@berkeley.edu");
});

test("topClassmate ignores recipients of messages with more than 20 recipients", () => {
  const big = Array.from({ length: 24 }, (_, i) => `p${i}@berkeley.edu`);
  const mail = [1, 2, 3].map(() => sent(...big, "crowd@berkeley.edu")).concat([1, 2, 3].map(() => sent("ana@berkeley.edu")));
  assert.equal(topClassmate([], mail, ME).email, "ana@berkeley.edu");
});

test("topClassmate ignores meetings with more than 8 attendees", () => {
  const nine = Array.from({ length: 9 }, (_, i) => `c${i}@berkeley.edu`);
  const events = [1, 2, 3].map(() => meet(...nine)).concat([1, 2, 3].map(() => meet("ana@berkeley.edu")));
  assert.equal(topClassmate(events, [], ME).email, "ana@berkeley.edu");
});

test("topClassmate throws when the only candidate is the user", () => {
  assert.throws(() => topClassmate([], [sent(ME), sent(ME)], ME), DegenerateStatError);
});

test("topClassmate throws with no candidates and tolerates sent=null", () => {
  assert.throws(() => topClassmate([], null, ME), DegenerateStatError);
});

test("archetype ignores internal and personal domains", () => {
  const events = [meet("a@mckinsey.com"), meet("b@bain.com"), meet("c@us.mckinsey.com"), meet("d@google.com"), meet("e@google.com"),
    meet("x@gmail.com"), meet("y@berkeley.edu")];
  const r = archetype({ events, sample: [] });
  assert.equal(r.genre, "deck_doctor");
  assert.equal(r.share_pct, 60);
  assert.equal(r.runner_up, "roadmap_whisperer");
});

test("archetype counts sent-mail recipients too", () => {
  assert.equal(archetype({ events: [], sample: [sent("a@google.com", "b@apple.com"), sent("c@bain.com"), sent("d@meta.com")] }).genre, "roadmap_whisperer");
});

test("archetype throws when only internal or personal domains appear", () => {
  assert.throws(() => archetype({ events: [meet("x@gmail.com"), meet("y@haas.berkeley.edu")], sample: [] }), DegenerateStatError);
});

test("topCompanies come from coffee-chat attendees, top 3, display-cased", () => {
  const coffee = [meet("a@mckinsey.com"), meet("b@mckinsey.com"), meet("c@bain.com"), meet("d@google.com"), meet("e@stripe.com"), meet("f@stripe.com")];
  const r = topCompanies(coffee);
  assert.deepEqual(r.slice(0, 2), ["McKinsey", "Stripe"]);
  assert.equal(r.length, 3);
});
