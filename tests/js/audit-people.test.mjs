import { test } from "node:test";
import assert from "node:assert/strict";
import { topClassmate, topCompanies, DegenerateStatError } from "../../public/js/stats/people.js";
import { archetype } from "../../public/js/stats/archetype.js";
import { ev, who } from "./fixtures/events.mjs";

const ME = "jsmith01@berkeley.edu";
const SELF = { selfName: "Jane Smith" };
const sent = (...to) => ({ date: "2026-03-01T00:00:00Z", to, cc: [] });
const meet = (...emails) => ev({ start: "2026-03-02T10:00:00-08:00", end: "2026-03-02T11:00:00-08:00", attendees: emails.map(who) });
const friendMail = Array.from({ length: 15 }, () => sent("ana.lee@berkeley.edu"));

test("F7: cohort/club/list/noreply addresses never win", () => {
  for (const list of ["ftmba-gold@berkeley.edu", "cohort-axe@lists.berkeley.edu", "consultingclub@berkeley.edu",
    "bcourses-noreply@berkeley.edu", "gold-cohort@berkeley.edu", "hsa-board@lists.berkeley.edu"]) {
    const mail = [...Array.from({ length: 30 }, () => sent(list)), ...friendMail];
    assert.equal(topClassmate([], mail, ME, SELF).email, "ana.lee@berkeley.edu", list);
  }
});

test("F7: the user's own aliases never win", () => {
  for (const alias of ["jane.smith@haas.berkeley.edu", "jsmith@haas.berkeley.edu"]) {
    const mail = [...Array.from({ length: 30 }, () => sent(alias)), ...friendMail];
    assert.equal(topClassmate([], mail, ME, SELF).email, "ana.lee@berkeley.edu", alias);
  }
});

test("F7: a weekly recurring 1:1 counts once, not every week", () => {
  const weekly = Array.from({ length: 25 }, (_, i) => ({ ...meet("coach@berkeley.edu"), recurring: true,
    start: new Date(Date.parse("2026-02-02T10:00:00-08:00") + i * 7 * 86400000).toISOString(),
    end: new Date(Date.parse("2026-02-02T10:30:00-08:00") + i * 7 * 86400000).toISOString(), summary: "Coaching 1:1" }));
  assert.equal(topClassmate(weekly, friendMail, ME, SELF).email, "ana.lee@berkeley.edu");
});

test("F7: first name comes from the attendee display name; opaque local parts give no name", () => {
  const m = meet("jdoe@berkeley.edu");
  m.attendees[1].name = "Jordan Doe";
  const mail = Array.from({ length: 5 }, () => sent("jdoe@berkeley.edu"));
  assert.equal(topClassmate([m], mail, ME, SELF).name, "Jordan");
  assert.equal(topClassmate([], mail, ME, SELF).name, null);
});

test("F7: a winner needs a minimum score of 3", () => {
  assert.throws(() => topClassmate([meet("ana.lee@berkeley.edu")], [], ME, SELF), DegenerateStatError);
});

test("F8: persona comes from named companies; unknown domains add no signal", () => {
  const events = [meet("a@mckinsey.com"), meet("b@bain.com"), meet("c@bcg.com"),
    ...["x1.com", "x2.com", "x3.com", "x4.com", "x5.com", "x6.com", "x7.com"].map((d) => meet(`p@${d}`))];
  const r = archetype({ events, sample: [] });
  assert.equal(r.genre, "deck_doctor");
  assert.equal(r.share_pct, 100);
  assert.throws(() => archetype({ events: ["y1", "y2", "y3", "y4"].map((d) => meet(`p@${d}.com`)), sample: [] }), DegenerateStatError);
});

test("F8: declined events, >8-attendee events, and shared-calendar addresses are ignored; a domain counts once per event", () => {
  const big = { ...meet(...Array.from({ length: 40 }, (_, i) => `m${i}@mckinsey.com`)) };
  const declined = { ...meet("d@mckinsey.com"), selfResponse: "declined" };
  const cal = meet("abc@group.calendar.google.com");
  const twoSame = meet("e@stripe.com", "f@stripe.com");
  const third = meet("h@apple.com");
  const r = archetype({ events: [big, declined, cal, twoSame, third], sample: [sent("g@google.com")] });
  assert.equal(r.genre, "roadmap_whisperer");
  assert.equal(r.share_pct, 100);
});

test("F8: company display names are proper", () => {
  const coffee = [meet("a@mckinsey.com"), meet("b@mckinsey.com"), meet("c@goldmansachs.com"), meet("d@bcg.com")];
  assert.deepEqual(topCompanies(coffee), ["McKinsey", "BCG", "Goldman Sachs"]);
});

import { classifyDomain } from "../../public/js/stats/domains.js";

test("domains: known list first, then TLD/name patterns, else other", () => {
  assert.deepEqual(classifyDomain("mckinsey.com"), { bucket: "consulting", via: "list" });
  assert.deepEqual(classifyDomain("acme.ai"), { bucket: "tech", via: "pattern" });
  assert.deepEqual(classifyDomain("getfoo.io"), { bucket: "tech", via: "pattern" });
  assert.deepEqual(classifyDomain("redwoodcapital.com"), { bucket: "finance", via: "pattern" });
  assert.deepEqual(classifyDomain("northventures.vc"), { bucket: "finance", via: "pattern" });
  assert.deepEqual(classifyDomain("bayconsulting.com"), { bucket: "consulting", via: "pattern" });
  assert.deepEqual(classifyDomain("bakery.com"), { bucket: "other", via: "unknown" });
});

test("startup TLDs (pattern-classified tech) count toward the Garage Genius", () => {
  const events = ["a.ai", "b.io", "c.dev", "x1.com", "x2.com", "x3.com", "x4.com", "x5.com"].map((d) => meet(`p@${d}`));
  const r = archetype({ events, sample: [] });
  assert.equal(r.genre, "garage_genius");
  assert.equal(r.share_pct, 100);
});
